import test from 'node:test';
import assert from 'node:assert/strict';
import {createGateway} from '../live/gateway.mjs';
import {createPublicImageHandler} from '../supabase/functions/eco-public/handler.mjs';

const config={SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'};
const id='00000000-0000-4000-8000-000000000123';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});

test('guest public catalog returns only curated fields and does not need cookies',async()=>{
 const calls=[];
 const proxy=createGateway(config,async(url,opts)=>{calls.push({url:String(url),opts});return json([{id,title:'Bottle',partner:{name:'Store',city:'Adana'}}]);});
 const r=await proxy(new Request('https://app.example/api/public/offers'));
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{offers:[{id,title:'Bottle',partner:{name:'Store',city:'Adana'}}]});
 assert.equal(calls.length,1);
 assert.equal(calls[0].url,'https://example.supabase.co/rest/v1/rpc/eco_public_catalog');
 assert.equal(calls[0].opts.headers.apikey,'sb_publishable_test');
 assert.equal(calls[0].opts.headers.Authorization,undefined);
 assert.match(r.headers.get('cache-control'),/no-store/);
});
test('approved map only; all public endpoints refuse writes and do not expose private API',async()=>{
 let calls=0;
 const proxy=createGateway(config,async(url,opts)=>{calls++;return json([{id,city:'Adana',latitude:37,longitude:35.32,waste_type:'plastic',approx_count:3}]);});
 const r=await proxy(new Request('https://app.example/api/public/spots'));
 assert.equal(r.status,200);assert.equal((await r.json()).spots.length,1);
 for(const name of ['/api/public/spots','/api/public/offers','/api/public/offer-photo/'+id]){
  const denied=await proxy(new Request('https://app.example'+name,{method:'POST',headers:{Origin:'https://app.example'}}));
  assert.equal(denied.status,405,name);
 }
 const privateCall=await proxy(new Request('https://app.example/api/app/me'));
 assert.equal(privateCall.status,401);
 assert.equal(calls,1,'guest cannot read any authenticated app endpoint');
});
test('public product image gateway never permits arbitrary photo paths or redirects',async()=>{
 const calls=[];
 const proxy=createGateway(config,async(url,opts)=>{
  calls.push(String(url));
  return new Response(Uint8Array.from([137,80,78,71]),{headers:{'Content-Type':'image/png'}});
 });
 const invalid=await proxy(new Request('https://app.example/api/public/offer-photo/not-a-uuid'));
 assert.equal(invalid?.status,404);
 const image=await proxy(new Request('https://app.example/api/public/offer-photo/'+id));
 assert.equal(image.status,200);assert.equal(image.headers.get('content-type'),'image/png');
 assert.equal(calls.length,1);assert.equal(calls[0],'https://example.supabase.co/functions/v1/eco-public/offer-photo/'+id);
});
test('public image handler only serves pictures from published approved partners',async()=>{
 const key='service-role-for-unit-test';
 const drive={SUPABASE_URL:config.SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY:key,GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',GOOGLE_REFRESH_TOKEN:'refresh',GOOGLE_FOLDER_ID:'testfolder01'};
 const requests=[];
 const fake=async(url,opts)=>{const u=String(url);requests.push(u);
  if(u.includes('/rest/v1/eco_offers')){assert.equal(opts.headers.apikey,key);
   return json([{active:true,available:2,image_drive_file_id:'publishedimg_123',image_media_type:'image/png',partner:{status:'approved'}}]);}
  if(u==='https://oauth2.googleapis.com/token')return json({access_token:'google-token'});
  if(u.includes('www.googleapis.com/drive/v3/files/publishedimg_123'))return new Response(Uint8Array.from([137,80,78,71,13,10,26,10]),{headers:{'Content-Type':'image/png'}});
  throw Error('unexpected');
 };
 const handler=createPublicImageHandler(drive,fake);
 const output=await handler(new Request('https://example.supabase.co/functions/v1/eco-public/offer-photo/'+id));
 assert.equal(output.status,200);assert.equal(output.headers.get('Content-Type'),'image/png');assert.equal((await output.arrayBuffer()).byteLength,8);
 assert.equal(requests.length,3);
 let privateCalls=0;
 const closed=createPublicImageHandler(drive,async()=>{privateCalls++;return json([{active:true,available:1,image_drive_file_id:'private12345',image_media_type:'image/png',partner:{status:'pending'}}]);});
 assert.equal((await closed(new Request('https://example.supabase.co/functions/v1/eco-public/offer-photo/'+id))).status,404);
 assert.equal(privateCalls,1,'unapproved image never reaches Drive');
 assert.equal((await closed(new Request('https://example.supabase.co/functions/v1/eco-public/offer-photo/invalid'))).status,404);
 assert.equal(privateCalls,1);
});


test('guest announcement catalog is curated and returns same-origin media paths',async()=>{
 const calls=[];
 const proxy=createGateway(config,async(url,opts)=>{calls.push(String(url));return json([{id,title:'Community day',description:'Join us',link_url:'https://example.com',media_type:'video/mp4',sort_order:1}]);});
 const r=await proxy(new Request('https://app.example/api/public/announcements'));
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{announcements:[{id,title:'Community day',description:'Join us',link_url:'https://example.com',media_type:'video/mp4',sort_order:1,media_url:'/api/public/announcement-media/'+id}]});
 assert.equal(calls[0],'https://example.supabase.co/rest/v1/rpc/eco_public_announcements');
 assert.equal((await proxy(new Request('https://app.example/api/public/announcement-media/'+id,{method:'POST',headers:{Origin:'https://app.example'}}))).status,405);
});
test('public announcement media is served only when the announcement is active',async()=>{
 const key='service-role-for-unit-test';
 const drive={SUPABASE_URL:config.SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY:key,GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',GOOGLE_REFRESH_TOKEN:'refresh',GOOGLE_FOLDER_ID:'testfolder01'};
 const fake=async(url,opts)=>{const u=String(url);
  if(u.includes('/rest/v1/eco_announcements'))return json([{active:true,media_drive_file_id:'publishedimg_123',media_type:'video/mp4',media_size:12}]);
  if(u==='https://oauth2.googleapis.com/token')return json({access_token:'google-token'});
  if(u.includes('www.googleapis.com/drive/v3/files/publishedimg_123'))return new Response(new Uint8Array(12).fill(1),{headers:{'Content-Type':'video/mp4'}});
  throw Error('unexpected '+u);
 };
 const handler=createPublicImageHandler(drive,fake);
 const response=await handler(new Request('https://example.supabase.co/functions/v1/eco-public/announcement-media/'+id));
 assert.equal(response.status,200);assert.equal(response.headers.get('Content-Type'),'video/mp4');assert.equal((await response.arrayBuffer()).byteLength,12);
 const hidden=createPublicImageHandler(drive,async(url,opts)=>{if(String(url).includes('/rest/v1/eco_announcements'))return json([{active:false,media_drive_file_id:'publishedimg_123',media_type:'video/mp4',media_size:12}]);throw Error('must not access media');});
 assert.equal((await hidden(new Request('https://example.supabase.co/functions/v1/eco-public/announcement-media/'+id))).status,404);
});
