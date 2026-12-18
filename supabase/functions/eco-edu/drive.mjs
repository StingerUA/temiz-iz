// Server-only Google Drive access. Never create public sharing links.
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
const GOOGLE_ID = /^[A-Za-z0-9_-]{10,200}$/;
function configValid(c) {
  if (!c.clientId || !c.clientSecret || !c.refreshToken || !GOOGLE_ID.test(c.folderId || '')) throw new Error('drive_not_configured');
}
export function imageType(bytes) {
  if (bytes.length >= 3 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255) return 'image/jpeg';
  if (bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b)) return 'image/png';
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0,4))==='RIFF' && String.fromCharCode(...bytes.slice(8,12))==='WEBP') return 'image/webp';
  throw new Error('unsupported_image');
}
export function mediaType(bytes) {
  try { return imageType(bytes); } catch {}
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(4,8)) === 'ftyp') return 'video/mp4';
  if (bytes.length >= 4 && bytes[0]===0x1a && bytes[1]===0x45 && bytes[2]===0xdf && bytes[3]===0xa3) return 'video/webm';
  throw new Error('unsupported_media');
}
async function accessToken(c,http) {
  configValid(c);
  const body=new URLSearchParams({client_id:c.clientId,client_secret:c.clientSecret,refresh_token:c.refreshToken,grant_type:'refresh_token'});
  const r=await http('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
  if (!r.ok) throw new Error('drive_auth_failed');
  const data=await r.json(); if(typeof data.access_token!=='string'||!data.access_token) throw new Error('drive_auth_failed');
  return data.access_token;
}
export async function uploadPrivatePhoto(c,bytes,http=fetch) {
  if (!bytes.length || bytes.length > MAX_PHOTO_BYTES) throw new Error('invalid_photo_size');
  const mimeType=imageType(bytes), access=await accessToken(c,http);
  const boundary=`temiziz-${crypto.randomUUID()}`, name=`photo-${crypto.randomUUID()}`;
  const prefix=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({name,parents:[c.folderId]})}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`;
  const copy=new Uint8Array(bytes.length);copy.set(bytes);
  const body=new Blob([prefix,copy,`\r\n--${boundary}--`]);
  const r=await http('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,mimeType',{method:'POST',headers:{Authorization:`Bearer ${access}`,'Content-Type':`multipart/related; boundary=${boundary}`},body});
  if(!r.ok)throw new Error('drive_upload_failed');
  const data=await r.json();
  if(typeof data.id!=='string'||!GOOGLE_ID.test(data.id)||data.mimeType!==mimeType)throw new Error('drive_upload_failed');
  return {fileId:data.id,mimeType};
}
export async function uploadPrivateMedia(c,bytes,http=fetch) {
  if (!bytes.length || bytes.length > MAX_MEDIA_BYTES) throw new Error('invalid_media_size');
  const mimeType=mediaType(bytes), access=await accessToken(c,http);
  const boundary=`temiziz-${crypto.randomUUID()}`, name=`announcement-${crypto.randomUUID()}`;
  const prefix=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({name,parents:[c.folderId]})}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`;
  const copy=new Uint8Array(bytes.length);copy.set(bytes);
  const body=new Blob([prefix,copy,`\r\n--${boundary}--`]);
  const r=await http('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,mimeType',{method:'POST',headers:{Authorization:`Bearer ${access}`,'Content-Type':`multipart/related; boundary=${boundary}`},body});
  if(!r.ok)throw new Error('drive_upload_failed');
  const data=await r.json();
  if(typeof data.id!=='string'||!GOOGLE_ID.test(data.id)||data.mimeType!==mimeType)throw new Error('drive_upload_failed');
  return {fileId:data.id,mimeType};
}
export async function readPrivatePhoto(c,fileId,http=fetch,range='') {
  if(!GOOGLE_ID.test(fileId))throw new Error('invalid_drive_file');
  const access=await accessToken(c,http);
  const r=await http(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,{headers:{Authorization:`Bearer ${access}`,...(range?{Range:range}:{})}});
  if(!r.ok)throw new Error('drive_download_failed');return r;
}
export async function deletePrivatePhoto(c,fileId,http=fetch) {
  if(!GOOGLE_ID.test(fileId))throw new Error('invalid_drive_file');
  const access=await accessToken(c,http);
  const r=await http(`https://www.googleapis.com/drive/v3/files/${fileId}`,{method:'DELETE',headers:{Authorization:`Bearer ${access}`}});
  if(!r.ok&&r.status!==404)throw new Error('drive_delete_failed');
}
