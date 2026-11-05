import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
const N='00000000-0000-4000-8000-000000000011',M='00000000-0000-4000-8000-000000000012';
const H=c=>c.repeat(64);
const create='select * from public.eco_create_litter_spot($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)';
const args=(actor,nonce,hash)=>[actor,nonce,'Adana',37.0101234,35.3201234,'plastic',2,'drive-file-id','image/jpeg',hash];
async function database(){
 const db=new PGlite();
 await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);');
 for(const file of ['20261102153647_eco_foundation.sql','20261102163242_atomic_report_submission.sql','20261104223757_photo_fingerprints.sql','20261104225850_litter_spots.sql'])
  await db.exec(await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'));
 await db.query('insert into auth.users values ($1),($2)',[A,B]);
 await db.query("insert into public.eco_profiles(user_id,display_name,city,is_admin) values ($1,'A','Adana',false),($2,'B','Adana',true)",[A,B]);
 return db;
}
test('private spot is idempotent, earns no points, and prevents reuse across report types',async()=>{
 const db=await database();try{
  const first=await db.query(create,args(A,N,H('a')));
  assert.equal(first.rows[0].created,true);
  const retry=await db.query(create,args(A,N,H('a')));
  assert.equal(retry.rows[0].created,false);assert.equal(retry.rows[0].spot_id,first.rows[0].spot_id);
  await assert.rejects(()=>db.query(create,args(A,N,H('b'))),/idempotency_conflict/);
  await assert.rejects(()=>db.query(create,args(B,M,H('a'))),/duplicate_photo/);
  await assert.rejects(()=>db.query('select * from public.eco_create_report_with_hashes($1,$2,$3,$4,$5,$6,$7)',[B,M,'Adana',1,['file_id_0000001','file_id_0000002','file_id_0000003'],['image/jpeg','image/jpeg','image/jpeg'],[H('a'),H('b'),H('c')]]),/duplicate_photo/);
  assert.equal(Number((await db.query('select count(*) as n from public.eco_litter_spots')).rows[0].n),1);
  assert.equal(Number((await db.query('select count(*) as n from public.eco_ledger')).rows[0].n),0);
  const permission=await db.query("select has_table_privilege('authenticated','public.eco_litter_spots','select') as read_table,has_function_privilege('authenticated','public.eco_create_litter_spot(uuid,uuid,text,numeric,numeric,text,integer,text,text,text)','execute') as create_spot");
  assert.deepEqual(permission.rows[0],{read_table:false,create_spot:false});
 }finally{await db.close();}
});
test('only an administrator can approve a pending spot',async()=>{
 const db=await database();try{
  const spot=(await db.query(create,args(A,N,H('b')))).rows[0].spot_id;
  await assert.rejects(()=>db.query('select public.eco_moderate_litter_spot($1,$2,$3)',[A,spot,'approved']),/forbidden/);
  await db.query('select public.eco_moderate_litter_spot($1,$2,$3)',[B,spot,'approved']);
  const row=(await db.query('select status from public.eco_litter_spots where id=$1',[spot])).rows[0];assert.equal(row.status,'approved');
  await assert.rejects(()=>db.query('select public.eco_moderate_litter_spot($1,$2,$3)',[B,spot,'rejected']),/already_decided/);
 }finally{await db.close();}
});
