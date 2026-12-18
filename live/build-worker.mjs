import {copyFile, readdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {gzipSync} from 'node:zlib';

// Staging is locked by default. An explicit build flag enables the public pilot.
const hash=process.env.TEMIZ_STAGING_HASH;
const key=process.env.TEMIZ_SUPABASE_PUBLISHABLE_KEY;
const publicPilot=process.env.TEMIZ_PUBLIC_PILOT==='true';
if(!publicPilot&&!/^[a-f0-9]{64}$/.test(hash||''))throw Error('Set TEMIZ_STAGING_HASH to the SHA-256 hash of a random token.');
if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key||''))throw Error('Set TEMIZ_SUPABASE_PUBLISHABLE_KEY.');
const root=resolve('live-dist'),assets={};
for(const file of await readdir(resolve(root,'assets'))){
 const type=file.endsWith('.css')?'text/css; charset=utf-8':file.endsWith('.js')?'text/javascript; charset=utf-8':file.endsWith('.png')?'image/png':file.endsWith('.webp')?'image/webp':null;
 if(!type)throw Error(`Unexpected asset: ${file}`);
 assets[`/assets/${file}`]={type,body:gzipSync(await readFile(resolve(root,'assets',file))).toString('base64')};
}
const html=await readFile(resolve(root,'live/index.html'),'utf8');
const source=`import {createGateway} from './gateway.mjs';
import {handleAssistant} from './assistant-handler.mjs';
const ASSETS=${JSON.stringify(assets)},HTML=${JSON.stringify(html)},EXPECTED=${JSON.stringify(hash||'')},PUBLIC_PILOT=${JSON.stringify(publicPilot)};
const gateway=createGateway({SUPABASE_URL:'https://uqgeyeqoyoopikhjtgxi.supabase.co',SUPABASE_PUBLISHABLE_KEY:${JSON.stringify(key)}});
const headers={'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
async function valid(token){
 if(!/^[A-Za-z0-9_-]{43}$/.test(token||''))return false;
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
 let diff=0;for(let i=0;i<bytes.length;i++)diff|=bytes[i]^parseInt(EXPECTED.slice(i*2,i*2+2),16);return diff===0;
}
export default {async fetch(req,env={}){
 const u=new URL(req.url),link=u.searchParams.get('preview');
 if(!PUBLIC_PILOT){
  if(req.method==='GET'&&link&&await valid(link))return new Response(null,{status:303,headers:{...headers,'Cache-Control':'no-store','Location':'/','Set-Cookie':'temiz_stage='+link+'; Path=/; Max-Age=86400; Secure; HttpOnly; SameSite=Lax'}});
  const token=(req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('temiz_stage='))?.slice(12);
  if(!await valid(token))return new Response('Not found',{status:404,headers:{...headers,'Cache-Control':'no-store'}});
 }
 if(u.pathname.startsWith('/api/')||u.pathname==='/auth/callback'){
  const enabled=PUBLIC_PILOT;
  if(!enabled)return new Response(JSON.stringify({error:'not_ready'}),{status:503,headers:{...headers,'Content-Type':'application/json','Cache-Control':'no-store'}});
  if(u.pathname==='/api/assistant'||u.pathname==='/api/assistant-status'){
   return (await handleAssistant(req,{...env,TEMIZ_SUPABASE_PUBLISHABLE_KEY:${JSON.stringify(key)}},headers))||new Response('Not found',{status:404,headers});
  }
  return (await gateway(req))||new Response('Not found',{status:404,headers});
 }
 if(req.method!=='GET'&&req.method!=='HEAD')return new Response('Method not allowed',{status:405,headers});
 if(u.pathname.startsWith('/desktop-art/')){
  const file=u.pathname.slice('/desktop-art/'.length);
  if(!['account-pc.webp','friends-pc.webp','market.webp'].includes(file)||!env.ASSETS)return new Response('Not found',{status:404,headers});
  const target=new URL(req.url);target.pathname='/'+file;target.search='';
  return env.ASSETS.fetch(new Request(target,req));
 }
 if(u.pathname.startsWith('/mobile-art/')){
  const file=u.pathname.slice('/mobile-art/'.length);
  if(!['account-mobile.webp','market-mobile.webp','friends-mobile.webp'].includes(file)||!env.ASSETS)return new Response('Not found',{status:404,headers});
  const target=new URL(req.url);target.pathname='/'+file;target.search='';
  return env.ASSETS.fetch(new Request(target,req));
 }
 const item=ASSETS[u.pathname];
 if(item){const bytes=Uint8Array.from(atob(item.body),c=>c.charCodeAt(0));const body=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));return new Response(req.method==='HEAD'?null:body,{headers:{...headers,'Content-Type':item.type,'Cache-Control':'private, max-age=3600'}});}
 if(u.pathname==='/')return new Response(req.method==='HEAD'?null:HTML,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
 return new Response('Not found',{status:404,headers});
}};`;
await copyFile(resolve('live/gateway.mjs'),resolve(root,'gateway.mjs'));
await copyFile(resolve('live/assistant-handler.mjs'),resolve(root,'assistant-handler.mjs'));
await writeFile(resolve(root,'worker.mjs'),source);
