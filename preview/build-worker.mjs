import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

// The bearer link itself is supplied out of band and never written to the repository.
const hash = process.env.TEMIZ_PREVIEW_HASH;
if (!hash || !/^[a-f0-9]{64}$/.test(hash)) throw new Error('Set TEMIZ_PREVIEW_HASH to the link token SHA-256.');
const root = resolve('preview-dist');
const assets = {};
for (const file of await readdir(resolve(root, 'assets'))) {
  const contentType = file.endsWith('.css') ? 'text/css; charset=utf-8' : file.endsWith('.js') ? 'text/javascript; charset=utf-8' : null;
  if (!contentType) throw new Error(`Unexpected preview asset: ${file}`);
  const content = await readFile(resolve(root, 'assets', file));
  assets[`/assets/${file}`] = { type: contentType, body: gzipSync(content).toString('base64') };
}
const html = (await readFile(resolve(root, 'preview/index.html'), 'utf8'))
  .replace(/(\/assets\/[^" ]+\.(?:js|css))/g, '$1?v=2');
const worker = `const ASSETS = ${JSON.stringify(assets)};
const HTML = ${JSON.stringify(html)};
const EXPECTED = ${JSON.stringify(hash)};
async function valid(token) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token || '')) return false;
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  let diff = 0;
  for (let i = 0; i < bytes.length; i++) diff |= bytes[i] ^ parseInt(EXPECTED.slice(i * 2, i * 2 + 2), 16);
  return diff === 0;
}
const common = { 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
export default {
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', {status: 405, headers: common});
    const linkToken = url.searchParams.get('preview');
    if (linkToken && await valid(linkToken)) {
      return new Response(null, {status: 303, headers: {...common, 'Cache-Control':'no-store', 'Location':'/', 'Set-Cookie': 'temiz_preview=' + linkToken + '; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax'}});
    }
    const cookies = req.headers.get('Cookie') || '';
    const token = cookies.split(';').map(v => v.trim()).find(v => v.startsWith('temiz_preview='))?.slice(14);
    if (!await valid(token)) return new Response('Not found', {status:404, headers:{...common, 'Cache-Control':'no-store'}});
    const item = ASSETS[url.pathname];
    if (item) {
      const bytes = Uint8Array.from(atob(item.body), c => c.charCodeAt(0));
      const body = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      return new Response(req.method === 'HEAD' ? null : body, {headers:{...common,'Content-Type':item.type,'Cache-Control':'private, max-age=3600'}});
    }
    if (url.pathname === '/' || url.pathname === '/admin' || url.pathname === '/partner') return new Response(req.method === 'HEAD' ? null : HTML,{headers:{...common,'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
    return new Response('Not found', {status:404, headers:common});
  }
};`;
await writeFile(resolve(root, 'worker.mjs'), worker);
