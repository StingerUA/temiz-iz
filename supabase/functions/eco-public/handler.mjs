import {readPrivatePhoto} from '../eco-api/drive.mjs';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BYTES=5*1024*1024;
const response=(message,status)=>new Response(message,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
// Only published, in-stock offers belonging to approved partners can be shown.
// No database write, arbitrary file-id query, or private report-photo route exists.
export function createPublicImageHandler(config,http=fetch){
 const {SUPABASE_URL:base,SUPABASE_SERVICE_ROLE_KEY:key,GOOGLE_CLIENT_ID:clientId,GOOGLE_CLIENT_SECRET:clientSecret,GOOGLE_REFRESH_TOKEN:refreshToken,GOOGLE_FOLDER_ID:folderId}=config;
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base||'')||!key)throw Error('configuration_missing');
 const drive={clientId,clientSecret,refreshToken,folderId};
 return async function handle(req){
  if(req.method!=='GET'&&req.method!=='HEAD')return response('Method not allowed',405);
  const path=new URL(req.url).pathname.replace(/^.*\/eco-public(?=\/|$)/,'');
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
   const bytes=new Uint8Array(await photo.arrayBuffer());
   if(bytes.length===0||bytes.length>MAX_BYTES)return response('Unavailable',503);
   return new Response(bytes,{headers:{'Content-Type':row.image_media_type,'Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
  }catch{return response('Unavailable',503);}
 };
}
