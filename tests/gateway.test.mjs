import test from 'node:test';
import assert from 'node:assert/strict';
import {createGateway} from '../live/gateway.mjs';

const config={SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'};
const post=(path,data={},extra={})=>new Request(`https://app.example${path}`,{method:'POST',headers:{Origin:'https://app.example','Content-Type':'application/json',...extra},body:JSON.stringify(data)});
const result=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
const session={access_token:'ey.example.token',refresh_token:'refresh-secret',expires_in:3600,user:{id:'user-id',email:'test@example.com',email_confirmed_at:'2026-01-01'}};

test('login keeps verified session tokens in Secure HttpOnly cookies, not JSON',async()=>{
 const calls=[],gateway=createGateway(config,async(url,opts)=>{calls.push({url,opts});return result(session);});
 const r=await gateway(post('/api/auth/login',{email:'test@example.com',password:'test-password'}));
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{authenticated:true});
 const set=r.headers.get('set-cookie');assert.match(set,/__Host-ti_access=/);assert.match(set,/__Host-ti_refresh=/);assert.match(set,/HttpOnly/);assert.match(set,/Secure/);
 assert.equal(calls[0].opts.headers.apikey,'sb_publishable_test');
});

test('unverified users do not receive a session and cross-origin writes fail',async()=>{
 let calls=0;const gateway=createGateway(config,async()=>{calls++;return result({...session,user:{...session.user,email_confirmed_at:null}});});
 const denied=await gateway(post('/api/auth/login',{email:'test@example.com',password:'password'},{Origin:'https://other.example'}));assert.equal(denied.status,403);assert.equal(calls,0);
 const unverified=await gateway(post('/api/auth/login',{email:'test@example.com',password:'password'}));assert.equal(unverified.status,403);assert.equal(unverified.headers.get('set-cookie'),null);
});

test('signup uses a PKCE verifier and does not put it in the response body',async()=>{
 let sent;const gateway=createGateway(config,async(url,opts)=>{sent={url,body:JSON.parse(opts.body)};return result({id:'pending'});});
 const r=await gateway(post('/api/auth/signup',{email:'test@example.com',password:'very-long-password'}));assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{confirmation_required:true});
 const set=r.headers.get('set-cookie');assert.match(set,/__Host-ti_pkce=/);assert.match(set,/HttpOnly/);
 assert.equal(sent.body.code_challenge_method,'s256');assert.match(sent.body.code_challenge,/^[A-Za-z0-9_-]{43}$/);
 assert.match(sent.url,/redirect_to=https%3A%2F%2Fapp.example%2Fauth%2Fcallback/);
});

test('signup reports unavailable email delivery and rate limits without exposing provider details',async()=>{
 for(const [code,status,expectedStatus,expectedCode] of [
  ['email_address_not_authorized',403,503,'signup_email_unavailable'],
  ['over_email_send_rate_limit',429,429,'signup_rate_limited']
 ]){
  const gateway=createGateway(config,async()=>result({error_code:code,msg:'provider detail should not escape'},status));
  const r=await gateway(post('/api/auth/signup',{email:'test@example.com',password:'very-long-password'}));
  assert.equal(r.status,expectedStatus);assert.deepEqual(await r.json(),{error:expectedCode});
 }
});

test('API proxy forwards only the session cookie as bearer, not a forged identity header',async()=>{
 let captured;const gateway=createGateway(config,async(url,opts)=>{captured={url:String(url),opts};return result({ok:true});});
 const req=new Request('https://app.example/api/app/vote',{method:'POST',headers:{Origin:'https://app.example',Cookie:'__Host-ti_access=ey.example.token',Authorization:'Bearer attacker','X-User-Id':'forged','Content-Type':'application/json'},body:'{}'});
 const r=await gateway(req);assert.equal(r.status,200);assert.equal(captured.opts.headers.get('Authorization'),'Bearer ey.example.token');assert.equal(captured.opts.headers.get('X-User-Id'),null);
});
