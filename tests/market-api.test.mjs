import test from 'node:test';
import assert from 'node:assert/strict';
import {createApi} from '../supabase/functions/eco-api/api.mjs';
const U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const user=U(1),other=U(2),offer=U(3),partner=U(4),team=U(5),requestId=U(6),notification=U(7),code=U(8);
const config={SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-key',GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',GOOGLE_REFRESH_TOKEN:'refresh',GOOGLE_FOLDER_ID:'1234567890abc'};
const response=(v,status=200)=>new Response(v===null?null:JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});
const req=(path,data)=>new Request(`https://example.supabase.co/functions/v1/eco-api/${path}`,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer token',...(data===undefined?{}:{'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data)});
function environment({profile=true,offerRow=null}={}){
 const calls=[];let hasProfile=profile;
 return {calls,fetch:async(target,opts={})=>{const u=new URL(target);const body=typeof opts.body==='string'?JSON.parse(opts.body):null;calls.push({url:u,method:opts.method||'GET',body});
  if(u.pathname==='/auth/v1/user')return response({id:user,email:'user@example.invalid',email_confirmed_at:new Date().toISOString(),created_at:new Date().toISOString()});
  if(u.pathname==='/rest/v1/eco_profiles')return response(hasProfile?[{user_id:user,is_blocked:false,is_admin:false}]:[]);
  if(u.pathname==='/rest/v1/rpc/eco_register_invited_profile'){hasProfile=true;return response(true);}
  if(u.pathname==='/rest/v1/eco_partners')return response([{id:partner,status:'approved'}]);
  if(u.pathname==='/rest/v1/eco_offers'&&opts.method==='POST')return response([{id:offer,image_drive_file_id:'privateFile12345',title:'Bottle'}],201);
  if(u.pathname==='/rest/v1/eco_offers')return response(offerRow?[offerRow]:[]);
  if(u.pathname==='/rest/v1/eco_notifications')return response(null,204);
  if(u.pathname==='/rest/v1/rpc/eco_issue_group_voucher')return response([{voucher_id:U(9),code:'a'.repeat(32)}]);
  if(u.hostname==='oauth2.googleapis.com')return response({access_token:'temporary'});
  if(u.pathname==='/upload/drive/v3/files')return response({id:'privateFile12345',mimeType:'image/jpeg'});
  throw Error('unexpected '+u.pathname);
 }};
}
test('new referral profile binds only the verified user identity',async()=>{
 const mock=environment({profile:false}),api=createApi(config,mock.fetch);
 const result=await api(req('profile',{display_name:'Test',city:'Adana',referral_code:code,user_id:other,is_admin:true}));
 assert.equal(result.status,200);
 assert.deepEqual(mock.calls.find(c=>c.url.pathname.endsWith('eco_register_invited_profile')).body,{p_actor:user,p_name:'Test',p_city:'Adana',p_admin:false,p_invite:code});
});
test('notification acknowledgement is restricted to the verified user',async()=>{
 const mock=environment(),api=createApi(config,mock.fetch);
 assert.equal((await api(req('notification-read',{id:notification,user_id:other}))).status,200);
 const call=mock.calls.find(c=>c.url.pathname==='/rest/v1/eco_notifications');
 assert.equal(call.method,'PATCH');assert.equal(call.url.searchParams.get('user_id'),`eq.${user}`);
});
test('group purchases always pass the verified actor to the transactional RPC',async()=>{
 const mock=environment(),api=createApi(config,mock.fetch);
 const result=await api(req('issue-group-voucher',{group_id:team,offer_id:offer,request_id:requestId,p_actor:other}));
 assert.equal(result.status,200);
 assert.deepEqual(mock.calls.find(c=>c.url.pathname.endsWith('eco_issue_group_voucher')).body,{p_actor:user,p_group:team,p_offer:offer,p_request:requestId});
});
test('group information is scoped to membership and hides the invitation code from non-owners',async()=>{
 const calls=[];const http=async(target,opts={})=>{const u=new URL(target);calls.push(u.pathname);
  if(u.pathname==='/auth/v1/user')return response({id:user,email_confirmed_at:'2026-01-01'});
  if(u.pathname==='/rest/v1/eco_profiles')return response([{user_id:user,is_blocked:false,is_admin:false}]);
  if(u.pathname==='/rest/v1/eco_group_members')return response(u.searchParams.get('user_id')?[{group_id:team}]:[{user_id:user,profile:{display_name:'Test',city:'Adana'}}]);
  if(u.pathname==='/rest/v1/eco_groups')return response([{id:team,name:'Factory',owner_id:other,invite_code:code}]);
  if(u.pathname==='/rest/v1/eco_group_ledger')return response([{id:U(10),event_type:'cleanup',halfpoints:5,profile:{display_name:'Test'}}]);
  if(u.pathname==='/rest/v1/rpc/eco_group_balance')return response(5);
  throw Error('unexpected '+u.pathname);
 };
 const result=await createApi(config,http)(req('group'));assert.equal(result.status,200);
 const group=(await result.json()).group;assert.equal(group.invite_code,null);assert.equal(group.activity[0].halfpoints,5);assert.equal(group.balance_halfpoints,5);
});
test('unapproved offer images are not visible to other participants',async()=>{
 const mock=environment({offerRow:{image_drive_file_id:'privateFile12345',image_media_type:'image/jpeg',active:true,partner:{owner_id:other,status:'pending'}}});
 assert.equal((await createApi(config,mock.fetch)(req('offer-photo/'+offer))).status,404);
 assert.ok(!mock.calls.some(c=>c.url.hostname==='oauth2.googleapis.com'));
});
test('a partner can create an illustrated product without exposing the Drive file id',async()=>{
 const mock=environment(),api=createApi(config,mock.fetch),f=new FormData();
 for(const [key,value] of Object.entries({title:'Bottle',description:'Reusable bottle',value_kurus:'10000',price_halfpoints:'10',available:'2',terms:'Collect at shop'}))f.set(key,value);
 f.set('photo',new Blob([new Uint8Array([255,216,255,0,1])],{type:'image/jpeg'}),'bottle.jpg');
 const r=await api(new Request('https://example.supabase.co/functions/v1/eco-api/offer',{method:'POST',headers:{Authorization:'Bearer token'},body:f}));
 assert.equal(r.status,201);const result=await r.json();assert.equal(result.offer.has_image,true);assert.equal(result.offer.image_drive_file_id,undefined);
 const insert=mock.calls.find(c=>c.url.pathname==='/rest/v1/eco_offers'&&c.method==='POST').body;
 assert.equal(insert.partner_id,partner);assert.equal(insert.description,'Reusable bottle');assert.equal(insert.image_drive_file_id,'privateFile12345');
});
