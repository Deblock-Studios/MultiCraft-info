/**
 * Traduit les articles de updates/ dans toutes les langues de LANGS.
 *
 *   node scripts/translate-updates.mjs           # traduit ce qui manque
 *   node scripts/translate-updates.mjs --check   # vérifie les modèles
 *
 * Un seul fournisseur : NexRouter (TRANSLATE_API_KEY / TRANSLATE_ENDPOINT).
 * Modèles essayés dans l'ordre : TRANSLATE_MODEL, puis TRANSLATE_MODEL_FALLBACKS
 * (par défaut glm-5.3-flash, nemotron-3.5-super-vl, gpt-oss-120b, wave).
 * Le premier dont la requête témoin aboutit est utilisé seul pour toutes les
 * traductions (« sticky model ») ; les suivants prennent le relais s'il tombe
 * en cours de route ou s'il échoue sur plus de TRANSLATE_MAX_FAILURES
 * traductions (5 par défaut). Le modèle retenu est mémorisé dans
 * updates/.translate-model et essayé en premier au run suivant.
 * --check n'écrit aucune traduction et dépose le verdict de chaque modèle
 * dans updates/.translation-health.json.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

// Langues cibles (breton et normand retirés, alignés sur locales/)
const LANGS = ['ar','bn','de','en','es','fr','hi','id','ja','ko','nl','pt','ru','tr','uk','zh'];

const LANG_NAMES = {
  ar:'Arabic', bn:'Bengali', de:'German', en:'English', es:'Spanish',
  fr:'French', hi:'Hindi', id:'Indonesian', ja:'Japanese', ko:'Korean',
  nl:'Dutch', pt:'Portuguese', ru:'Russian', tr:'Turkish', uk:'Ukrainian', zh:'Chinese'
};

const UPDATES = 'updates';
const SRC_FR  = 'post.md';
const SRC_EN  = 'post-en.md';
const STICKY_FILE = path.join(UPDATES, '.translate-model');

// --- NexRouter : un seul fournisseur, plusieurs modèles ------------------------

const ENDPOINT = (process.env.TRANSLATE_ENDPOINT || '').trim().replace(/\/+$/, '');
const API_KEY  = process.env.TRANSLATE_API_KEY;

const DEFAULT_MODELS = ['glm-5.3-flash', 'nemotron-3.5-super-vl', 'gpt-oss-120b', 'wave'];

// Ordre de préférence : TRANSLATE_MODEL, puis les secours (séparés par des
// virgules et/ou des espaces), sans doublon. À défaut, la liste par défaut.
const configured = [
  process.env.TRANSLATE_MODEL,
  ...(process.env.TRANSLATE_MODEL_FALLBACKS || '').split(/[\s,]+/),
].map(s => (s || '').trim()).filter(Boolean);

let MODELS = [...new Set(configured.length ? configured : DEFAULT_MODELS)];

// Modèle qui avait fonctionné au run précédent : essayé en premier.
const lastGood = (await fs.readFile(STICKY_FILE, 'utf8').catch(() => '')).trim();
if (lastGood && MODELS.includes(lastGood)) {
  MODELS = [lastGood, ...MODELS.filter(m => m !== lastGood)];
}

// Chaque modèle est traité comme un « candidat » : même endpoint, même clé.
const PROVIDERS = API_KEY
  ? MODELS.map(model => ({ name: model, endpoint: ENDPOINT, key: API_KEY, model }))
  : [];

let active = null;          // modèle en cours d'utilisation
let activeIndex = -1;       // sa position dans PROVIDERS
const rejected = new Map(); // nom → raison du rejet

// Une requête bloquée ne doit pas geler le job.
const REQUEST_TIMEOUT_MS = Number(process.env.TRANSLATE_TIMEOUT_MS || 120_000);
// Appels simultanés.
const CONCURRENCY = Math.max(1, Number(process.env.TRANSLATE_CONCURRENCY || 3));
// Pause avant la seconde chance quand tous les modèles ont refusé.
const OUTAGE_WAIT_MS = Math.max(0, Number(process.env.TRANSLATE_OUTAGE_WAIT_MS ?? 60_000));
// Échecs tolérés avec un même modèle avant de passer au suivant.
const MAX_FAILURES = Math.max(0, Number(process.env.TRANSLATE_MAX_FAILURES ?? 5));

// Limites imposées par l'API.
// 1 000 tokens maximum par requête (plafond), ET 1 000 tokens de sortie par
// MINUTE au total (limite Groq « OTPM », erreur 429 sinon) : le limiteur
// ci-dessous compte les tokens sur une fenêtre glissante d'une minute.
const MAX_TOKENS = Math.max(1, Number(process.env.TRANSLATE_MAX_TOKENS || 1000));
const TOKENS_PER_MIN = Math.max(1, Number(process.env.TRANSLATE_TOKENS_PER_MIN || 1000));
const TOKEN_BUDGET = Math.floor(TOKENS_PER_MIN * 0.95); // marge de sécurité
const WINDOW_MS = Number(process.env.TRANSLATE_WINDOW_MS || 60_000);
const PROBE_TOKENS = 200;
// 30 requêtes par minute au maximum : une requête toutes les 2 s. Par défaut
// 2,2 s (≈ 27 requêtes/min) pour garder une marge de sécurité.
const MIN_INTERVAL_MS = Math.max(0, Number(process.env.TRANSLATE_MIN_INTERVAL_MS ?? 2_200));
// Les articles sont découpés en parties courtes pour que la traduction tienne
// dans MAX_TOKENS (certaines langues, comme le hindi, utilisent beaucoup de tokens).
const CHUNK_CHARS = Math.max(200, Number(process.env.TRANSLATE_CHUNK_CHARS || 500));
// On arrête de lancer de nouveaux articles avant la limite du job GitHub ;
// le reste sera traduit au prochain run.
const DEADLINE = Date.now() + Math.max(1, Number(process.env.TRANSLATE_MAX_MINUTES || 335)) * 60_000;

if (!ENDPOINT) {
  console.error('Aucun endpoint de traduction : définir TRANSLATE_ENDPOINT (NexRouter).');
  process.exit(1);
}
if (!PROVIDERS.length) {
  console.error('Aucune clé de traduction : définir TRANSLATE_API_KEY (NexRouter).');
  process.exit(1);
}

const hash = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Limiteur global, deux contraintes à la fois :
//  - une requête toutes les MIN_INTERVAL_MS (requêtes par minute) ;
//  - au plus TOKEN_BUDGET tokens de sortie par fenêtre glissante d'une minute.
// Une requête « réserve » son max_tokens avant de partir ; une fois la réponse
// reçue, la réservation est remplacée par les tokens réellement consommés.
const spent = [];            // { t, n } : tokens utilisés (ou réservés) à l'instant t
let nextSlot = Date.now();
let gate = Promise.resolve(); // les admissions se font une par une

function acquire(reserve) {
  const run = gate.then(async () => {
    for (;;) {
      const now = Date.now();
      while (spent.length && now - spent[0].t >= WINDOW_MS) spent.shift();
      const used = spent.reduce((a, e) => a + e.n, 0);
      // `used === 0` : une requête plus grosse que le budget part quand même, seule.
      if (used + reserve <= TOKEN_BUDGET || used === 0) {
        const wait = nextSlot - now;
        if (wait > 0) await sleep(wait);
        break;
      }
      await sleep(Math.max(200, spent[0].t + WINDOW_MS - now + 200));
    }
    const t = Date.now();
    nextSlot = t + MIN_INTERVAL_MS;
    const slot = { t, n: reserve };
    spent.push(slot);
    return slot;
  });
  gate = run.catch(() => {});
  return run;
}
// Remplace la réservation par la consommation réelle (si l'API la donne).
function settle(slot, data) {
  const n = data?.usage?.completion_tokens;
  if (Number.isFinite(n)) slot.n = n;
}

// Retire un éventuel bloc de réflexion <think>…</think> (modèles Qwen).
const stripThink = t => String(t ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

// Message d'erreur lisible : le corps de la réponse contient la vraie cause.
async function httpError(res, label) {
  let full = '';
  try { full = (await res.text()).replace(/\s+/g, ' '); } catch {}
  const body = full.slice(0, 300);
  const err = new Error(`${label} HTTP ${res.status}${body ? ` — ${body}` : ''}`);
  err.body = full;
  return err;
}

// Requête témoin : prouve qu'un modèle répond vraiment.
async function probe(p) {
  try {
    const slot = await acquire(PROBE_TOKENS);
    const res = await fetch(`${p.endpoint}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${p.key}`,
      },
      body: JSON.stringify({
        model: p.model,
        temperature: 0.2,
        max_tokens: PROBE_TOKENS,
        messages: [{ role: 'user', content: 'Bonjour.' }],
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (res.ok) {
      // Une réponse 200 mais vide ne compte pas.
      try {
        const data = await res.json();
        settle(slot, data);
        const choice = data?.choices?.[0];
        const text = stripThink(choice?.message?.content);
        // Réponse coupée par la limite = le modèle répond bien (il réfléchit longtemps).
        if (!text && choice?.finish_reason !== 'length') return { ok: false, reason: 'requête témoin : réponse vide' };
      } catch {
        return { ok: false, reason: 'requête témoin : réponse illisible' };
      }
      return { ok: true };
    }
    slot.n = 0;
    return { ok: false, reason: (await httpError(res, 'requête témoin refusée')).message };
  } catch (err) {
    return { ok: false, reason: `requête témoin impossible : ${err.message}` };
  }
}

// Un modèle est retenu si la clé est acceptée et si la requête témoin aboutit.
async function checkProvider(p) {
  try {
    await acquire(0);
    const res = await fetch(`${p.endpoint}/models`, {
      headers: { 'Authorization': `Bearer ${p.key}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, reason: (await httpError(res, 'authentification refusée')).message };
    }
    if (res.ok) {
      try {
        const data = await res.json();
        const ids = (data?.data || data?.models || []).map(m => m.id || m.name).filter(Boolean);
        if (ids.length && !ids.includes(p.model)) {
          console.warn(`  ⚠ modèle « ${p.model} » absent de ${p.endpoint}/models (ex. : ${ids.slice(0, 6).join(', ')}…)`);
        }
      } catch {}
    }
  } catch {
    // Endpoint sans /models : la requête témoin tranchera.
  }
  return probe(p);
}

let activeProbe = null;
let bulkRejection = null;
let providerFailures = 0;
let exhaustedReason = null;

function probeActive() {
  activeProbe ??= probe(active);
  return activeProbe;
}

async function callModel(system, user, maxTokens = MAX_TOKENS, retries = 5) {
  const url = `${active.endpoint}/chat/completions`;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const slot = await acquire(maxTokens);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${active.key}`,
        },
        body: JSON.stringify({
          model: active.model,
          temperature: 0.2,
          max_tokens: maxTokens,
          messages: [
            { role: 'system', content: system },
            { role: 'user',   content: user   },
          ],
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!res.ok) slot.n = 0; // une requête refusée ne consomme pas de tokens
      const retryable = res.status === 400 || res.status === 408 ||
        res.status === 409 || res.status === 422 || res.status === 429 || res.status >= 500;
      if (retryable) {
        const retryAfter = Number(res.headers.get('retry-after'));
        const err = await httpError(res, 'temporaire — retry');
        if (Number.isFinite(retryAfter) && retryAfter > 0) err.retryAfter = retryAfter;
        if (!err.retryAfter && res.status === 429) {
          // « Please try again in 12.3s » (ou 1m2.5s) dans le message de l'API.
          const phrase = /try again in\s+([0-9hms.]+)/i.exec(err.body || '')?.[1];
          if (phrase) {
            const mm = /(\d+)m(?!s)/.exec(phrase);
            const ss = /([\d.]+)s/.exec(phrase.replace(/ms/g, ''));
            err.retryAfter = (mm ? Number(mm[1]) * 60 : 0) + (ss ? Number(ss[1]) : 0) || 5;
          } else {
            err.retryAfter = 30;
          }
        }
        if (res.status === 400 || res.status === 422) err.invalidRequest = true;
        throw err;
      }
      if (!res.ok) {
        const err = await httpError(res, 'échec');
        err.fatal = true;
        throw err;
      }

      const data = await res.json();
      settle(slot, data);
      const choice = data?.choices?.[0];
      if (choice?.finish_reason === 'length') {
        const err = new Error(`réponse tronquée (limite de ${maxTokens} tokens) — réduire TRANSLATE_CHUNK_CHARS`);
        err.fatal = true; // relancer donnerait le même résultat
        err.truncated = true;
        throw err;
      }
      const text = stripThink(choice?.message?.content);
      if (!text) throw new Error('réponse vide');
      return text;
    } catch (err) {
      console.warn(`  ⚠ tentative ${attempt}/${retries} (${active.model}) : ${err.message}`);
      if (!err.fatal && err.invalidRequest && !bulkRejection) {
        const verdict = await probeActive();
        if (!verdict.ok) {
          bulkRejection = `${active.name} rejette tout (${verdict.reason})`;
          const fatal = new Error(
            `${err.message}\n     requête témoin « Bonjour. » refusée elle aussi : ${verdict.reason}\n` +
            `     → ${active.name} rejette tout, le contenu des articles n'est pas en cause.`
          );
          fatal.fatal = true;
          throw fatal;
        }
      }
      if (err.fatal || attempt === retries) throw err;
      const waitMs = err.retryAfter
        ? Math.min(err.retryAfter * 1000 + 1000, 90_000)
        : Math.min(2000 * 2 ** (attempt - 1), 30_000);
      await sleep(waitMs);
    }
  }
}

async function translate(markdown, target) {
  const system =
`You are a professional translator for the MultiCraft gaming website (Deblock Studios).

Translate the user's Markdown from French to ${LANG_NAMES[target]}.

STRICT RULES:
- Preserve all Markdown syntax exactly: headings (#), lists, links,
  images, blockquotes, code fences, inline code, emphasis, tables.
- Do NOT translate: URLs, file paths, code, HTML tags/attributes,
  brand names (MultiCraft, Deblock Studios, MultiCraft Studio OÜ),
  player nicknames, server IPs, version numbers, dates in ISO format.
- If the file starts with YAML front-matter (--- ... ---):
  keep the keys unchanged; translate only the values,
  except for keys named: slug, date, author, lang, layout, permalink.
- The input may be only one part of a longer document: translate exactly
  what is given, never add or complete anything.
- Natural, fluent ${LANG_NAMES[target]}; keep the author's tone.
- Output ONLY the translated Markdown. No preamble, no commentary,
  no surrounding code fence.`;

  // Une requête par partie : chacune doit tenir dans MAX_TOKENS.
  const parts = splitMarkdown(markdown, CHUNK_CHARS);
  const out = [];
  for (const [i, part] of parts.entries()) {
    if (parts.length > 1) console.log(`   partie ${i + 1}/${parts.length}`);
    // On ne réserve que ce qu'il faut (le budget de tokens par minute est la
    // vraie limite) ; si la réponse est coupée, nouvel essai avec le plafond.
    const est = Math.min(MAX_TOKENS, Math.max(150, Math.ceil(part.length * 0.7)));
    let text;
    try {
      text = await callModel(system, part, est);
    } catch (err) {
      if (!err.truncated || est >= MAX_TOKENS) throw err;
      text = await callModel(system, part, MAX_TOKENS);
    }
    out.push(text.trim());
  }
  return out.join('\n\n');
}

// Découpe le Markdown en parties d'au plus `limit` caractères, aux lignes
// vides, sans jamais couper un front-matter ni un bloc de code.
function splitMarkdown(md, limit) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let cur = [];
  let inFence = false;
  let inFM = lines[0]?.trim() === '---';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    cur.push(line);
    if (inFM) { if (i > 0 && line.trim() === '---') inFM = false; continue; }
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    if (!inFence && line.trim() === '') { blocks.push(cur.join('\n')); cur = []; }
  }
  if (cur.length) blocks.push(cur.join('\n'));

  // Un bloc trop long (sans code ni front-matter) est coupé ligne par ligne.
  const items = [];
  for (const b of blocks) {
    const atomic = b.includes('```') || b.includes('~~~') || /^---\n/.test(b);
    if (b.length > limit && !atomic) items.push(...b.split('\n'));
    else items.push(b);
  }

  const chunks = [];
  let acc = '';
  for (const it of items) {
    if (acc && (acc + '\n' + it).length > limit) { chunks.push(acc); acc = ''; }
    acc = acc ? acc + '\n' + it : it;
  }
  if (acc) chunks.push(acc);
  return chunks.map(c => c.trim()).filter(Boolean);
}

async function exists(p) {
  return !!(await fs.stat(p).catch(() => null));
}

// Prépare le travail d'un article.
async function planPost(slug) {
  const dir = path.join(UPDATES, slug);
  const frPath = path.join(dir, SRC_FR);
  const enPath = path.join(dir, SRC_EN);

  let source = null;
  let sourceLang = null;

  if (await exists(frPath)) {
    source = await fs.readFile(frPath, 'utf8');
    sourceLang = 'fr';
  } else if (await exists(enPath)) {
    source = await fs.readFile(enPath, 'utf8');
    sourceLang = 'en';
  } else {
    return { slug, jobs: [] };
  }

  const srcHash = hash(source);
  const jobs = [];
  let touched = false;

  for (const lang of LANGS) {
    const out = path.join(dir, `post.${lang}.md`);

    // On ne traduit jamais vers la langue source : on copie simplement.
    if (lang === sourceLang) {
      const prev = await fs.readFile(out, 'utf8').catch(() => null);
      if (prev !== source) {
        await fs.writeFile(out, source);
        touched = true;
      }
      continue;
    }

    const marker = path.join(dir, `.i18n.${lang}.hash`);
    const prev = await fs.readFile(marker, 'utf8').catch(() => null);

    if (prev === srcHash && await exists(out)) continue; // déjà à jour

    jobs.push({ slug, lang, source, srcHash, out, marker });
  }

  return { slug, jobs, touched };
}

async function runJob(job) {
  console.log(`→ ${job.slug} : ${job.lang}`);
  const translated = await translate(job.source, job.lang);
  await fs.writeFile(job.out, translated.trimEnd() + '\n');
  await fs.writeFile(job.marker, job.srcHash);
}

// Exécute les tâches par petits groupes.
async function runPool(jobs) {
  const failures = [];
  let index = 0;
  let skipped = 0;
  let deferred = 0;

  async function worker() {
    while (index < jobs.length) {
      const job = jobs[index++];
      if (Date.now() > DEADLINE) { deferred++; continue; } // repris au prochain run
      if (bulkRejection || exhaustedReason) {
        skipped++;
        failures.push({ ...job, error: bulkRejection || exhaustedReason, skipped: true });
        continue;
      }
      try {
        await runJob(job);
      } catch (err) {
        console.error(`  ✗ échec ${job.slug}/${job.lang} : ${err.message}`);
        failures.push({ ...job, error: err.message });
        providerFailures++;
        if (!exhaustedReason && providerFailures > MAX_FAILURES && activeIndex < PROVIDERS.length - 1) {
          exhaustedReason = `${active.name} : ${providerFailures} traductions en échec (limite ${MAX_FAILURES})`;
          console.error(`  ↻ ${exhaustedReason} — bascule sur le modèle suivant`);
        }
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, worker));
  if (deferred) console.warn(`  ⏳ ${deferred} traduction(s) reportée(s) au prochain run (temps maximum atteint)`);
  if (skipped) console.error(`  ✗ ${skipped} traduction(s) non tentée(s) : ${bulkRejection || exhaustedReason}`);
  return failures;
}

async function rebuildIndex() {
  const entries = await fs.readdir(UPDATES, { withFileTypes: true });
  const dirs = entries.filter(e => e.isDirectory()).map(e => e.name).sort();

  const index = [];

  for (const slug of dirs) {
    const dir = path.join(UPDATES, slug);
    const frPath = path.join(dir, SRC_FR);
    const enPath = path.join(dir, SRC_EN);

    // Source de référence (FR prioritaire)
    let sourcePath = null;
    if (await exists(frPath)) sourcePath = frPath;
    else if (await exists(enPath)) sourcePath = enPath;
    else continue;

    // Front-matter
    const raw = await fs.readFile(sourcePath, 'utf8');
    const fmMatch = raw.match(/^---\n([\s\S]*?)\n---/);
    const fm = {};
    if (fmMatch) {
      for (const line of fmMatch[1].split('\n')) {
        const m = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
        if (m) fm[m[1]] = m[2].replace(/^["']|["']$/g, '');
      }
    }

    // Langues réellement présentes sur le disque
    const availableLangs = [];
    for (const lang of LANGS) {
      const p = path.join(dir, `post.${lang}.md`);
      if (await exists(p)) availableLangs.push(lang);
    }

    index.push({
      slug,
      date: fm.date || '',
      title: fm.title || slug,
      author: fm.author || '',
      sourceLang: (await exists(frPath)) ? 'fr' : 'en',
      availableLangs: availableLangs.sort(),
      ...Object.fromEntries(
        Object.entries(fm).filter(([k]) =>
          !['date','title','author','slug','lang'].includes(k)
        )
      ),
    });
  }

  await fs.writeFile(
    path.join(UPDATES, 'index.json'),
    JSON.stringify(index, null, 2) + '\n'
  );
  console.log(`✓ updates/index.json régénéré (${index.length} entrées)`);

  // Manifeste : source de vérité de la liste affichée par le site. On garde
  // l'ordre existant pour les fiches déjà présentes et on ajoute à la fin les
  // nouvelles fiches (triées par date), pour qu'une mise à jour ajoutée sur
  // GitHub apparaisse sans édition manuelle du manifeste.
  const manifestPath = path.join(UPDATES, 'manifest.json');
  const known = await fs.readFile(manifestPath, 'utf8')
    .then(raw => JSON.parse(raw))
    .then(list => (Array.isArray(list) ? list : []))
    .catch(() => []);
  const validSlugs = index.map(e => e.slug);
  const dateBySlug = new Map(index.map(e => [e.slug, e.date || '']));
  const manifest = known.filter((slug, i) =>
    validSlugs.includes(slug) && known.indexOf(slug) === i
  );
  const missing = validSlugs
    .filter(slug => !manifest.includes(slug))
    .sort((a, b) => String(dateBySlug.get(a)).localeCompare(String(dateBySlug.get(b))));
  manifest.push(...missing);
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`✓ updates/manifest.json régénéré (${manifest.length} entrées, ${missing.length} ajout(s))`);
}

// Diagnostic (`--check` ou TRANSLATE_CHECK=1)
if (process.argv.includes('--check') || process.env.TRANSLATE_CHECK) {
  const report = [];
  for (const p of PROVIDERS) {
    console.log(`— ${p.name} : ${p.endpoint}, modèle ${p.model}`);
    const verdict = await checkProvider(p);
    console.log(verdict.ok ? '  ✓ opérationnel' : `  ✗ ${verdict.reason}`);
    report.push({
      provider: 'nexrouter',
      endpoint: p.endpoint,
      model: p.model,
      ok: verdict.ok,
      reason: verdict.ok ? null : verdict.reason,
    });
  }
  const usable = report.filter(r => r.ok).length;
  await fs.writeFile('updates/.translation-health.json',
    JSON.stringify({ providers: report, usableProviders: usable, totalProviders: report.length }, null, 2) + '\n');
  console.log(`${usable} modèle(s) sur ${report.length} opérationnel(s) — rapport dans updates/.translation-health.json`);
  process.exit(usable ? 0 : 1);
}

const entries = await fs.readdir(UPDATES, { withFileTypes: true });
const dirs = entries.filter(e => e.isDirectory()).map(e => e.name).sort();

const jobs = [];
for (const slug of dirs) {
  const { jobs: postJobs, touched } = await planPost(slug);
  jobs.push(...postJobs);
  if (!postJobs.length && !touched) console.log(`= ${slug} : à jour`);
}

console.log(`${jobs.length} traduction(s) à produire (concurrence ${CONCURRENCY}, max. 1 requête / ${MIN_INTERVAL_MS / 1000} s, ${TOKENS_PER_MIN} tokens/min, ${MAX_TOKENS} tokens max par requête)`);

let failures = [];

if (jobs.length) {
  console.log(`modèles NexRouter, dans l'ordre : ${PROVIDERS.map(p => p.name).join(' → ')} (bascule après ${MAX_FAILURES} échecs)`);

  // Passe au modèle suivant et vérifie qu'il répond vraiment. Dès qu'un
  // modèle répond, il devient « sticky » : il sert pour toutes les
  // traductions et il est mémorisé pour les runs suivants.
  async function selectProvider() {
    while (activeIndex + 1 < PROVIDERS.length) {
      activeIndex++;
      const p = PROVIDERS[activeIndex];
      if (activeIndex > 0) console.log(`↻ bascule sur ${p.name}`);
      const verdict = await checkProvider(p);
      if (verdict.ok) {
        active = p;
        activeProbe = null;
        bulkRejection = null;
        providerFailures = 0;
        exhaustedReason = null;
        console.log(`✓ modèle retenu : ${p.model} — ${p.endpoint}`);
        await fs.writeFile(STICKY_FILE, p.model + '\n').catch(() => {});
        return true;
      }
      console.error(`✗ ${p.name} indisponible : ${verdict.reason}`);
      rejected.set(p.name, verdict.reason);
    }
    active = null;
    return false;
  }

  let pending = jobs;
  for (let pass = 1; pass <= 2 && pending.length; pass++) {
    while (pending.length && await selectProvider()) {
      const result = await runPool(pending);
      const stopReason = bulkRejection || exhaustedReason;
      if (!stopReason) {
        pending = [];
        failures = result;
        break;
      }
      console.error(`→ ${stopReason} ; ${result.length} tâche(s) reprise(s) avec le modèle suivant.`);
      pending = result;
      active = null;
      activeProbe = null;
      bulkRejection = null;
      providerFailures = 0;
      exhaustedReason = null;
    }
    if (!pending.length) break;
    failures = pending;
    if (pass === 2 || !OUTAGE_WAIT_MS) break;
    const wait = OUTAGE_WAIT_MS / 1000;
    console.error(`↻ aucun modèle disponible ; nouvelle tentative dans ${wait < 10 ? wait.toFixed(1) : Math.round(wait)} s`);
    await sleep(OUTAGE_WAIT_MS);
    activeIndex = -1;
    active = null;
    activeProbe = null;
    bulkRejection = null;
    providerFailures = 0;
    exhaustedReason = null;
    rejected.clear();
  }
}

// Génère/actualise l'index après toutes les traductions
await rebuildIndex();

if (failures.length) {
  console.error('');
  console.error(`✗ ${failures.length} traduction(s) en échec :`);
  for (const f of failures.filter(f => !f.skipped)) console.error(`  - ${f.slug}/${f.lang} : ${f.error}`);
  if (rejected.size) {
    console.error('');
    console.error('Modèles injoignables :');
    for (const [name, reason] of rejected) console.error(`  - ${name} : ${reason}`);
    console.error('');
    console.error("Quand la requête témoin « Bonjour. » est refusée elle aussi, le contenu des articles");
    console.error("n'est pas en cause : vérifier la clé (crédits épuisés, clé expirée) et les modèles.");
    console.error('  TRANSLATE_API_KEY / TRANSLATE_ENDPOINT / TRANSLATE_MODEL / TRANSLATE_MODEL_FALLBACKS');
  }
  console.error('Les traductions réussies sont conservées ; relancer le workflow reprendra les manquantes.');
  process.exitCode = 1;
} else {
  console.log(`✓ ${jobs.length} traduction(s) terminée(s)`);
}
