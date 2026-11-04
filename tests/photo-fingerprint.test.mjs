import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const A='00000000-0000-4000-8000-000000000001';
const B='00000000-0000-4000-8000-000000000002';
const N1='00000000-0000-4000-8000-000000000011';
const N2='00000000-0000-4000-8000-000000000012';
const FILES=['file_id_0000001','file_id_0000002','file_id_0000003'];
const OTHER=['file_id_0000004','file_id_0000005','file_id_0000006'];
const TYPES=['image/jpeg','image/png','image/webp'];
const H=(c)=>c.repeat(64);
const SQL='select * from public.eco_create_report_with_hashes($1,$2,$3,$4,$5,$6,$7)';

async function database(){
 const db=new PGlite();
 await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);');
 for(const filename of ['20261102153647_eco_foundation.sql','20261102163242_atomic_report_submission.sql','20261104223757_photo_fingerprints.sql'])
  await db.exec(await readFile(new URL('../supabase/migrations/'+filename,import.meta.url),'utf8'));
 await db.query('insert into auth.users values ($1),($2)',[A,B]);
 await db.query("insert into public.eco_profiles(user_id,display_name,city) values($1,'A','Adana'),($2,'B','Adana')",[A,B]);
 return db;
}

test('fingerprints reject concurrent or repeated files atomically across accounts',async()=>{
 const db=await database();try{
  const first=await db.query(SQL,[A,N1,'Adana',3,FILES,TYPES,[H('a'),H('b'),H('c')]]);
  assert.equal(first.rows[0].created,true);
  const retry=await db.query(SQL,[A,N1,'Adana',3,OTHER,TYPES,[H('a'),H('b'),H('c')]]);
  assert.equal(retry.rows[0].created,false);
  await assert.rejects(()=>db.query(SQL,[B,N2,'Adana',2,OTHER,TYPES,[H('a'),H('d'),H('e')]]),/duplicate_photo/);
  await assert.rejects(()=>db.query(SQL,[B,N2,'Adana',2,OTHER,TYPES,[H('f'),H('f'),H('e')]]),/duplicate_photo/);
  assert.equal(Number((await db.query('select count(*) as n from public.eco_reports')).rows[0].n),1);
  assert.equal(Number((await db.query('select count(*) as n from public.eco_photo_fingerprints')).rows[0].n),3);
  const p=await db.query("select has_table_privilege('authenticated','public.eco_photo_fingerprints','select') as can_read,has_function_privilege('authenticated','public.eco_create_report_with_hashes(uuid,uuid,text,integer,text[],text[],text[])','execute') as can_create");
  assert.deepEqual(p.rows[0],{can_read:false,can_create:false});
 }finally{await db.close();}
});

test('legacy duplicates can be indexed without deleting history and block future reuse',async()=>{
 const db=await database();try{
  const old=await db.query('select * from public.eco_create_report($1,$2,$3,$4,$5,$6)',[A,N1,'Adana',1,FILES,TYPES]);
  const photos=await db.query('select id from public.eco_report_photos where report_id=$1 order by kind',[old.rows[0].report_id]);
  await db.query('select public.eco_backfill_photo_fingerprint($1,$2)',[photos.rows[0].id,H('a')]);
  await db.query('select public.eco_backfill_photo_fingerprint($1,$2)',[photos.rows[1].id,H('a')]);
  await db.query('select public.eco_backfill_photo_fingerprint($1,$2)',[photos.rows[2].id,H('b')]);
  assert.equal(Number((await db.query('select count(*) as n from public.eco_photo_fingerprints')).rows[0].n),2);
  await assert.rejects(()=>db.query(SQL,[B,N2,'Adana',1,OTHER,TYPES,[H('a'),H('c'),H('d')]]),/duplicate_photo/);
  assert.equal(Number((await db.query('select count(*) as n from public.eco_report_photos')).rows[0].n),3);
 }finally{await db.close();}
});
