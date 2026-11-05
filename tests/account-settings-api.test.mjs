import test from 'node:test';
import assert from 'node:assert/strict';
import {createGateway} from '../live/gateway.mjs';
import {createApi} from '../supabase/functions/eco-api/api.mjs';
const app='https://app.example',config={SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'};
const cookies={Cookie:'__Host-ti_access=ey.example.token'};
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});
const change=(body,origin=app,withCookie=true)=>new Request(app+'/api/auth/change-password',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(withCookie?cookies:{})},body:JSON.stringify(body)});

test('password updates are authenticated, same-origin, length-checked and never reveal provider details',async()=>{
 const calls=[];
 const gateway=createGateway(config,async(url,opts)=>{calls.push({url:String(url),method:opts.method,headers:opts.headers,body:JSON.parse(opts.body)});return json({id:'user'});});
 const body={current_password:'correct-old',new_password:'strong-new-password-2026'};
 assert.equal((await gateway(change(body,'https://other.example'))).status,403);
 assert.equal((await gateway(change(body,app,false))).status,401);
 assert.equal((await gateway(change({...body,new_password:'short'}))).status,400);
 assert.equal(calls.length,0);
 const success=await gateway(change(body));
 assert.equal(success.status,200);assert.deepEqual(await success.json(),{ok:true});
 assert.equal(calls.length,1);
 assert.equal(calls[0].url,'https://example.supabase.co/auth/v1/user');
 assert.equal(calls[0].method,'PUT');
 assert.equal(calls[0].headers.Authorization,'Bearer ey.example.token');
 assert.deepEqual(calls[0].body,{current_password:'correct-old',password:'strong-new-password-2026'});
 const failure=createGateway(config,async()=>json({message:'very sensitive provider error'},422));
 const denied=await failure(change(body));assert.equal(denied.status,400);
 assert.deepEqual(await denied.json(),{error:'invalid_current_password'});
});
test('profile response exposes email and avatar availability, never private file identifier',async()=>{
 const UID='00000000-0000-4000-8000-000000000001';
 const api=createApi({SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'service-key'},async(url,opts={})=>{
  const p=new URL(url).pathname;
  if(p==='/auth/v1/user')return json({id:UID,email:'user@example.com',email_confirmed_at:'2026-10-03',created_at:'2026-10-01'});
  if(p==='/rest/v1/eco_profiles')return json([{user_id:UID,display_name:'User',city:'İstanbul',is_admin:false,is_blocked:false,bio:'I recycle',avatar_drive_file_id:'privatefile_123456',avatar_media_type:'image/jpeg',avatar_updated_at:'2026-11-05T00:00:00Z'}]);
  if(p==='/rest/v1/rpc/eco_user_balance')return json(12);
  throw Error('Unexpected '+p);
 });
 const r=await api(new Request('https://example.supabase.co/functions/v1/eco-api/me',{headers:{Authorization:'Bearer jwt'}}));
 assert.equal(r.status,200);
 const d=await r.json();
 assert.equal(d.email,'user@example.com');assert.equal(d.profile.has_avatar,true);assert.equal(d.profile.city,'İstanbul');
 assert.equal(d.profile.bio,'I recycle');assert.equal(d.profile.created_at,'2026-10-01');
 assert.equal(d.balance_halfpoints,12);
 assert.equal(JSON.stringify(d).includes('privatefile_123456'),false);
});
