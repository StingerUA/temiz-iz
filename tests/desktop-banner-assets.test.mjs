import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const files = new URL('../live/public/banner-art/', import.meta.url);
const expected = [
  {name:'account-pc.png',format:'JPEG',width:3904,height:1088,blob:'f5a281ea4b7cf229b83c337d636d41644a97e86d'},
  {name:'friends-pc.png',format:'JPEG',width:2048,height:2048,blob:'de2bb07493a90f03fd41fd7c51bcc3c24888cb22'},
  {name:'market.jpeg',format:'JPEG',width:2048,height:676,blob:'4aef9a17ad987412c48cf93fe95a4521f9a94826'}
];

function gitBlobSha(buffer){
  return createHash('sha1').update(Buffer.from(`blob ${buffer.length}\\0`)).update(buffer).digest('hex');
}
function jpegDimensions(buffer){
  let i=2;
  while(i<buffer.length){
    if(buffer[i]!==0xff){i++;continue;}
    while(buffer[i]===0xff)i++;
    const marker=buffer[i++];
    if(marker===0xd8||marker===0xd9||(marker>=0xd0&&marker<=0xd7))continue;
    if(i+2>buffer.length)break;
    const length=buffer.readUInt16BE(i);
    if(length<2||i+length>buffer.length)break;
    if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
      return {width:buffer.readUInt16BE(i+5),height:buffer.readUInt16BE(i+3)};
    }
    i+=length;
  }
  return null;
}

for(const item of expected){
  test(`${item.name} matches the approved current asset, with expected dimensions`,()=>{
    const buffer=readFileSync(new URL(item.name,files));
    assert.ok(buffer.length>100_000,'banner file must not be empty or truncated');
    assert.equal(gitBlobSha(buffer),item.blob,'original image bytes must remain unchanged');
    if(item.format==='PNG'){
      assert.deepEqual(buffer.subarray(0,8),Buffer.from([137,80,78,71,13,10,26,10]));
      assert.deepEqual({width:buffer.readUInt32BE(16),height:buffer.readUInt32BE(20)},{width:item.width,height:item.height});
    }else{
      assert.deepEqual(buffer.subarray(0,3),Buffer.from([0xff,0xd8,0xff]));
      assert.deepEqual(jpegDimensions(buffer),{width:item.width,height:item.height});
    }
  });
}
