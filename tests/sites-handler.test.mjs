import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {createSiteHandler} from '../live/sites-handler.mjs';

const config={html:'<!doctype html><title>TEMİZ</title>',assets:{'/assets/site.js':{type:'text/javascript',body:gzipSync('window.temiz=true').toString('base64')}}};
const env={TEMIZ_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'};
test('private Site serves the current app and compressed assets, including HEAD',async()=>{
 const handle=createSiteHandler(config);
 for(const path of ['/','/live/','/admin','/partner']){const r=await handle(new Request('https://site.example'+path));assert.equal(r.status,200);assert.match(await r.text(),/TEMİZ/);assert.match(r.headers.get('cache-control'),/private/);}
 const js=await handle(new Request('https://site.example/assets/site.js'));assert.equal(await js.text(),'window.temiz=true');
 const head=await handle(new Request('https://site.example/assets/site.js',{method:'HEAD'}));assert.equal(await head.text(),'');
 assert.equal((await handle(new Request('https://site.example/missing'))).status,404);
});
test('private deployment enables real APIs while enforcing sessions and same-origin writes',async()=>{
 const handle=createSiteHandler(config,async()=>Response.json({offers:[]}));
 assert.equal((await handle(new Request('https://site.example/api/app/group'),env)).status,401);
 const publicCatalog=await handle(new Request('https://site.example/api/public/offers'),env);
 assert.equal(publicCatalog.status,503); // An invalid upstream shape fails closed.
 const denied=await handle(new Request('https://site.example/api/app/group-create',{method:'POST',headers:{Origin:'https://other.example'},body:'{}'}),env);
 assert.equal(denied.status,403);
 assert.equal((await handle(new Request('https://site.example/api/auth/session'))).status,503);
});
test('AI gateway checks origin and forwards only the session and question',async()=>{
 const seen=[];const handle=createSiteHandler({html:'ok',assets:{}},async(url,options)=>{seen.push({url:String(url),options});if(String(url).startsWith('https://temiz-iz-ai-helper.'))return Response.json({answer:'Answer'});throw Error('unexpected');});
 const env={TEMIZ_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',TEMIZ_AI_ENABLED:'true'};
 const make=(origin,cookie='__Host-ti_access=ey.example.token')=>new Request('https://site.example/api/assistant',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({message:'What is recycling?',language:'en'})});
 assert.equal((await handle(make('https://evil.example'),env)).status,403);assert.equal((await handle(make('https://site.example',''),env)).status,401);assert.equal(seen.length,0);
 const r=await handle(make('https://site.example'),env);assert.equal(r.status,200);assert.equal((await r.json()).answer,'Answer');assert.equal(seen.length,1);assert.equal(JSON.parse(seen[0].options.body).message,'What is recycling?');assert.equal(seen[0].options.headers.Authorization,'Bearer ey.example.token');assert.ok(!seen[0].options.headers.Cookie);
});
test('AI capabilities are reported as disabled until explicitly enabled',async()=>{
 const handle=createSiteHandler({html:'ok',assets:{}});const r=await handle(new Request('https://site.example/api/assistant-status'),{TEMIZ_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'});assert.deepEqual(await r.json(),{available:false});
 const attempted=await handle(new Request('https://site.example/api/assistant',{method:'POST',headers:{Origin:'https://site.example','Content-Type':'application/json'},body:'{}'}),{TEMIZ_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'});assert.equal(attempted.status,503);
});
