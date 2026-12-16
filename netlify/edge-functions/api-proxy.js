// ── MultiCraft Info — proxy API signé (Netlify Edge Function) ──
//
// Le navigateur n'appelle plus directement le Worker Cloudflare : il appelle
// `/api/...` sur le domaine Netlify. Cette fonction serveur :
//
//   1. reçoit la requête (même origine → aucun CORS, aucune URL de Worker
//      exposée dans le JS public) ;
//   2. signe l'appel avec un HMAC-SHA256 calculé à partir d'un secret qui
//      n'existe QUE dans les variables d'environnement Netlify (jamais envoyé
//      au navigateur) ;
//   3. transmet l'IP réelle du visiteur, elle aussi couverte par la signature,
//      pour que le Worker et le backend Python rate-limitent la bonne IP ;
//   4. relaie la réponse telle quelle.
//
// Sans ce secret, impossible de fabriquer une requête acceptée par le Worker :
// scraper *.workers.dev directement renvoie 403, même avec un Origin falsifié.
//
// Variables d'environnement Netlify (Site configuration → Environment
// variables, portée « Functions ») :
//
//   WORKER_ORIGIN         URL du Worker (ex. https://multicraft-servers.creatif-france.workers.dev)
//   WORKER_SHARED_SECRET  MÊME valeur que WORKER_SHARED_SECRET côté Cloudflare
//   SITE_ORIGIN           (optionnel) origine envoyée au Worker, par défaut
//                         https://multicraft-info.netlify.app

const WORKER_ORIGIN = (Deno.env.get('WORKER_ORIGIN') || 'https://multicraft-servers.creatif-france.workers.dev')
  .trim()
  .replace(/\/+$/, '');
// `.trim()` : les champs de valeur d'un dashboard acceptent les retours à la
// ligne. Un "\n" invisible en fin de valeur suffit à invalider TOUTES les
// signatures (403 « signature-invalide ») alors que les deux secrets semblent
// identiques. Le Worker applique le même nettoyage.
const SHARED_SECRET = (Deno.env.get('WORKER_SHARED_SECRET') || '').trim();
const SITE_ORIGIN = (Deno.env.get('SITE_ORIGIN') || 'https://multicraft-info.netlify.app').trim();

// ── Recherche IA ──
// Le fournisseur est compatible OpenAI (NexRouter, déjà utilisé par les
// traductions). Variables Netlify : AI_SEARCH_ENDPOINT, AI_SEARCH_API_KEY et
// AI_SEARCH_MODEL ; à défaut on reprend TRANSLATE_ENDPOINT / TRANSLATE_API_KEY /
// TRANSLATE_MODEL. Sans clé, la recherche reste fonctionnelle grâce à un
// découpage local des mots de la demande.
const AI_ENDPOINT = (
  Deno.env.get('AI_SEARCH_ENDPOINT') ||
  Deno.env.get('TRANSLATE_ENDPOINT') ||
  'https://nexrouter.creatif-france.workers.dev/v1'
).trim().replace(/\/+$/, '');
const AI_API_KEY = (Deno.env.get('AI_SEARCH_API_KEY') || Deno.env.get('TRANSLATE_API_KEY') || '').trim();
const AI_MODELS = (Deno.env.get('AI_SEARCH_MODEL') || Deno.env.get('TRANSLATE_MODEL') || 'glm-5.3-flash,gpt-oss-120b')
  .split(/[\s,]+/)
  .map((model) => model.trim())
  .filter(Boolean);
const AI_SEARCH_LIMIT_DEFAULT = 10;
const AI_SEARCH_LIMIT_MAX = 50;
const SUPPORTED_DB_LANGS = new Set(['original', 'english', 'french', 'turkish', 'ukrainian', 'russian']);
// Mots vides retirés quand l'IA n'est pas disponible (repli local).
const FALLBACK_STOP_WORDS = new Set([
  'un', 'une', 'des', 'de', 'du', 'le', 'la', 'les', 'pour', 'avec', 'sur', 'dans', 'sans',
  'serveur', 'serveurs', 'server', 'servers', 'jeu', 'jeux', 'game', 'games', 'jouer', 'play',
  'multijoueur', 'multiplayer', 'et', 'ou', 'or', 'and', 'the', 'for', 'with', 'a', 'an', 'of',
  'to', 'in', 'on', 'qui', 'que', 'cherche', 'recherche', 'search', 'find', 'trouve', 'trouver',
  'meilleur', 'meilleurs', 'best', 'good', 'bon', 'bonne', 'some', 'any', 'mon', 'ma', 'mes',
  'my', 'est', 'sont', 'is', 'are', 'i', 'want', 'would', 'like', 'aimerais', 'veux', 'voudrais',
  'pas', 'mais', 'but', 'comme', 'like', 'type', 'genre', 'style', 'environ', 'autour',
]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Normalise un texte pour la comparaison (minuscules, sans accents, ponctuation retirée). */
function normalizeSearchText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Reconnaît GET /ai-search et GET /db/<lang>/ai-search (côté /api). */
function aiSearchRoute(apiPath) {
  if (apiPath === '/ai-search') return { pathLang: null };
  const match = apiPath.match(/^\/db\/([a-z]+)\/ai-search$/i);
  if (match) return { pathLang: match[1] };
  return null;
}

/** Repli sans IA : garde les mots utiles de la demande. */
function fallbackKeywords(query) {
  const rawTokens = String(query || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const token of rawTokens) {
    const normalized = normalizeSearchText(token);
    if (token.length < 3 || normalized.length < 3) continue;
    if (FALLBACK_STOP_WORDS.has(normalized)) continue;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(token);
    if (out.length >= 5) break;
  }
  return out.length ? out : [String(query || '').trim()].filter(Boolean);
}

/** Nettoie la liste de mots-clés renvoyée par l'IA. */
function sanitizeKeywords(list) {
  const out = [];
  const seen = new Set();
  if (!Array.isArray(list)) return out;
  for (const item of list) {
    const keyword = String(item || '').trim().replace(/^["'\s]+|["'\s]+$/g, '');
    if (!keyword || keyword.length > 80) continue;
    const key = keyword.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(keyword);
    if (out.length >= 5) break;
  }
  return out;
}

/** Demande à l'IA de transformer la demande naturelle en mots-clés de recherche. */
async function askAiForKeywords(query) {
  if (!AI_API_KEY || !AI_ENDPOINT) return null;
  const system = `You turn a natural-language request about MultiCraft game servers into keywords for a simple substring search over server names and descriptions.
Return ONLY one valid JSON object with this exact shape: {"keywords":["..."]}
Rules:
- Give 2 to 5 single words or very short expressions (no sentences), lowercase, ordered from most to least important.
- Include variants in French and English plus common synonyms or translations likely to appear in server names or descriptions.
- Example: "un serveur pvp médiéval" can give ["médiéval","medieval","pvp","rpg","château","chevaliers"].
- Do not include generic words such as serveur, server, jeu, game, un, une, des, pour, avec, the, a, of, for, and, multijoueur, multiplayer, jouer, play.
- No markdown, no explanation, no emojis.`;
  const user = String(query || '').slice(0, 500);
  for (const model of AI_MODELS) {
    try {
      const res = await fetch(`${AI_ENDPOINT}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${AI_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 220,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        console.warn(`[ai-search] modèle ${model} refusé (HTTP ${res.status})`);
        // Clé invalide : inutile d'essayer les modèles suivants.
        if (res.status === 401 || res.status === 403) break;
        continue;
      }
      const data = await res.json();
      const raw = String(data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content || '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .trim();
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) continue;
      try {
        const parsed = JSON.parse(match[0]);
        const keywords = sanitizeKeywords(parsed && parsed.keywords);
        if (keywords.length) return keywords;
      } catch (error) {
        console.warn(`[ai-search] réponse JSON invalide (${model}) : ${error.message}`);
      }
    } catch (error) {
      console.warn(`[ai-search] modèle ${model} injoignable : ${error.message}`);
    }
  }
  return null;
}

/** Signe un GET interne vers le Worker (même schéma que le proxy principal). */
async function fetchWorkerGet(backendPath, request, context) {
  const clientIp = context.ip
    || request.headers.get('x-nf-client-connection-ip')
    || '0.0.0.0';
  const timestamp = Date.now().toString();
  const payload = `${timestamp}\nGET\n${backendPath}\n${clientIp}`;
  const signature = await hmacBase64(SHARED_SECRET, payload);
  return fetch(WORKER_ORIGIN + backendPath, {
    method: 'GET',
    headers: {
      'X-MCS-Timestamp': timestamp,
      'X-MCS-Signature': signature,
      'X-MCS-Client-IP': clientIp,
      Origin: SITE_ORIGIN,
      Accept: 'application/json',
      'User-Agent': request.headers.get('user-agent') || 'MultiCraft-Info',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(9000),
  });
}

/** Extrait les serveurs d'une réponse API (liste directe ou enveloppée). */
function extractServerList(data) {
  const found = new Map();
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (node.server_id) {
      if (!found.has(node.server_id)) found.set(node.server_id, node);
      return;
    }
    Object.keys(node).forEach((key) => walk(node[key]));
  }
  walk(data);
  return Array.from(found.values());
}

/** Score un serveur pour la demande : nom > description > administrateur, + mode. */
function scoreServerForKeywords(server, keywords) {
  const name = normalizeSearchText(server.server_name);
  const desc = normalizeSearchText(server.description);
  const admin = normalizeSearchText(server.admin_name);
  let score = 0;
  let distinct = 0;
  for (const keyword of keywords) {
    const word = normalizeSearchText(keyword);
    if (!word) continue;
    let hit = 0;
    if (name.includes(word)) hit += name.split(/\s+/).includes(word) ? 6 : 4;
    if (desc.includes(word)) hit += 2;
    if (admin.includes(word)) hit += 1;
    if (word === 'pvp' && server.pvp === true) hit += 2;
    else if ((word === 'creatif' || word === 'creative') && server.creative_mode === true) hit += 2;
    else if ((word === 'survie' || word === 'survival') && !server.creative_mode && !server.pvp) hit += 2;
    else if (word === 'hardcore' && server.hardcore === true) hit += 2;
    else if ((word === 'adulte' || word === 'adult' || word === '18') && server.adult === true) hit += 1;
    if (hit > 0) {
      distinct += 1;
      score += hit;
    }
  }
  score += distinct * 2;
  return score;
}

/** Recherche IA : mots-clés par l'IA, puis recherche API et classement. */
async function runAiSearch({ query, lang, limit, country }, request, context) {
  const aiKeywords = await askAiForKeywords(query);
  const keywords = aiKeywords || fallbackKeywords(query);
  if (!aiKeywords) console.warn('[ai-search] repli local sans IA :', keywords.join(', '));

  const countryParam = country ? '&country=' + encodeURIComponent(country) : '';
  const candidates = new Map();
  let successful = 0;
  let lastStatus = 0;

  for (let i = 0; i < keywords.length; i++) {
    if (i > 0) await sleep(150);
    const keyword = keywords[i];
    const backendPath = `/db/${encodeURIComponent(lang)}/search?q=${encodeURIComponent(keyword)}${countryParam}`;
    try {
      let res = await fetchWorkerGet(backendPath, request, context);
      if (res.status === 429) {
        const retryAfter = parseInt(res.headers.get('retry-after') || '1', 10);
        await sleep(Math.min(3000, Math.max(400, (Number.isFinite(retryAfter) ? retryAfter : 1) * 1000)));
        res = await fetchWorkerGet(backendPath, request, context);
      }
      if (!res.ok) {
        lastStatus = res.status;
        console.warn(`[ai-search] recherche « ${keyword} » : HTTP ${res.status}`);
        if (res.status === 401 || res.status === 403) break;
        continue;
      }
      successful += 1;
      const data = await res.json();
      const servers = extractServerList(data);
      for (const server of servers) {
        if (server && server.server_id && !candidates.has(server.server_id)) {
          candidates.set(server.server_id, server);
        }
      }
    } catch (error) {
      console.warn(`[ai-search] recherche « ${keyword} » impossible : ${error.message}`);
    }
  }

  if (successful === 0 && lastStatus) return { ok: false, status: lastStatus };

  const servers = Array.from(candidates.values())
    .map((server) => ({ server, score: scoreServerForKeywords(server, keywords) }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const aOnline = a.server.online ? 1 : 0;
      const bOnline = b.server.online ? 1 : 0;
      if (bOnline !== aOnline) return bOnline - aOnline;
      return (b.server.connected_players || 0) - (a.server.connected_players || 0);
    })
    .slice(0, limit)
    .map((item) => item.server);

  return { ok: true, servers };
}

/** Handler des endpoints IA (/api/ai-search et /api/db/<lang>/ai-search). */
async function handleAiSearch(request, url, route, context) {
  if (!SHARED_SECRET) {
    console.error('[ai-search] WORKER_SHARED_SECRET manquant dans les variables Netlify');
    return json(503, { error: 'proxy misconfigured' });
  }
  const query = (url.searchParams.get('q') || '').trim();
  if (!query) return json(400, { error: 'missing query' });

  const rawLang = (route.pathLang || url.searchParams.get('lang') || 'original').trim().toLowerCase();
  const lang = SUPPORTED_DB_LANGS.has(rawLang) ? rawLang : 'original';
  const parsedLimit = parseInt(url.searchParams.get('limit') || '', 10);
  const limit = Number.isFinite(parsedLimit) && parsedLimit > 0
    ? Math.min(parsedLimit, AI_SEARCH_LIMIT_MAX)
    : AI_SEARCH_LIMIT_DEFAULT;
  const rawCountry = (url.searchParams.get('country') || '').trim().toUpperCase();
  const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : null;

  try {
    const result = await runAiSearch({ query: query.slice(0, 500), lang, limit, country }, request, context);
    if (!result.ok) return json(502, { error: 'upstream unavailable' });
    const headers = jsonHeaders();
    if (request.method === 'HEAD') return new Response(null, { status: 200, headers });
    return new Response(JSON.stringify(result.servers), { status: 200, headers });
  } catch (error) {
    console.error('[ai-search] erreur :', error.message);
    return json(502, { error: 'ai search failed' });
  }
}

/** En-têtes envoyés au navigateur (JSON, jamais mis en cache). */
function jsonHeaders(extra = {}) {
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extra,
  };
}

function json(status, body, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders(extra) });
}

/** HMAC-SHA256 → base64 (même algorithme que worker.js). */
async function hmacBase64(secret, message) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return btoa(String.fromCharCode(...new Uint8Array(signature)));
}

export default async function handler(request, context) {
  const url = new URL(request.url);

  // Endpoints de recherche IA : traités ici (le Worker ne les expose pas).
  const apiPath = url.pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  const aiRoute = aiSearchRoute(apiPath);
  if (aiRoute) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return json(405, { error: 'method not allowed' }, { Allow: 'GET, HEAD' });
    }
    return handleAiSearch(request, url, aiRoute, context);
  }

  // /api/db/french?p=50,1  →  /db/french?p=50,1 (chemin relayé au Worker).
  const backendPath = url.pathname.replace(/^\/api/, '') + url.search;
  if (!backendPath || backendPath === '/') {
    return json(404, { error: 'not found' });
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return json(405, { error: 'method not allowed' }, { Allow: 'GET, HEAD' });
  }

  // Sans secret, aucun appel ne peut être signé : on échoue explicitement
  // plutôt que de laisser passer des requêtes non signées.
  if (!SHARED_SECRET) {
    console.error('[api-proxy] WORKER_SHARED_SECRET manquant dans les variables Netlify');
    return json(503, { error: 'proxy misconfigured' });
  }

  // IP réelle du visiteur : fournie par Netlify (context.ip), couverte par la
  // signature pour que le Worker ne puisse pas la recevoir falsifiée.
  const clientIp = context.ip
    || request.headers.get('x-nf-client-connection-ip')
    || '0.0.0.0';

  const timestamp = Date.now().toString();
  // Message signé — DOIT rester identique dans worker.js (verifySignature).
  const payload = `${timestamp}\n${request.method}\n${backendPath}\n${clientIp}`;
  const signature = await hmacBase64(SHARED_SECRET, payload);

  const upstreamHeaders = {
    'X-MCS-Timestamp': timestamp,
    'X-MCS-Signature': signature,
    'X-MCS-Client-IP': clientIp,
    Origin: SITE_ORIGIN,
    Accept: 'application/json',
    'User-Agent': request.headers.get('user-agent') || 'MultiCraft-Info',
  };
  // La condition If-None-Match n'est pas relayée : le Worker renvoie du JSON
  // volatile, et cela évite de propager des 304 incohérents au navigateur.

  let upstream;
  try {
    upstream = await fetch(WORKER_ORIGIN + backendPath, {
      method: request.method,
      headers: upstreamHeaders,
      redirect: 'follow',
    });
  } catch (error) {
    console.error('[api-proxy] Worker injoignable :', error.message);
    return json(502, { error: 'upstream unavailable' });
  }

  const headers = new Headers();
  headers.set('Content-Type', upstream.headers.get('content-type') || 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  // Utile au client pour respecter le rate limiting du Worker/backend.
  const retryAfter = upstream.headers.get('retry-after');
  if (retryAfter) headers.set('Retry-After', retryAfter);
  const requestId = upstream.headers.get('x-request-id');
  if (requestId) headers.set('X-Request-Id', requestId);

  return new Response(upstream.body, { status: upstream.status, headers });
}
