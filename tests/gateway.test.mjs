import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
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

test('Google availability reflects Supabase provider configuration without exposing its settings',async()=>{
 for(const enabled of [true,false]){
  const gateway=createGateway(config,async(url,opts)=>{
   assert.equal(url,'https://example.supabase.co/auth/v1/settings');assert.equal(opts.headers.apikey,config.SUPABASE_PUBLISHABLE_KEY);
   return result({external:{google:enabled},unrelated:'not returned'});
  });
  const response=await gateway(new Request('https://app.example/api/auth/providers'));
  assert.equal(response.status,200);assert.deepEqual(await response.json(),{google:enabled});
  assert.match(response.headers.get('cache-control'),/no-store/);
 }
});

test('Google sign-in uses PKCE, an HttpOnly verifier and the fixed Supabase authorize endpoint',async()=>{
 const calls=[];
 const gateway=createGateway(config,async(url,opts)=>{
  calls.push({url,opts});
  if(url.endsWith('/settings'))return result({external:{google:true}});
  if(url.includes('/token?grant_type=pkce'))return result(session);
  throw Error('unexpected endpoint');
 });
 const response=await gateway(post('/api/auth/google'));
 assert.equal(response.status,200);
 const payload=await response.json(),destination=new URL(payload.url);
 assert.equal(destination.origin,'https://example.supabase.co');
 assert.equal(destination.pathname,'/auth/v1/authorize');
 assert.equal(destination.searchParams.get('provider'),'google');
 assert.equal(destination.searchParams.get('redirect_to'),'https://app.example/auth/callback');
 assert.equal(destination.searchParams.get('flow_type'),'pkce');
 assert.equal(destination.searchParams.get('code_challenge_method'),'s256');
 const set=response.headers.get('set-cookie');
 const verifier=set.match(/__Host-ti_pkce=([^;]+)/)?.[1];assert.ok(verifier);
 assert.match(set,/Secure/);assert.match(set,/HttpOnly/);assert.match(set,/SameSite=Lax/);
 assert.equal(destination.searchParams.get('code_challenge'),createHash('sha256').update(verifier).digest('base64url'));
 assert.ok(!JSON.stringify(payload).includes(verifier));
 const callback=await gateway(new Request('https://app.example/auth/callback?code=auth-code',{headers:{Cookie:'__Host-ti_pkce='+verifier}}));
 assert.equal(callback.status,303);assert.equal(callback.headers.get('Location'),'/');
 assert.deepEqual(JSON.parse(calls[1].opts.body),{auth_code:'auth-code',code_verifier:verifier});
 const sessionCookies=callback.headers.get('set-cookie');
 assert.match(sessionCookies,/__Host-ti_access=/);assert.match(sessionCookies,/__Host-ti_refresh=/);assert.match(sessionCookies,/__Host-ti_pkce=;.*Max-Age=0/);
});

test('Google sign-in fails closed when disabled, settings fail or request is cross-origin',async()=>{
 let calls=0;
 const disabled=createGateway(config,async()=>{calls++;return result({external:{google:false}});});
 const denied=await disabled(post('/api/auth/google',{}, {Origin:'https://other.example'}));
 assert.equal(denied.status,403);assert.equal(calls,0);
 const unavailable=await disabled(post('/api/auth/google'));
 assert.equal(unavailable.status,503);assert.deepEqual(await unavailable.json(),{error:'google_unavailable'});
 assert.equal(unavailable.headers.get('set-cookie'),null);
 const failing=createGateway(config,async()=>result({},500));
 const unknown=await failing(new Request('https://app.example/api/auth/providers'));
 assert.equal(unknown.status,503);
});

test('failed or incomplete callbacks clear the verifier and return to the sign-in screen',async()=>{
 let calls=0;
 const gateway=createGateway(config,async()=>{calls++;return result({error:'invalid'},400);});
 const missing=await gateway(new Request('https://app.example/auth/callback?code=abc'));
 assert.equal(missing.status,303);assert.equal(missing.headers.get('location'),'/?auth_error=1#');assert.equal(calls,0);
 const failed=await gateway(new Request('https://app.example/auth/callback?code=abc',{headers:{Cookie:'__Host-ti_pkce=verifier'}}));
 assert.equal(failed.status,303);assert.equal(failed.headers.get('location'),'/?auth_error=1#');assert.match(failed.headers.get('set-cookie'),/Max-Age=0/);
});

test('Cloudflare subrequests use manual redirect handling and never follow an unexpected redirect',async()=>{
 const calls=[];
 const gateway=createGateway(config,async(url,opts)=>{
  // The Workers runtime rejects the Fetch standard's "error" redirect mode.
  if(opts.redirect!=='manual')throw new TypeError('unsupported redirect mode');
  calls.push({url:String(url),method:opts.method||'GET'});
  return new Response(null,{status:302,headers:{Location:'https://untrusted.example/collect'}});
 });
 const withSession={Cookie:'__Host-ti_access=ey.example.token; __Host-ti_refresh=refresh-secret'};
 const cases=[
  [new Request('https://app.example/api/auth/providers'),503],
  [post('/api/auth/google'),503],
  [new Request('https://app.example/api/auth/session',{headers:withSession}),401],
  [post('/api/auth/login',{email:'test@example.com',password:'very-long-password'}),401],
  [post('/api/auth/signup',{email:'test@example.com',password:'very-long-password'}),400],
  [post('/api/auth/refresh',{},withSession),401],
  [post('/api/auth/logout',{},withSession),200],
  [new Request('https://app.example/api/app/me',{headers:withSession}),502],
 ];
 for(const [request,status] of cases){
  const response=await gateway(request);
  assert.equal(response.status,status,new URL(request.url).pathname);
  assert.equal(response.headers.get('location'),null);
  if(request.url.endsWith('/api/app/me'))assert.deepEqual(await response.json(),{error:'upstream_redirect'});
 }
 assert.equal(calls.length,cases.length);
 assert.ok(calls.every(c=>new URL(c.url).origin==='https://example.supabase.co'));
});

test('API proxy forwards only the session cookie as bearer, not a forged identity header',async()=>{
 let captured;const gateway=createGateway(config,async(url,opts)=>{captured={url:String(url),opts};return result({ok:true});});
 const req=new Request('https://app.example/api/app/vote',{method:'POST',headers:{Origin:'https://app.example',Cookie:'__Host-ti_access=ey.example.token',Authorization:'Bearer attacker','X-User-Id':'forged','Content-Type':'application/json'},body:'{}'});
 const r=await gateway(req);assert.equal(r.status,200);assert.equal(captured.opts.headers.get('Authorization'),'Bearer ey.example.token');assert.equal(captured.opts.headers.get('X-User-Id'),null);
});


test('refresh rotates both HttpOnly session cookies and never exposes tokens',async()=>{
 const rotated={...session,access_token:'ey.rotated.access',refresh_token:'rotated-refresh'};
 let captured;
 const gateway=createGateway(config,async(url,opts)=>{captured={url:String(url),opts};return result(rotated);});
 const response=await gateway(post('/api/auth/refresh',{}, {Cookie:'__Host-ti_refresh=old-refresh'}));
 assert.equal(response.status,200);assert.deepEqual(await response.json(),{authenticated:true});
 assert.equal(captured.url,'https://example.supabase.co/auth/v1/token?grant_type=refresh_token');
 assert.deepEqual(JSON.parse(captured.opts.body),{refresh_token:'old-refresh'});
 const cookies=response.headers.getSetCookie();
 assert.equal(cookies.length,3);
 assert.match(cookies[0],/__Host-ti_access=ey.rotated.access/);
 assert.match(cookies[1],/__Host-ti_refresh=rotated-refresh/);
 assert.ok(cookies.every(value=>/HttpOnly/.test(value)&&/Secure/.test(value)));
 assert.ok(!JSON.stringify(await response.clone().json()).includes('rotated'));
});

test('session endpoint rejects expired, unverified and malformed upstream identities',async()=>{
 for(const [user,status] of [
  [{id:'user-id',email:'test@example.com',email_confirmed_at:null},401],
  [{email:'test@example.com',email_confirmed_at:'2026-01-01'},401],
  [{id:'user-id',email:'test@example.com',email_confirmed_at:'2026-01-01'},200]
 ]){
  const gateway=createGateway(config,async(url,opts)=>{
   assert.equal(String(url),'https://example.supabase.co/auth/v1/user');
   assert.equal(opts.headers.Authorization,'Bearer ey.example.token');
   return result(user);
  });
  const response=await gateway(new Request('https://app.example/api/auth/session',{headers:{Cookie:'__Host-ti_access=ey.example.token'}}));
  assert.equal(response.status,status);
  if(status===200)assert.deepEqual(await response.json(),{authenticated:true,user:{id:'user-id',email:'test@example.com'}});
  else assert.deepEqual(await response.json(),{authenticated:false});
 }
 const noCookie=createGateway(config,async()=>{throw Error('must not call Supabase without a cookie');});
 assert.equal((await noCookie(new Request('https://app.example/api/auth/session'))).status,401);
});

test('signup rejects weak passwords and malformed requests before contacting Supabase',async()=>{
 let calls=0;const gateway=createGateway(config,async()=>{calls++;return result({id:'unexpected'});});
 for(const data of [
  {email:'not-an-email',password:'very-long-password'},
  {email:'test@example.com',password:'short'},
  {email:'test@example.com',password:'x'.repeat(129)},
  {email:'x'.repeat(250)+'@example.com',password:'very-long-password'},
  {email:'test@example.com'}
 ]){
  const response=await gateway(post('/api/auth/signup',data));
  assert.equal(response.status,400);
  assert.deepEqual(await response.json(),{error:'invalid_input'});
 }
 assert.equal(calls,0);
});

test('logout clears all authentication cookies even when Supabase logout fails',async()=>{
 const gateway=createGateway(config,async()=>new Response('unavailable',{status:503}));
 const response=await gateway(post('/api/auth/logout',{}, {Cookie:'__Host-ti_access=ey.example.token; __Host-ti_refresh=refresh-secret; __Host-ti_pkce=verifier'}));
 assert.equal(response.status,200);assert.deepEqual(await response.json(),{authenticated:false});
 const cookies=response.headers.getSetCookie();
 assert.equal(cookies.length,3);
 assert.ok(cookies.every(value=>/Max-Age=0/.test(value)&&/HttpOnly/.test(value)&&/Secure/.test(value)));
});
