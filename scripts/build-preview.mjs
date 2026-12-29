#!/usr/bin/env node
/* ── Build de la preview Freebuff Sites (branche beta) ──
   Construit un dossier autonome à publier en preview, sans toucher à la prod :

       node scripts/build-preview.mjs [dossier_sortie]

   Le Worker sert les fichiers statiques avec repli SPA (toutes les pages
   passent par index.html sans rechargement complet) et relaie en lecture
   seule /api/* et /updates/* vers le site de production.
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(ROOT, process.argv[2] || 'preview-dist');
const ASSETS = path.join(OUT, 'assets');

// Tout ce qui n'est pas dans la liste est copié tel quel (script.js inclus).
const EXCLUDE = new Set([
  '.git', '.github', '.freebuff-preview', 'mc-preview', 'preview-dist',
  'node_modules', 'updates', 'netlify', 'scripts', 'sql', 'netlify.toml', '_redirects',
]);

const WORKER = `// Preview Worker (branche beta) : fichiers statiques + repli SPA, et relais
// en lecture seule de /api/* et /updates/* vers la production.
const PROD = 'https://multicraft-info.netlify.app';

async function proxy(request, url) {
  const target = new URL(url.pathname + url.search, PROD);
  const headers = new Headers(request.headers);
  headers.delete('host');
  const init = { method: request.method, headers, redirect: 'manual' };
  if (request.method !== 'GET' && request.method !== 'HEAD') init.body = request.body;
  return fetch(target, init);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/updates/')) {
      return proxy(request, url);
    }
    const response = await env.ASSETS.fetch(request);
    if (response.status === 404 && request.method === 'GET' && !/\\.[a-zA-Z0-9]+$/.test(url.pathname)) {
      return env.ASSETS.fetch(new Request(new URL('/index.html', url), request));
    }
    return response;
  }
};
`;

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(ASSETS, { recursive: true });
for (const entry of fs.readdirSync(ROOT, { withFileTypes: true })) {
  if (EXCLUDE.has(entry.name)) continue;
  fs.cpSync(path.join(ROOT, entry.name), path.join(ASSETS, entry.name), { recursive: true });
}

if (!fs.existsSync(path.join(ASSETS, 'script.js'))) {
  throw new Error('script.js manquant dans le build de la preview');
}

fs.writeFileSync(path.join(OUT, 'worker.js'), WORKER);
fs.writeFileSync(path.join(OUT, 'freebuff-site.json'), JSON.stringify({
  entrypoint: 'worker.js',
  compatibilityDate: '2026-12-29',
  modules: [{ name: 'worker.js', type: 'esm', path: 'worker.js' }],
  assetsDirectory: 'assets',
  spa: true,
}, null, 2) + '\n');

console.log('Preview prête dans ' + OUT);
