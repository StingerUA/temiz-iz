/** Server-only Google Drive adapter. It is not wired to the demonstration UI. */
export type DriveConfig = { clientId:string; clientSecret:string; refreshToken:string; folderId:string };
export type Http = typeof fetch;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const GOOGLE_ID = /^[A-Za-z0-9_-]{10,200}$/;

function validateConfig(c:DriveConfig) {
  if (!c.clientId || !c.clientSecret || !c.refreshToken || !GOOGLE_ID.test(c.folderId)) throw new Error('drive_not_configured');
}
function identify(bytes:Uint8Array):string {
  if(bytes.length >= 3 && bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff) return 'image/jpeg';
  if(bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b)) return 'image/png';
  if(bytes.length >= 12 && String.fromCharCode(...bytes.slice(0,4))==='RIFF' && String.fromCharCode(...bytes.slice(8,12))==='WEBP') return 'image/webp';
  throw new Error('unsupported_image');
}
async function token(c:DriveConfig,http:Http):Promise<string> {
  validateConfig(c);
  const form=new URLSearchParams({client_id:c.clientId,client_secret:c.clientSecret,refresh_token:c.refreshToken,grant_type:'refresh_token'});
  const r=await http('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form});
  if(!r.ok) throw new Error('drive_auth_failed');
  const data=await r.json() as {access_token?:unknown};
  if(typeof data.access_token!=='string'||!data.access_token)throw new Error('drive_auth_failed');
  return data.access_token;
}
/** Call only after validating the upload user and report; do not use public links. */
export async function uploadPrivatePhoto(c:DriveConfig,photo:Uint8Array,http:Http=fetch):Promise<{fileId:string;mimeType:string}> {
  if(!photo.length||photo.length>MAX_PHOTO_BYTES)throw new Error('invalid_photo_size');
  const mimeType=identify(photo);
  const access=await token(c,http);
  const boundary='temiziz-'+crypto.randomUUID();
  const name=`photo-${crypto.randomUUID()}`;
  const prefix=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({name,parents:[c.folderId]})}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`;
  const copy=new Uint8Array(photo.length);copy.set(photo);
  const body=new Blob([prefix,copy,`\r\n--${boundary}--`]);
  const r=await http('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,mimeType',{method:'POST',headers:{Authorization:`Bearer ${access}`,'Content-Type':`multipart/related; boundary=${boundary}`},body});
  if(!r.ok)throw new Error('drive_upload_failed');
  const data=await r.json() as {id?:unknown;mimeType?:unknown};
  if(typeof data.id!=='string'||!GOOGLE_ID.test(data.id)||data.mimeType!==mimeType)throw new Error('drive_upload_failed');
  return {fileId:data.id,mimeType};
}
/** The caller must check report ownership/reviewer or admin access before invoking. */
export async function getPrivatePhoto(c:DriveConfig,fileId:string,http:Http=fetch):Promise<Response> {
  if(!GOOGLE_ID.test(fileId))throw new Error('invalid_drive_file');
  const access=await token(c,http);
  const r=await http(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,{headers:{Authorization:`Bearer ${access}`}});
  if(!r.ok)throw new Error('drive_download_failed');
  return r;
}
/** Used for failed submissions and retention deletion, after access checks. */
export async function deletePrivatePhoto(c:DriveConfig,fileId:string,http:Http=fetch):Promise<void> {
  if(!GOOGLE_ID.test(fileId))throw new Error('invalid_drive_file');
  const access=await token(c,http);
  const r=await http(`https://www.googleapis.com/drive/v3/files/${fileId}`,{method:'DELETE',headers:{Authorization:`Bearer ${access}`}});
  if(!r.ok&&r.status!==404)throw new Error('drive_delete_failed');
}
