// Build a public, standalone demonstration Worker from the Vite preview build.
// This serves client-only demo data and is not connected to the live API.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = resolve('preview-dist');
const assets = {};
for (const file of await readdir(resolve(root, 'assets'))) {
  const type = file.endsWith('.css') ? 'text/css; charset=utf-8' : file.endsWith('.js') ? 'text/javascript; charset=utf-8' : null;
  if (!type) throw new Error(`Unexpected demo asset: ${file}`);
  const content = await readFile(resolve(root, 'assets', file));
  assets[`/assets/${file}`] = { type, body: gzipSync(content).toString('base64') };
}
const html = await readFile(resolve(root, 'preview/index.html'), 'utf8');
const worker = `const ASSETS = ${JSON.stringify(assets)};
const HTML = ${JSON.stringify(html)};
const common = { 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
export default {
  async fetch(req) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', {status:405, headers:common});
    const url = new URL(req.url);
    const item = ASSETS[url.pathname];
    if (item) {
      const bytes = Uint8Array.from(atob(item.body), c => c.charCodeAt(0));
      const body = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      return new Response(req.method === 'HEAD' ? null : body, {headers:{...common,'Content-Type':item.type,'Cache-Control':'public, max-age=3600'}});
    }
    if (url.pathname === '/' || url.pathname === '/admin' || url.pathname === '/partner') {
      return new Response(req.method === 'HEAD' ? null : HTML, {headers:{...common,'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
    }
    return new Response('Not found', {status:404,headers:common});
  }
};`;
await writeFile(resolve(root, 'public-worker.mjs'), worker);
