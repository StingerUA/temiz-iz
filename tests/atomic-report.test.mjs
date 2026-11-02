import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const USER='00000000-0000-4000-8000-000000000002';
const NONCE='00000000-0000-4000-8000-000000000050';
const NONCE2='00000000-0000-4000-8000-000000000051';
const SQL='select * from public.eco_create_report($1,$2,$3,$4,$5,$6)';

test('report and three photo references commit together and retries do not duplicate them',async()=>{
 const db=new PGlite();
 try {
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);');
  await db.exec(await readFile(new URL('../supabase/migrations/20261102153647_eco_foundation.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261102163242_atomic_report_submission.sql',import.meta.url),'utf8'));
  await db.query('insert into auth.users values ($1)',[USER]);
  await db.query("insert into public.eco_profiles(user_id,display_name,city) values($1,'Test','Adana')",[USER]);
  const files=['file_id_0000001','file_id_0000002','file_id_0000003'], types=['image/jpeg','image/png','image/webp'];
  const first=await db.query(SQL,[USER,NONCE,'Adana',3,files,types]);assert.equal(first.rows[0].created,true);
  const again=await db.query(SQL,[USER,NONCE,'Adana',3,['other_id_000001','other_id_000002','other_id_000003'],types]);
  assert.equal(again.rows[0].created,false);assert.equal(again.rows[0].report_id,first.rows[0].report_id);
  await assert.rejects(()=>db.query(SQL,[USER,NONCE,'İzmir',3,files,types]),/idempotency_conflict/);
  await assert.rejects(()=>db.query(SQL,[USER,NONCE2,'Adana',1,[files[0],files[0],files[2]],types]),/unique/);
  assert.equal(Number((await db.query('select count(*) as n from public.eco_reports')).rows[0].n),1);
  assert.equal(Number((await db.query('select count(*) as n from public.eco_report_photos')).rows[0].n),3);
  const privileges=await db.query("select has_function_privilege('authenticated','public.eco_create_report(uuid,uuid,text,integer,text[],text[])','execute') as user_can_execute,has_function_privilege('service_role','public.eco_create_report(uuid,uuid,text,integer,text[],text[])','execute') as server_can_execute");
  assert.deepEqual(privileges.rows[0],{user_can_execute:false,server_can_execute:true});
  await db.query('update public.eco_profiles set is_blocked=true where user_id=$1',[USER]);
  await assert.rejects(()=>db.query(SQL,[USER,NONCE2,'Adana',1,['other_id_000001','other_id_000002','other_id_000003'],types]),/forbidden/);
 } finally { await db.close(); }
});
