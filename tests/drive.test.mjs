import test from 'node:test';
import assert from 'node:assert/strict';
import {uploadPrivatePhoto,getPrivatePhoto,deletePrivatePhoto} from '../lib/storage/google-drive.ts';
const cfg={clientId:'test-client',clientSecret:'test-secret',refreshToken:'test-token',folderId:'folder_1234567890'};
const jpg=new Uint8Array([255,216,255,1,2,3]);
test('upload uses private Drive API and validates photo types',async()=>{
 const calls=[];
 const http=async (url,options)=>{calls.push({url,options});if(url.includes('oauth2'))return Response.json({access_token:'access'});return Response.json({id:'testfile_123456789',mimeType:'image/jpeg'});};
 const result=await uploadPrivatePhoto(cfg,jpg,http);
 assert.equal(result.fileId,'testfile_123456789');
 assert.equal(calls.length,2);
 assert.match(calls[1].url,/uploadType=multipart/);
 assert.match(await calls[1].options.body.text(),/folder_1234567890/);
 await assert.rejects(()=>uploadPrivatePhoto(cfg,new Uint8Array([60,115,118,103]),http),/unsupported_image/);
});
test('fetch and deletion use server bearer and do not create public links',async()=>{
 const calls=[];
 const http=async (url,options)=>{calls.push({url,options});return url.includes('oauth2')?Response.json({access_token:'access'}):new Response('ok');};
 await getPrivatePhoto(cfg,'testfile_123456789',http);
 await deletePrivatePhoto(cfg,'testfile_123456789',http);
 assert.equal(calls[1].options.headers.Authorization,'Bearer access');
 assert.equal(calls[3].options.method,'DELETE');
 assert.equal(calls.some(c=>c.url.includes('permissions')),false);
});
