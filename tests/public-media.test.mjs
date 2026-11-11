import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicImageHandler} from '../supabase/functions/eco-public/handler.mjs';

const OFFER='00000000-0000-4000-8000-000000000010';
const ANNOUNCEMENT='00000000-0000-4000-8000-000000000011';
const FILE='privateFileId12345';
const config={
  SUPABASE_URL:'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY:'server-key',
  GOOGLE_CLIENT_ID:'client',
  GOOGLE_CLIENT_SECRET:'secret',
  GOOGLE_REFRESH_TOKEN:'refresh',
  GOOGLE_FOLDER_ID:'folderId12345'
};
const jpeg=new Uint8Array([255,216,255,1,2,3]);
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});

function mock({offerRow=null,announcementRow=null,media=jpeg,mediaLength=media.length}={}) {
  const calls=[];
  const http=async(target,options={})=>{
    const url=new URL(target);calls.push({url,method:options.method||'GET'});
    if(url.hostname==='example.supabase.co'&&url.pathname==='/rest/v1/eco_offers')return json(offerRow?[offerRow]:[]);
    if(url.hostname==='example.supabase.co'&&url.pathname==='/rest/v1/eco_announcements')return json(announcementRow?[announcementRow]:[]);
    if(url.hostname==='oauth2.googleapis.com')return json({access_token:'temporary'});
    if(url.hostname==='www.googleapis.com'&&url.pathname.startsWith('/drive/v3/files/')) {
      return new Response(media,{headers:mediaLength===null?{'Content-Type':'image/jpeg'}:{'Content-Type':'image/jpeg','Content-Length':String(mediaLength)}});
    }
    throw new Error('unexpected request '+url.href);
  };
  return {calls,handler:createPublicImageHandler(config,http)};
}

test('public media accepts only GET and HEAD and rejects non-UUID identifiers',async()=>{
  const m=mock();
  assert.equal((await m.handler(new Request('https://example.com/eco-public/offer-photo/'+OFFER,{method:'POST'}))).status,405);
  assert.equal((await m.handler(new Request('https://example.com/eco-public/offer-photo/not-a-uuid'))).status,404);
  assert.equal(m.calls.length,0);
});

test('inactive, empty-stock and unapproved offers never expose their private image',async()=>{
  for(const row of [
    {image_drive_file_id:FILE,image_media_type:'image/jpeg',active:false,available:5,partner:{status:'approved'}},
    {image_drive_file_id:FILE,image_media_type:'image/jpeg',active:true,available:0,partner:{status:'approved'}},
    {image_drive_file_id:FILE,image_media_type:'image/jpeg',active:true,available:5,partner:{status:'pending'}}
  ]) {
    const m=mock({offerRow:row});
    const result=await m.handler(new Request('https://example.com/eco-public/offer-photo/'+OFFER));
    assert.equal(result.status,404);
    assert.ok(!m.calls.some(x=>x.url.hostname==='www.googleapis.com'));
  }
});

test('approved in-stock offer image is served without exposing its Drive identifier',async()=>{
  const m=mock({offerRow:{image_drive_file_id:FILE,image_media_type:'image/jpeg',active:true,available:2,partner:{status:'approved'}}});
  const result=await m.handler(new Request('https://example.com/eco-public/offer-photo/'+OFFER));
  assert.equal(result.status,200);
  assert.equal(result.headers.get('Content-Type'),'image/jpeg');
  assert.equal(result.headers.get('X-Content-Type-Options'),'nosniff');
  assert.equal(result.headers.get('Content-Security-Policy'),"default-src 'none'; sandbox");
  assert.deepEqual(new Uint8Array(await result.arrayBuffer()),jpeg);
});

test('oversized public media is rejected before its body is read',async()=>{
  const m=mock({offerRow:{image_drive_file_id:FILE,image_media_type:'image/jpeg',active:true,available:2,partner:{status:'approved'}},mediaLength:5*1024*1024+1});
  const result=await m.handler(new Request('https://example.com/eco-public/offer-photo/'+OFFER));
  assert.equal(result.status,503);
});

test('inactive announcement media is never exposed',async()=>{
  const m=mock({announcementRow:{media_drive_file_id:FILE,media_type:'image/jpeg',media_size:jpeg.length,active:false}});
  const result=await m.handler(new Request('https://example.com/eco-public/announcement-media/'+ANNOUNCEMENT));
  assert.equal(result.status,404);
  assert.ok(!m.calls.some(x=>x.url.hostname==='www.googleapis.com'));
});

test('chunked oversized offer image is stopped without Content-Length',async()=>{
  const m=mock({
    offerRow:{image_drive_file_id:FILE,image_media_type:'image/jpeg',active:true,available:2,partner:{status:'approved'}},
    media:new Uint8Array(5*1024*1024+1),
    mediaLength:null
  });
  const result=await m.handler(new Request('https://example.com/eco-public/offer-photo/'+OFFER));
  assert.equal(result.status,503);
});

test('announcement media must match its declared size while streaming',async()=>{
  const m=mock({
    announcementRow:{media_drive_file_id:FILE,media_type:'image/jpeg',media_size:jpeg.length-1,active:true},
    media:jpeg,
    mediaLength:null
  });
  const result=await m.handler(new Request('https://example.com/eco-public/announcement-media/'+ANNOUNCEMENT));
  assert.equal(result.status,503);
});
