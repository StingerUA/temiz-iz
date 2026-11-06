import test from 'node:test';import assert from 'node:assert/strict';import {createInsights} from '../supabase/functions/eco-insights/handler.mjs';import worker from '../worker/temiz-ai/index.mjs';
const id='00000000-0000-4000-8000-000000000001',config={SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-key'};
const request=(path,method='GET',body)=>new Request('https://example.supabase.co/functions/v1/eco-insights/'+path,{method,headers:{Authorization:'Bearer token',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
test('insights uses verified identity and restricts visibility payload',async()=>{let calls=[];const http=async(url,opts)=>{calls.push({url:String(url),opts});if(String(url).endsWith('/auth/v1/user'))return Response.json({id,email_confirmed_at:'2026-01-01'});if(String(url).endsWith('/eco_lifetime_streak'))return Response.json(3);return Response.json(opts.body?.includes('p_visible')?true:{approved_items:12});};const api=createInsights(config,http);
 assert.equal((await api(new Request('https://example.supabase.co/functions/v1/eco-insights/insights'))).status,401);
 let r=await api(request('insights'));assert.equal(r.status,200);assert.equal((await r.json()).insights.approved_items,12);assert.equal(JSON.parse(calls.at(-1).opts.body).p_actor,id);assert.equal((await createInsights(config,http)(request('insights'))).status,200);
 r=await api(request('ranking-visibility','POST',{visible:true,p_actor:'00000000-0000-4000-8000-000000000999'}));assert.equal(r.status,200);assert.deepEqual(JSON.parse(calls.at(-1).opts.body),{p_actor:id,p_visible:true});
 assert.equal((await api(request('ranking-visibility','POST',{visible:'yes'}))).status,400);assert.equal((await api(request('ranking-today-world'))).status,404);
});
test('AI service validates an authenticated user and enforces the database quota',async()=>{
 const original=globalThis.fetch;let calls=0;globalThis.fetch=async(url,options)=>{assert.match(String(url),/eco-insights\/ai-claim$/);return new Response('{}',{status:options.headers.Authorization==='Bearer valid.token'?200:401});};
 try{const env={SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',AI:{run:async(model,args)=>{calls++;assert.equal(model,'@cf/meta/llama-3.3-70b-instruct-fp8-fast');assert.equal(args.max_tokens,240);return {response:'Merhaba!'};}}};
 const req=auth=>new Request('https://ai.example/',{method:'POST',headers:{Authorization:auth,apikey:'sb_publishable_test','Content-Type':'application/json'},body:JSON.stringify({message:'Merhaba',language:'tr'})});
 assert.equal((await worker.fetch(req('Bearer wrong'),env)).status,401);assert.equal(calls,0);const r=await worker.fetch(req('Bearer valid.token'),env);assert.equal(r.status,200);assert.deepEqual(await r.json(),{answer:'Merhaba!'});assert.equal(calls,1);
 }finally{globalThis.fetch=original;}
});
test('AI artwork accepts only a preset and sends no personal data to the model',async()=>{
 const original=globalThis.fetch;globalThis.fetch=async()=>Response.json({ok:true});let observed;
 try{const env={SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',AI:{run:async(model,args)=>{observed={model,args};return {image:'aGVsbG8='};}}};const make=message=>new Request('https://ai.example/',{method:'POST',headers:{Authorization:'Bearer valid.token',apikey:'sb_publishable_test','Content-Type':'application/json'},body:JSON.stringify({message,mode:'image',language:'tr'})});
 const r=await worker.fetch(make('forest'),env);assert.equal(r.status,200);assert.equal((await r.json()).image,'aGVsbG8=');assert.equal(observed.model,'@cf/black-forest-labs/flux-1-schnell');assert.equal(observed.args.steps,4);assert.equal((await worker.fetch(make('untrusted prompt'),env)).status,400);
 }finally{globalThis.fetch=original;}
});
