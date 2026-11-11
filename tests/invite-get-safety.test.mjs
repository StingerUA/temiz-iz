import test from 'node:test';
import assert from 'node:assert/strict';
import {createApi} from '../supabase/functions/eco-api/api.mjs';

const USER='00000000-0000-4000-8000-000000000002';
const INVITE='00000000-0000-4000-8000-000000000088';
const config={SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-key'};
const response=(value,status=200)=>new Response(value===null?null:JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
const request=(method)=>new Request('https://example.supabase.co/functions/v1/eco-api/invite',{method,headers:{Authorization:'Bearer user-token',...(method==='POST'?{'Content-Type':'application/json'}:{})},body:method==='POST'?'{}':undefined});

function setup(){
 const calls=[];
 const fetch=async(target,opts={})=>{
  const url=new URL(target),body=typeof opts.body==='string'?JSON.parse(opts.body):null;
  calls.push({path:url.pathname,method:opts.method||'GET',body});
  if(url.pathname==='/auth/v1/user')return response({id:USER,email_confirmed_at:'2026-01-01'});
  if(url.pathname==='/rest/v1/eco_profiles')return response([{user_id:USER,is_blocked:false,is_admin:false}]);
  if(url.pathname==='/rest/v1/rpc/eco_invite_code')return response(INVITE);
  if(url.pathname==='/rest/v1/eco_referrals')return response([{rewarded_at:null},{rewarded_at:'2026-11-10T12:00:00Z'}]);
  throw new Error('unexpected '+url.pathname);
 };
 return {calls,api:createApi(config,fetch)};
}

test('GET invite is read-only and cannot create an invitation code',async()=>{
 const {calls,api}=setup();
 const result=await api(request('GET'));
 assert.equal(result.status,404);
 assert.equal(calls.some(x=>x.path==='/rest/v1/rpc/eco_invite_code'),false);
 assert.equal(calls.some(x=>x.path==='/rest/v1/eco_referrals'),false);
});

test('POST invite creates or retrieves the code for the verified user',async()=>{
 const {calls,api}=setup();
 const result=await api(request('POST'));
 assert.equal(result.status,200);
 assert.deepEqual(await result.json(),{code:INVITE,invited:2,rewarded:1});
 assert.deepEqual(calls.find(x=>x.path==='/rest/v1/rpc/eco_invite_code').body,{p_actor:USER});
});
