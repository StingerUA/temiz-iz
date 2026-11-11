import {readPrivatePhoto} from './drive.mjs';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BYTES=5*1024*1024;
const MAX_MEDIA_BYTES=50*1024*1024;
const response=(message,status)=>new Response(message,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
// Read untrusted upstream bodies incrementally; never allocate beyond the configured cap.
async function readBounded(response,limit,expectedSize=null){
 const reader=response.body?.getReader();
 if(!reader)throw new Error('media_body_missing');
 const chunks=[];let total=0;
 try{
  for(;;){
   const {value,done}=await reader.read();if(done)break;
   total+=value.byteLength;
   if(total>limit||(expectedSize!==null&&total>expectedSize)){
    await reader.cancel();throw new Error('media_too_large');
   }
   chunks.push(value);
  }
 }catch(error){try{await reader.cancel();}catch{}throw error;}
 if(total===0||(expectedSize!==null&&total!==expectedSize))throw new Error('media_size_mismatch');
 const bytes=new Uint8Array(total);let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 return bytes;
}
// Only published, in-stock offers belonging to approved partners can be shown.
// No database write, arbitrary file-id query, or private report-photo route exists.
export function createPublicImageHandler(config,http=fetch){
 const {SUPABASE_URL:base,SUPABASE_SERVICE_ROLE_KEY:key,GOOGLE_CLIENT_ID:clientId,GOOGLE_CLIENT_SECRET:clientSecret,GOOGLE_REFRESH_TOKEN:refreshToken,GOOGLE_FOLDER_ID:folderId}=config;
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base||'')||!key)throw Error('configuration_missing');
 const drive={clientId,clientSecret,refreshToken,folderId};
 return async function handle(req){
  if(req.method!=='GET'&&req.method!=='HEAD')return response('Method not allowed',405);
  const path=new URL(req.url).pathname.replace(/^.*\/eco-public(?=\/|$)/,'');
  if(path==='/announcements'){
   try{
    const result=await http(base+'/rest/v1/rpc/eco_public_announcements',{headers:{apikey:key,Authorization:'Bearer '+key,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(12000)});
    if(!result.ok)return response('Unavailable',503);
    const rows=await result.json();
    if(!Array.isArray(rows)||rows.length>12)return response('Unavailable',503);
    const announcements=rows.map(row=>({id:row.id,title:row.title,description:row.description,link_url:row.link_url,media_type:row.media_type,media_url:'/api/public/announcement-media/'+row.id}));
    return new Response(JSON.stringify({announcements}),{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=60','X-Content-Type-Options':'nosniff'}});
   }catch{return response('Unavailable',503);}
  }
  const announcement=/^\/announcement-media\/([0-9a-f-]{36})$/i.exec(path);
  if(announcement&&UUID.test(announcement[1])){
   try{
    const url=new URL(base+'/rest/v1/eco_announcements');
    url.searchParams.set('select','media_drive_file_id,media_type,media_size,active');
    url.searchParams.set('id','eq.'+announcement[1]);url.searchParams.set('limit','1');
    const result=await http(url,{headers:{apikey:key,Authorization:'Bearer '+key},redirect:'manual',signal:AbortSignal.timeout(12000)});
    if(!result.ok)return response('Unavailable',503);
    const rows=await result.json(),row=Array.isArray(rows)?rows[0]:null;
    if(!row?.active||!['image/jpeg','image/png','image/webp','video/mp4','video/webm'].includes(row.media_type)||!Number.isSafeInteger(row.media_size)||row.media_size<1||row.media_size>MAX_MEDIA_BYTES)return response('Not found',404);
    const headers={'Content-Type':row.media_type,'Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"};
    if(req.method==='HEAD')return new Response(null,{status:200,headers});
    const media=await readPrivatePhoto(drive,row.media_drive_file_id,http);
    const declared=Number(media.headers.get('content-length'));
    if(Number.isFinite(declared)&&declared>MAX_MEDIA_BYTES)return response('Unavailable',503);
    const bytes=await readBounded(media,MAX_MEDIA_BYTES,row.media_size);
    return new Response(bytes,{headers});
   }catch{return response('Unavailable',503);}
  }
  const match=/^\/offer-photo\/([0-9a-f-]{36})$/i.exec(path);
  if(!match||!UUID.test(match[1]))return response('Not found',404);
  try{
   const url=new URL(base+'/rest/v1/eco_offers');
   url.searchParams.set('select','image_drive_file_id,image_media_type,active,available,partner:eco_partners!inner(status)');
   url.searchParams.set('id','eq.'+match[1]);url.searchParams.set('limit','1');
   const result=await http(url,{headers:{apikey:key,Authorization:'Bearer '+key},redirect:'manual',signal:AbortSignal.timeout(12000)});
   if(!result.ok)return response('Unavailable',503);
   const rows=await result.json(),row=Array.isArray(rows)?rows[0]:null;
   if(!row?.active||row.available<1||row.partner?.status!=='approved'||!row.image_drive_file_id||!['image/jpeg','image/png','image/webp'].includes(row.image_media_type))
     return response('Not found',404);
   // HEAD does not need to access Google Drive.
   if(req.method==='HEAD')return new Response(null,{status:200,headers:{'Content-Type':row.image_media_type,'Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'}});
   const photo=await readPrivatePhoto(drive,row.image_drive_file_id,http);
   const declaredSize=Number(photo.headers.get('content-length'));
   if(Number.isFinite(declaredSize)&&declaredSize>MAX_BYTES)return response('Unavailable',503);
   const bytes=await readBounded(photo,MAX_BYTES);
   return new Response(bytes,{headers:{'Content-Type':row.image_media_type,'Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
  }catch{return response('Unavailable',503);}
 };
}
