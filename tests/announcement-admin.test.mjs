import test from 'node:test';
import assert from 'node:assert/strict';
import {createApi} from '../supabase/functions/eco-api/api.mjs';

const USER='00000000-0000-4000-8000-000000000002';
const ADMIN='00000000-0000-4000-8000-000000000001';
const config={SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-key'};
const response=(value,status=200)=>new Response(value===null?null:JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
function request(path,data,token='user-token'){
 const headers={Authorization:`Bearer ${token}`};
 if(data instanceof FormData)return new Request(`https://example.supabase.co/functions/v1/eco-api/${path}`,{method:'POST',headers,body:data});
 return new Request(`https://example.supabase.co/functions/v1/eco-api/${path}`,{method:data===undefined?'GET':'POST',headers:{...headers,...(data===undefined?{}:{'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data)});
}
function mock({user=USER,isAdmin=false}={}){
 const calls=[];
 const fetch=async(target,opts={})=>{
  const url=new URL(target);calls.push({url:url.toString(),path:url.pathname,method:opts.method||'GET'});
  if(url.pathname==='/auth/v1/user')return response({id:user,email_confirmed_at:'2026-01-01'});
  if(url.pathname==='/rest/v1/eco_profiles')return response([{user_id:user,is_admin:isAdmin,is_blocked:false}]);
  throw new Error('unexpected request '+url.pathname);
 };
 return {calls,fetch};
}
function announcementForm(link='https://example.invalid/promo'){
 const form=new FormData();
 form.set('title','Community announcement');
 form.set('description','A short announcement');
 form.set('link_url',link);
 form.set('active','true');
 form.set('sort_order','0');
 form.set('media',new Blob([new Uint8Array([255,216,255,0])],{type:'image/jpeg'}),'banner.jpg');
 return form;
}

test('non-admin users cannot create, update, or delete announcements',async()=>{
 const denied=mock(),api=createApi(config,denied.fetch);
 const create=await api(request('admin/announcement',announcementForm()));
 const update=await api(request('admin/announcement-update',{id:'00000000-0000-4000-8000-000000000010',active:false}));
 const remove=await api(request('admin/announcement-delete',{id:'00000000-0000-4000-8000-000000000010'}));
 assert.deepEqual([create.status,update.status,remove.status],[403,403,403]);
 assert.equal(denied.calls.filter(x=>x.path==='/rest/v1/eco_announcements').length,0);
 assert.equal(denied.calls.some(x=>x.url.includes('googleapis.com')),false);
});

test('announcement upload rejects non-HTTPS and credential-bearing destinations before Drive upload',async()=>{
 for(const link of ['javascript:alert(1)','http://example.invalid/promo','https://user:pass@example.invalid/promo']){
  const admin=mock({user:ADMIN,isAdmin:true}),api=createApi(config,admin.fetch);
  const result=await api(request('admin/announcement',announcementForm(link)));
  assert.equal(result.status,400,link);
  assert.equal(admin.calls.some(x=>x.url.includes('googleapis.com')),false,link);
  assert.equal(admin.calls.some(x=>x.path==='/rest/v1/eco_announcements'),false,link);
 }
});
