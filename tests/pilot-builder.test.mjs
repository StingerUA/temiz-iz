import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtemp, mkdir, copyFile, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

test('pilot build enables auth while default staging remains protected and disabled',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'temiz-pilot-build-'));
 try{
  await mkdir(join(dir,'live'),{recursive:true});
  await mkdir(join(dir,'live-dist','live'),{recursive:true});
  await mkdir(join(dir,'live-dist','assets'),{recursive:true});
  await copyFile(resolve('live/build-worker.mjs'),join(dir,'live/build-worker.mjs'));
  await copyFile(resolve('live/gateway.mjs'),join(dir,'live/gateway.mjs'));
  await writeFile(join(dir,'live-dist','live','index.html'),'<html>Pilot</html>');
  await writeFile(join(dir,'live-dist','assets','test.js'),'console.log("pilot");');
  const base={...process.env,TEMIZ_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'};
  execFileSync(process.execPath,['live/build-worker.mjs'],{cwd:dir,env:{...base,TEMIZ_PUBLIC_PILOT:'true'}});
  const publicWorker=(await import(pathToFileURL(join(dir,'live-dist','worker.mjs')).href+'?pilot')).default;
  assert.equal((await publicWorker.fetch(new Request('https://app.example/'))).status,200);
  assert.equal((await publicWorker.fetch(new Request('https://app.example/api/auth/session'))).status,401);
  assert.equal((await publicWorker.fetch(new Request('https://app.example/api/auth/signup',{method:'POST'}))).status,403);

  const token='a'.repeat(43), hash=createHash('sha256').update(token).digest('hex');
  execFileSync(process.execPath,['live/build-worker.mjs'],{cwd:dir,env:{...base,TEMIZ_PUBLIC_PILOT:'false',TEMIZ_STAGING_HASH:hash}});
  const staging=(await import(pathToFileURL(join(dir,'live-dist','worker.mjs')).href+'?staging')).default;
  assert.equal((await staging.fetch(new Request('https://app.example/'))).status,404);
  const headers={Cookie:'temiz_stage='+token};
  assert.equal((await staging.fetch(new Request('https://app.example/',{headers}))).status,200);
  assert.equal((await staging.fetch(new Request('https://app.example/api/auth/session',{headers}))).status,503);
 }finally{await rm(dir,{recursive:true,force:true});}
});
