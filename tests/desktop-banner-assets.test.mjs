import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const files=new URL('../live/public/banner-art/',import.meta.url);
const expected={
 'account-pc.webp':[2048,571],'friends-pc.webp':[1600,673],'market.webp':[2048,676],
 'account-mobile.webp':[1200,1200],'friends-mobile.webp':[1200,1200],'market-mobile.webp':[1200,1607]
};
function webpSize(b){
 const kind=b.toString('latin1',12,16);
 if(kind==='VP8X')return [b.readUIntLE(24,3)+1,b.readUIntLE(27,3)+1];
 if(kind==='VP8L'){const bits=b.readUInt32LE(21);return [(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1];}
 return [b.readUInt16LE(26)&0x3fff,b.readUInt16LE(28)&0x3fff];
}
for(const [name,size] of Object.entries(expected)){
 test(`${name} is a complete WebP with the expected size and weight`,()=>{
  const data=readFileSync(new URL(name,files));
  assert.equal(data.toString('latin1',0,4),'RIFF');assert.equal(data.toString('latin1',8,12),'WEBP');
  assert.equal(data.readUInt32LE(4)+8,data.length,'file must not be truncated');
  assert.ok(data.length<=300*1024,'banner must stay under 300 KB');
  assert.deepEqual(webpSize(data),size);
 });
}
