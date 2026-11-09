import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createApi} from '../supabase/functions/eco-api/api.mjs';

const USER='00000000-0000-4000-8000-000000000002';
const ADMIN='00000000-0000-4000-8000-000000000001';
const REPORT='00000000-0000-4000-8000-000000000010';
const TEAM='00000000-0000-4000-8000-000000000099';
const PARTNER='00000000-0000-4000-8000-000000000020';
const VOUCHER='00000000-0000-4000-8000-000000000030';
const REQ_ID='00000000-0000-4000-8000-000000000040';
const TIME=Date.now(),FIX={latitude:37.01,longitude:35.32,accuracy:12,timestamp:TIME};
const LOCATION={selected:{latitude:37.01,longitude:35.32},origin:FIX,photos:[0,1,2].map(()=>({...FIX,capturedAt:TIME}))};
const OLD_REPORT={id:REPORT,city:'Adana',claimed_count:2,status:'pending',waste_type:'plastic',latitude:37.01,longitude:35.32,geo_evidence:LOCATION,points_destination:'personal',points_group_id:null};
const OLD_PHOTOS=['before','after','disposal'].map((kind,i)=>({kind,drive_file_id:`testFileId0000${i+1}`,media_type:'image/jpeg',sha256:createHash('sha256').update(new Uint8Array([255,216,255,i,0,0])).digest('hex')}));
const config={SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-key'};
const response=(value,status=200)=>new Response(value === null ? null : JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
const request=(path,data,token='user-token')=>new Request(`https://example.supabase.co/functions/v1/eco-api/${path}`,{
 method:data === undefined ? 'GET' : 'POST',headers:{Authorization:`Bearer ${token}`,...(data === undefined ? {} : {'Content-Type':'application/json'})},
 body:data === undefined ? undefined : JSON.stringify(data)
});
function fake({user=USER,email='person@example.invalid',confirmed=true,profile=null,partner=null}={}) {
 const calls=[];
 return {calls,fetch:async(target,opts={})=>{
   const u=new URL(target);calls.push({path:u.pathname,method:opts.method||'GET',body:opts.body ? JSON.parse(opts.body):null});
   if(u.pathname==='/auth/v1/user') return opts.headers.Authorization === 'Bearer user-token' ? response({id:user,email,email_confirmed_at:confirmed?'2026-01-01':null}) : response({error:'invalid'},401);
   if(u.pathname==='/rest/v1/eco_profiles') {
     if(opts.method==='POST'){ profile={...JSON.parse(opts.body),is_admin:false,is_blocked:false};return response(null,204); }
     if(opts.method==='PATCH')return response(null,204);
     return response(profile ? [profile] : []);
   }
   if(u.pathname==='/rest/v1/eco_partners' && (!opts.method || opts.method==='GET'))return response(partner ? [partner] : []);
   if(u.pathname.startsWith('/rest/v1/rpc/'))return response(null,204);
   if(u.pathname==='/rest/v1/eco_offers' && opts.method==='POST')return response([{id:'offer'}],201);
   return response([],200);
 }};
}

test('profile creation takes the user id from verified auth, never the supplied body',async()=>{
 const mock=fake(),api=createApi(config,mock.fetch);
 const r=await api(request('profile',{display_name:'Test',city:'Adana',user_id:ADMIN,is_admin:true}));
 assert.equal(r.status,200);
 const inserted=mock.calls.find(x=>x.path==='/rest/v1/eco_profiles'&&x.method==='POST').body;
 assert.deepEqual(inserted,{user_id:USER,display_name:'Test',city:'Adana'});
});

test('only the configured verified project owner can bootstrap a moderator profile',async()=>{
 const cfg={...config,INITIAL_ADMIN_EMAIL:'owner@example.invalid'};
 const owner=fake({email:'OWNER@example.invalid'}),a=createApi(cfg,owner.fetch);
 assert.equal((await a(request('profile',{display_name:'Owner',city:'Adana',is_admin:false}))).status,200);
 assert.equal(owner.calls.find(x=>x.path==='/rest/v1/eco_profiles'&&x.method==='POST').body.is_admin,true);
 const other=fake({email:'other@example.invalid'}),b=createApi(cfg,other.fetch);
 assert.equal((await b(request('profile',{display_name:'Other',city:'Adana',email:'owner@example.invalid',is_admin:true}))).status,200);
 assert.equal(other.calls.find(x=>x.path==='/rest/v1/eco_profiles'&&x.method==='POST').body.is_admin,undefined);
 const unverified=fake({email:'owner@example.invalid',confirmed:false}),c=createApi(cfg,unverified.fetch);
 assert.equal((await c(request('profile',{display_name:'Owner',city:'Adana'}))).status,401);
 assert.ok(!unverified.calls.some(x=>x.path==='/rest/v1/eco_profiles'&&x.method==='POST'));
});

test('an ordinary user cannot moderate even if claiming administrator in JSON',async()=>{
 const mock=fake({profile:{user_id:USER,is_admin:false,is_blocked:false}}),api=createApi(config,mock.fetch);
 const r=await api(request('moderate-report',{report_id:REPORT,verdict:'approved',count:1,is_admin:true,p_actor:ADMIN}));
 assert.equal(r.status,403);assert.ok(!mock.calls.some(x=>x.path.includes('/rpc/')));
});

test('moderation passes the verified administrator identity to the transactional RPC',async()=>{
 const mock=fake({user:ADMIN,profile:{user_id:ADMIN,is_admin:true,is_blocked:false}}),api=createApi(config,mock.fetch);
 const r=await api(request('moderate-report',{report_id:REPORT,verdict:'approved',count:2,p_actor:USER}));
 assert.equal(r.status,200);
 assert.deepEqual(mock.calls.find(x=>x.path.endsWith('/eco_moderate_report')).body,{p_actor:ADMIN,p_report:REPORT,p_verdict:'approved',p_count:2});
});

test('blocked profiles and unapproved partners cannot use privileged actions',async()=>{
 const blocked=fake({profile:{user_id:USER,is_admin:false,is_blocked:true}}),a=createApi(config,blocked.fetch);
 assert.equal((await a(request('vote',{report_id:REPORT,choice:'yes'}))).status,403);
 const pending=fake({profile:{user_id:USER,is_admin:false,is_blocked:false},partner:{id:PARTNER,status:'pending'}}),b=createApi(config,pending.fetch);
 assert.equal((await b(request('offer',{title:'voucher',value_kurus:10000,price_halfpoints:2000,available:1,terms:''}))).status,403);
 assert.ok(!pending.calls.some(x=>x.path==='/rest/v1/eco_offers'));
});

test('unverified or malformed sessions and oversized JSON are rejected',async()=>{
 const mock=fake({profile:{user_id:USER,is_admin:false,is_blocked:false}}),api=createApi(config,mock.fetch);
 assert.equal((await api(request('me',undefined,'invalid'))).status,401);
 assert.equal((await api(request('partner',{name:'x'.repeat(17000),city:'Adana'}))).status,413);
});

test('balance is obtained server-side for the verified user',async()=>{
 const calls=[];
 const http=async(target,opts={})=>{
   const u=new URL(target);const body=typeof opts.body==='string'?JSON.parse(opts.body):null;calls.push({path:u.pathname,body});
   if(u.pathname==='/auth/v1/user')return response({id:USER,email_confirmed_at:'2026-01-01'});
   if(u.pathname==='/rest/v1/eco_profiles')return response([{user_id:USER,is_admin:false,is_blocked:false}]);
   if(u.pathname==='/rest/v1/rpc/eco_user_balance')return response(5);
   throw new Error(`unexpected ${u.pathname}`);
 };
 const r=await createApi(config,http)(request('me'));assert.equal(r.status,200);assert.equal((await r.json()).balance_halfpoints,5);
 assert.deepEqual(calls.find(x=>x.path.endsWith('eco_user_balance')).body,{p_actor:USER});
});

function formRequest(nonce='00000000-0000-4000-8000-000000000050',ai=null,duplicate=false,location=LOCATION,destination='personal',groupId=null) {
 const form=new FormData();form.set('nonce',nonce);form.set('city','Adana');form.set('count','2');form.set('consent','true');form.set('waste_type','plastic');form.set('points_destination',destination);if(groupId)form.set('group_id',groupId);if(location!==null)form.set('location',JSON.stringify(location));
 if(ai){form.set('ai_status','complete');form.set('ai_suggestions',JSON.stringify(ai));}
 ['before','after','disposal'].forEach((kind,i)=>form.set(kind,new Blob([new Uint8Array([255,216,255,duplicate?0:i,0,0])],{type:'image/jpeg'}),`${kind}.jpg`));
 return new Request('https://example.supabase.co/functions/v1/eco-api/report',{method:'POST',headers:{Authorization:'Bearer user-token'},body:form});
}
const driveConfig={...config,EXPERIMENTAL_REPORTS:'true',GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',GOOGLE_REFRESH_TOKEN:'refresh',GOOGLE_FOLDER_ID:'1234567890abc'};

test('cleanup rejects missing, inaccurate or distant photo locations before upload',async()=>{
 const calls=[];const http=async target=>{const u=new URL(target);calls.push(u.pathname);if(u.pathname==='/auth/v1/user')return response({id:USER,email_confirmed_at:'2026-01-01'});if(u.pathname==='/rest/v1/eco_profiles')return response([{user_id:USER,is_admin:false,is_blocked:false}]);throw Error('unexpected '+u.pathname);};
 const api=createApi(driveConfig,http);
 for(const [location,code] of [[null,'location_required'],[{...LOCATION,photos:LOCATION.photos.map((p,i)=>i===1?{...p,latitude:p.latitude+0.01}:p)},'location_mismatch'],[{...LOCATION,origin:{...FIX,accuracy:500}},'location_mismatch']]){
  const r=await api(formRequest(undefined,null,false,location));assert.equal(r.status,400);assert.equal((await r.json()).error,code);
 }
 assert.ok(!calls.some(p=>p.includes('/upload/')));
});

test('the same exact file cannot be used twice in one report',async()=>{
 const calls=[];const http=async(target,opts={})=>{
  const u=new URL(target);calls.push(u.pathname);
  if(u.pathname==='/auth/v1/user')return response({id:USER,email_confirmed_at:'2026-01-01'});
  if(u.pathname==='/rest/v1/eco_profiles')return response([{user_id:USER,is_admin:false,is_blocked:false}]);
  if(u.pathname==='/rest/v1/eco_reports')return response([]);
  throw new Error('unexpected request');
 };
 const r=await createApi(driveConfig,http)(formRequest(undefined,null,true));
 assert.equal(r.status,409);assert.equal((await r.json()).error,'duplicate_photo');
 assert.ok(!calls.some(x=>x.includes('/upload/')));
});

test('group cleanup submission verifies membership and sends the selected group to the atomic RPC',async()=>{
 const calls=[];let uploads=0;
 const http=async(target,opts={})=>{
  const u=new URL(target);const body=typeof opts.body==='string'?JSON.parse(opts.body):null;calls.push({path:u.pathname,query:u.search,body});
  if(u.pathname==='/auth/v1/user')return response({id:USER,email_confirmed_at:'2026-01-01'});
  if(u.pathname==='/rest/v1/eco_profiles')return response([{user_id:USER,is_blocked:false,is_admin:false}]);
  if(u.pathname==='/rest/v1/eco_group_members')return response([{group_id:TEAM}]);
  if(u.pathname==='/rest/v1/eco_reports'||u.pathname==='/rest/v1/eco_report_photos'||u.pathname==='/rest/v1/eco_photo_fingerprints')return response([]);
  if(u.hostname==='oauth2.googleapis.com')return response({access_token:'temporary'});
  if(u.pathname==='/upload/drive/v3/files'){uploads++;return response({id:`groupFileId0000${uploads}`,mimeType:'image/jpeg'});}
  if(u.pathname==='/rest/v1/rpc/eco_create_report_geo_v2')return response([{report_id:REPORT,created:true}]);
  throw new Error('unexpected '+u.pathname);
 };
 const r=await createApi(driveConfig,http)(formRequest(undefined,null,false,LOCATION,'group',TEAM));
 assert.equal(r.status,201);assert.equal(uploads,3);
 const membership=calls.find(x=>x.path==='/rest/v1/eco_group_members');assert.ok(membership.query.includes('group_id=eq.'+TEAM));
 const rpc=calls.find(x=>x.path==='/rest/v1/rpc/eco_create_report_geo_v2');
 assert.equal(rpc.body.p_points_destination,'group');assert.equal(rpc.body.p_group_id,TEAM);
});

test('group points cannot be selected by a user who is not a member',async()=>{
 const calls=[];const http=async(target,opts={})=>{
  const u=new URL(target);calls.push(u.pathname);
  if(u.pathname==='/auth/v1/user')return response({id:USER,email_confirmed_at:'2026-01-01'});
  if(u.pathname==='/rest/v1/eco_profiles')return response([{user_id:USER,is_blocked:false,is_admin:false}]);
  if(u.pathname==='/rest/v1/eco_group_members')return response([]);
  throw new Error('unexpected '+u.pathname);
 };
 const r=await createApi(driveConfig,http)(formRequest(undefined,null,false,LOCATION,'group',TEAM));
 assert.equal(r.status,403);assert.ok(!calls.some(x=>x==='/upload/drive/v3/files'));
});

test('a previously indexed photo is rejected before any Drive upload',async()=>{
 const calls=[];const http=async(target,opts={})=>{
  const u=new URL(target);calls.push(u.pathname);
  if(u.pathname==='/auth/v1/user')return response({id:USER,email_confirmed_at:'2026-01-01'});
  if(u.pathname==='/rest/v1/eco_profiles')return response([{user_id:USER,is_admin:false,is_blocked:false}]);
  if(u.pathname==='/rest/v1/eco_reports'||u.pathname==='/rest/v1/eco_report_photos')return response([]);
  if(u.pathname==='/rest/v1/eco_photo_fingerprints')return response([{sha256:'a'.repeat(64)}]);
  throw new Error('unexpected request');
 };
 const r=await createApi(driveConfig,http)(formRequest());
 assert.equal(r.status,409);assert.equal((await r.json()).error,'duplicate_photo');
 assert.ok(!calls.some(x=>x.includes('/upload/')));
});

test('a racing duplicate rejection deletes the uncommitted uploads',async()=>{
 let uploads=0;const deleted=[];const http=async(target,opts={})=>{
  const u=new URL(target);
  if(u.pathname==='/auth/v1/user')return response({id:USER,email_confirmed_at:'2026-01-01'});
  if(u.pathname==='/rest/v1/eco_profiles')return response([{user_id:USER,is_admin:false,is_blocked:false}]);
  if(['/rest/v1/eco_reports','/rest/v1/eco_report_photos','/rest/v1/eco_photo_fingerprints'].includes(u.pathname))return response([]);
  if(u.hostname==='oauth2.googleapis.com')return response({access_token:'temporary'});
  if(u.pathname==='/upload/drive/v3/files'){uploads++;return response({id:`testFileId0000${uploads}`,mimeType:'image/jpeg'});}
  if(u.pathname==='/rest/v1/rpc/eco_create_report_geo_v2')return response({message:'duplicate_photo'},400);
  if(u.pathname.startsWith('/drive/v3/files/')&&opts.method==='DELETE'){deleted.push(u.pathname);return response(null,204);}
  throw new Error('unexpected request');
 };
 const r=await createApi(driveConfig,http)(formRequest());
 assert.equal(r.status,409);assert.equal((await r.json()).error,'duplicate_photo');assert.equal(deleted.length,3);
});

test('older private photos are hashed on the server before new uploads',async()=>{
 const calls=[];let uploads=0;const legacy='00000000-0000-4000-8000-000000000060';
 const http=async(target,opts={})=>{
  const u=new URL(target);let body=null;if(typeof opts.body==='string')body=JSON.parse(opts.body);
  calls.push({path:u.pathname,method:opts.method||'GET',body});
  if(u.pathname==='/auth/v1/user')return response({id:USER,email_confirmed_at:'2026-01-01'});
  if(u.pathname==='/rest/v1/eco_profiles')return response([{user_id:USER,is_admin:false,is_blocked:false}]);
  if(u.pathname==='/rest/v1/eco_reports')return response([]);
  if(u.pathname==='/rest/v1/eco_report_photos')return response([{id:legacy,drive_file_id:'legacyFileId00001'}]);
  if(u.pathname==='/rest/v1/eco_photo_fingerprints')return response([]);
  if(u.hostname==='oauth2.googleapis.com')return response({access_token:'temporary'});
  if(u.pathname==='/drive/v3/files/legacyFileId00001')return new Response(new Uint8Array([255,216,255,9,0,0]));
  if(u.pathname==='/rest/v1/rpc/eco_backfill_photo_fingerprint')return response(null,204);
  if(u.pathname==='/upload/drive/v3/files'){uploads++;return response({id:`testFileId0000${uploads}`,mimeType:'image/jpeg'});}
  if(u.pathname==='/rest/v1/rpc/eco_create_report_geo_v2')return response([{report_id:REPORT,created:true}]);
  throw new Error('unexpected request');
 };
 const r=await createApi(driveConfig,http)(formRequest());assert.equal(r.status,201);
 const backfill=calls.find(x=>x.path.endsWith('eco_backfill_photo_fingerprint'));
 assert.equal(backfill.body.p_photo,legacy);assert.match(backfill.body.p_hash,/^[a-f0-9]{64}$/);
 assert.ok(calls.indexOf(backfill)<calls.findIndex(x=>x.path==='/upload/drive/v3/files'));
});

test('three private photos and the authenticated user are stored for a report',async()=>{
 const calls=[];let uploads=0;
 const http=async(target,opts={})=>{
   const u=new URL(target);let body=null;
   if(typeof opts.body==='string')body=JSON.parse(opts.body);
   calls.push({path:u.pathname,method:opts.method||'GET',body});
   if(u.pathname==='/auth/v1/user')return response({id:USER,email_confirmed_at:'2026-01-01'});
   if(u.pathname==='/rest/v1/eco_profiles')return response([{user_id:USER,is_admin:false,is_blocked:false}]);
   if(u.pathname==='/rest/v1/eco_reports' && (!opts.method || opts.method==='GET'))return response([]);
   if(u.pathname==='/rest/v1/eco_report_photos'||u.pathname==='/rest/v1/eco_photo_fingerprints')return response([]);
   if(u.hostname==='oauth2.googleapis.com')return response({access_token:'temporary'});
   if(u.pathname==='/upload/drive/v3/files'){uploads++;return response({id:`testFileId0000${uploads}`,mimeType:'image/jpeg'});}
   if(u.pathname==='/rest/v1/rpc/eco_create_report_geo_v2' && opts.method==='POST')return response([{report_id:REPORT,created:true}]);
   if(u.pathname==='/rest/v1/eco_reports' && opts.method==='PATCH')return response(null,204);
   throw new Error(`unexpected ${u.pathname}`);
 };
 const r=await createApi(driveConfig,http)(formRequest(undefined,[{name:'bottle',score:0.89},{name:'fake instruction',score:0.99}]));assert.equal(r.status,201,JSON.stringify(calls));assert.equal((await r.json()).report_id,REPORT);
 const report=calls.find(x=>x.path==='/rest/v1/rpc/eco_create_report_geo_v2');assert.equal(report.body.p_actor,USER);assert.equal(report.body.p_file_ids.length,3);
 assert.equal(report.body.p_type,'plastic');assert.equal(report.body.p_geo.photos.length,3);assert.equal(report.body.p_lat,37.01);
 assert.equal(new Set(report.body.p_hashes).size,3);assert.ok(report.body.p_hashes.every(h=>/^[a-f0-9]{64}$/.test(h)));
 const ai=calls.find(x=>x.path==='/rest/v1/eco_reports'&&x.method==='PATCH');assert.deepEqual(ai.body,{ai_status:'complete',ai_suggestions:[{name:'bottle',score:0.89}]});
});

test('upload failure deletes already-uploaded private files and awards no points',async()=>{
 const calls=[];let uploads=0;
 const http=async(target,opts={})=>{
   const u=new URL(target);calls.push({path:u.pathname,method:opts.method||'GET'});
   if(u.pathname==='/auth/v1/user')return response({id:USER,email_confirmed_at:'2026-01-01'});
   if(u.pathname==='/rest/v1/eco_profiles')return response([{user_id:USER,is_admin:false,is_blocked:false}]);
   if(u.pathname==='/rest/v1/eco_reports')return response([]);
   if(u.pathname==='/rest/v1/eco_report_photos'||u.pathname==='/rest/v1/eco_photo_fingerprints')return response([]);
   if(u.hostname==='oauth2.googleapis.com')return response({access_token:'temporary'});
   if(u.pathname==='/upload/drive/v3/files'){uploads++;return uploads===1 ? response({id:'testFileId00001',mimeType:'image/jpeg'}) : response({error:'failed'},503);}
   if(u.pathname==='/drive/v3/files/testFileId00001'&&opts.method==='DELETE')return response(null,204);
   throw new Error(`unexpected ${u.pathname}`);
 };
 const r=await createApi(driveConfig,http)(formRequest());assert.equal(r.status,503);
 assert.ok(calls.some(x=>x.path==='/drive/v3/files/testFileId00001'&&x.method==='DELETE'));
 assert.ok(!calls.some(x=>x.path==='/rest/v1/rpc/eco_create_report_geo_v2'));
});

test('a completed retry does not upload or issue a second report',async()=>{
 const calls=[];
 const http=async(target,opts={})=>{
   const u=new URL(target);calls.push({path:u.pathname,method:opts.method||'GET'});
   if(u.pathname==='/auth/v1/user')return response({id:USER,email_confirmed_at:'2026-01-01'});
   if(u.pathname==='/rest/v1/eco_profiles')return response([{user_id:USER,is_admin:false,is_blocked:false}]);
   if(u.pathname==='/rest/v1/eco_reports')return response([OLD_REPORT]);
   if(u.pathname==='/rest/v1/eco_report_photos')return response(OLD_PHOTOS);
   throw new Error(`unexpected ${u.pathname}`);
 };
 const r=await createApi(driveConfig,http)(formRequest());assert.equal(r.status,200);assert.equal((await r.json()).already_submitted,true);
 assert.ok(!calls.some(x=>x.path.includes('/upload/')));
});

test('a lost response after commit preserves the referenced photos and returns the existing report',async()=>{
 const calls=[];let uploads=0,committed=false;
 const http=async(target,opts={})=>{
   const u=new URL(target);calls.push({path:u.pathname,method:opts.method||'GET'});
   if(u.pathname==='/auth/v1/user')return response({id:USER,email_confirmed_at:'2026-01-01'});
   if(u.pathname==='/rest/v1/eco_profiles')return response([{user_id:USER,is_admin:false,is_blocked:false}]);
   if(u.pathname==='/rest/v1/eco_reports')return response(committed?[OLD_REPORT]:[]);
   if(u.pathname==='/rest/v1/eco_photo_fingerprints')return response([]);
   if(u.hostname==='oauth2.googleapis.com')return response({access_token:'temporary'});
   if(u.pathname==='/upload/drive/v3/files'){uploads++;return response({id:`testFileId0000${uploads}`,mimeType:'image/jpeg'});}
   if(u.pathname==='/rest/v1/rpc/eco_create_report_geo_v2'){committed=true;throw new Error('connection_lost_after_commit');}
   if(u.pathname==='/rest/v1/eco_report_photos')return response(committed?OLD_PHOTOS:[]);
   throw new Error(`unexpected ${u.pathname}`);
 };
 const r=await createApi(driveConfig,http)(formRequest());assert.equal(r.status,200);assert.equal((await r.json()).already_submitted,true);
 assert.ok(!calls.some(x=>x.method==='DELETE'));
});

test('a closed report photograph is not exposed to another participant',async()=>{
 const calls=[];
 const http=async(target,opts={})=>{
   const u=new URL(target);calls.push(u.pathname);
   if(u.pathname==='/auth/v1/user')return response({id:USER,email_confirmed_at:'2026-01-01'});
   if(u.pathname==='/rest/v1/eco_profiles')return response([{user_id:USER,is_admin:false,is_blocked:false}]);
   if(u.pathname==='/rest/v1/eco_reports')return response([{id:REPORT,user_id:ADMIN,status:'approved'}]);
   throw new Error(`unexpected ${u.pathname}`);
 };
 const req=new Request(`https://example.supabase.co/functions/v1/eco-api/photo/${REPORT}?kind=before`,{headers:{Authorization:'Bearer user-token'}});
 const r=await createApi(driveConfig,http)(req);assert.equal(r.status,404);
 assert.ok(!calls.some(path=>path.startsWith('/drive/')));
});

test('voucher issue and redemption use the verified actor and a server-computed digest',async()=>{
 const calls=[];const code='a'.repeat(32);
 const http=async(target,opts={})=>{
   const u=new URL(target);const body=typeof opts.body==='string'?JSON.parse(opts.body):null;calls.push({path:u.pathname,body});
   if(u.pathname==='/auth/v1/user')return response({id:USER,email_confirmed_at:'2026-01-01'});
   if(u.pathname==='/rest/v1/eco_profiles')return response([{user_id:USER,is_admin:false,is_blocked:false}]);
   if(u.pathname==='/rest/v1/rpc/eco_issue_voucher_managed')return response([{voucher_id:VOUCHER,code}]);
   if(u.pathname==='/rest/v1/rpc/eco_redeem_voucher')return response(VOUCHER);
   throw new Error(`unexpected ${u.pathname}`);
 };
 const api=createApi(config,http);
 const issued=await api(request('issue-voucher',{offer_id:PARTNER,request_id:REQ_ID,p_actor:ADMIN}));assert.equal(issued.status,200);assert.equal((await issued.json()).code,code);
 assert.deepEqual(calls.find(x=>x.path.endsWith('eco_issue_voucher_managed')).body,{p_actor:USER,p_offer:PARTNER,p_request:REQ_ID});
 const redeemed=await api(request('redeem-voucher',{code,p_actor:ADMIN,p_digest:'forged'}));assert.equal(redeemed.status,200);
 const body=calls.find(x=>x.path.endsWith('eco_redeem_voucher')).body;
 assert.equal(body.p_actor,USER);assert.match(body.p_digest,/^[0-9a-f]{64}$/);assert.notEqual(body.p_digest,'forged');
});


test('only administrators can read the home announcement manager',async()=>{
 const ordinary=fake({profile:{user_id:USER,is_admin:false,is_blocked:false}});
 const denied=await createApi(config,ordinary.fetch)(request('admin/announcements'));
 assert.equal(denied.status,403);
 assert.ok(!ordinary.calls.some(x=>x.path==='/rest/v1/eco_announcements'));
 const owner=fake({user:ADMIN,profile:{user_id:ADMIN,is_admin:true,is_blocked:false}});
 const allowed=await createApi(config,owner.fetch)(request('admin/announcements',undefined));
 assert.equal(allowed.status,200);
 assert.deepEqual(await allowed.json(),{announcements:[]});
 assert.ok(owner.calls.some(x=>x.path==='/rest/v1/eco_announcements'));
});
