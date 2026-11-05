import test from 'node:test';
import assert from 'node:assert/strict';
import {createApi} from '../supabase/functions/eco-api/api.mjs';
const TIME=Date.now(),FIX={latitude:37.01,longitude:35.32,accuracy:12,timestamp:TIME};
const LOCATION={selected:{latitude:37.01,longitude:35.32},origin:FIX,photos:[{...FIX,capturedAt:TIME}]};
const USER='00000000-0000-4000-8000-000000000002',OTHER='00000000-0000-4000-8000-000000000003',SPOT='00000000-0000-4000-8000-000000000010',NONCE='00000000-0000-4000-8000-000000000011';
const cfg={SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-key',EXPERIMENTAL_REPORTS:'true',GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',GOOGLE_REFRESH_TOKEN:'refresh',GOOGLE_FOLDER_ID:'testFolder0001'};
const json=(v,status=200)=>new Response(v===null?null:JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});
const request=(path,method='GET',body)=>new Request('https://example.supabase.co/functions/v1/eco-api/'+path,{method,headers:{Authorization:'Bearer token',...(body&&!(body instanceof FormData)?{'Content-Type':'application/json'}:{})},body:body instanceof FormData?body:body?JSON.stringify(body):undefined});
function form(){const f=new FormData();for(const [k,v] of Object.entries({nonce:NONCE,city:'Adana',latitude:'37.01',longitude:'35.32',waste_type:'plastic',count:'2',consent:'true'}))f.set(k,v);f.set('location',JSON.stringify(LOCATION));f.set('photo',new Blob([new Uint8Array([255,216,255,1,0,0])],{type:'image/jpeg'}),'test.jpg');return f;}
function mock({admin=false,spot=null,duplicate=false}={}){
 const calls=[];return {calls,fetch:async(target,opts={})=>{
  const u=new URL(target);calls.push({url:u,method:opts.method||'GET',body:typeof opts.body==='string'?opts.body:null});
  if(u.pathname==='/auth/v1/user')return json({id:USER,email_confirmed_at:'2026-01-01'});
  if(u.pathname==='/rest/v1/eco_profiles')return json([{user_id:USER,is_admin:admin,is_blocked:false}]);
  if(u.pathname==='/rest/v1/eco_litter_spots')return json(spot?[spot]:[]);
  if(u.pathname==='/rest/v1/eco_report_photos')return json([]);
  if(u.pathname==='/rest/v1/eco_photo_fingerprints')return json(duplicate?[{sha256:'a'.repeat(64)}]:[]);
  if(u.hostname==='oauth2.googleapis.com')return json({access_token:'temporary'});
  if(u.pathname==='/upload/drive/v3/files')return json({id:'testFileId00001',mimeType:'image/jpeg'});
  if(u.pathname==='/rest/v1/rpc/eco_create_litter_spot_geo')return json([{spot_id:SPOT,created:true}]);
  if(u.pathname==='/rest/v1/rpc/eco_moderate_litter_spot')return json(null,204);
  throw Error('unexpected request '+u.pathname);
 }};
}
test('map query restricts results to approved or own submissions',async()=>{
 const m=mock(),r=await createApi(cfg,m.fetch)(request('spots'));assert.equal(r.status,200);
 const call=m.calls.find(x=>x.url.pathname==='/rest/v1/eco_litter_spots');
 assert.equal(call.url.searchParams.get('or'),`(status.eq.approved,user_id.eq.${USER})`);
 assert.ok(!call.url.searchParams.get('select').includes('drive_file_id'));
});
test('pending photo cannot be retrieved by another ordinary user',async()=>{
 const m=mock({spot:{user_id:OTHER,status:'pending',drive_file_id:'secret',media_type:'image/jpeg'}});
 const r=await createApi(cfg,m.fetch)(request('spot-photo/'+SPOT));assert.equal(r.status,404);
 assert.ok(!m.calls.some(x=>x.url.hostname==='oauth2.googleapis.com'));
});
test('only administrators can moderate a map pin',async()=>{
 const m=mock(),r=await createApi(cfg,m.fetch)(request('moderate-spot','POST',{spot_id:SPOT,verdict:'approved'}));assert.equal(r.status,403);
 const a=mock({admin:true}),s=await createApi(cfg,a.fetch)(request('moderate-spot','POST',{spot_id:SPOT,verdict:'approved',p_actor:OTHER}));assert.equal(s.status,200);
 const call=a.calls.find(x=>x.url.pathname.endsWith('eco_moderate_litter_spot'));assert.equal(JSON.parse(call.body).p_actor,USER);
});
test('duplicate map photo is rejected before upload and invalid coordinates are rejected',async()=>{
 const m=mock({duplicate:true}),api=createApi(cfg,m.fetch);const r=await api(request('spot','POST',form()));assert.equal(r.status,409);assert.equal((await r.json()).error,'duplicate_photo');
 assert.ok(!m.calls.some(x=>x.url.pathname.includes('/upload/')));
 const f=form();f.set('latitude','nan');const s=await api(request('spot','POST',f));assert.equal(s.status,400);
});
test('new map photo uses the verified account and a pending transactional insert',async()=>{
 const m=mock(),r=await createApi(cfg,m.fetch)(request('spot','POST',form()));assert.equal(r.status,201);
 const call=m.calls.find(x=>x.url.pathname.endsWith('eco_create_litter_spot_geo'));const body=JSON.parse(call.body);
 assert.equal(body.p_actor,USER);assert.equal(body.p_city,'Adana');assert.equal(body.p_count,2);assert.match(body.p_hash,/^[a-f0-9]{64}$/);assert.deepEqual(body.p_geo,LOCATION);
});

test('map submissions require a fresh nearby photo location',async()=>{
 const m=mock(),api=createApi(cfg,m.fetch),missing=form();missing.delete('location');
 let r=await api(request('spot','POST',missing));assert.equal(r.status,400);assert.equal((await r.json()).error,'location_required');
 const far=form();far.set('location',JSON.stringify({...LOCATION,photos:[{...LOCATION.photos[0],latitude:37.02}]}));
 r=await api(request('spot','POST',far));assert.equal(r.status,400);assert.equal((await r.json()).error,'location_mismatch');
 assert.ok(!m.calls.some(x=>x.url.pathname.includes('/upload/')));
});

test('a simultaneous duplicate rejection removes only the new private upload',async()=>{
 const deleted=[];const http=async(target,opts={})=>{
  const u=new URL(target);
  if(u.pathname==='/auth/v1/user')return json({id:USER,email_confirmed_at:'2026-01-01'});
  if(u.pathname==='/rest/v1/eco_profiles')return json([{user_id:USER,is_admin:false,is_blocked:false}]);
  if(['/rest/v1/eco_litter_spots','/rest/v1/eco_report_photos','/rest/v1/eco_photo_fingerprints'].includes(u.pathname))return json([]);
  if(u.hostname==='oauth2.googleapis.com')return json({access_token:'temporary'});
  if(u.pathname==='/upload/drive/v3/files')return json({id:'testFileId00001',mimeType:'image/jpeg'});
  if(u.pathname==='/rest/v1/rpc/eco_create_litter_spot_geo')return json({message:'duplicate_photo'},400);
  if(u.pathname.startsWith('/drive/v3/files/')&&opts.method==='DELETE'){deleted.push(u.pathname);return json(null,204);}
  throw Error('unexpected '+u.pathname);
 };
 const r=await createApi(cfg,http)(request('spot','POST',form()));assert.equal(r.status,409);assert.equal((await r.json()).error,'duplicate_photo');
 assert.deepEqual(deleted,['/drive/v3/files/testFileId00001']);
});
