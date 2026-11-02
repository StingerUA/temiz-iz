import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const ids={admin:'00000000-0000-4000-8000-000000000001',user:'00000000-0000-4000-8000-000000000002',reviewer:'00000000-0000-4000-8000-000000000003',partner:'00000000-0000-4000-8000-000000000004',report:'00000000-0000-4000-8000-000000000010',partnerId:'00000000-0000-4000-8000-000000000020',offer:'00000000-0000-4000-8000-000000000030',request:'00000000-0000-4000-8000-000000000040',nonce:'00000000-0000-4000-8000-000000000050'};

test('isolated database enforces review, rewards, and one-use vouchers', async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);`);
  const sql=await readFile(new URL('../supabase/migrations/20261102153647_eco_foundation.sql',import.meta.url),'utf8');
  await db.exec(sql);
  await db.exec(await readFile(new URL('../supabase/migrations/20261102163830_user_balance.sql',import.meta.url),'utf8'));
  for(const id of [ids.admin,ids.user,ids.reviewer,ids.partner]) await db.query('insert into auth.users values ($1)',[id]);
  for(const [i,id] of [ids.admin,ids.user,ids.reviewer,ids.partner].entries()) await db.query("insert into public.eco_profiles(user_id,display_name,city,is_admin) values($1,$2,'Adana',$3)",[id,`User ${i}`,id===ids.admin]);
  const rights=await db.query("select has_table_privilege('authenticated','public.eco_ledger','select') as table_access,has_function_privilege('authenticated','public.eco_moderate_report(uuid,uuid,text,integer)','execute') as function_access,relrowsecurity as rls from pg_class where oid='public.eco_ledger'::regclass");
  assert.deepEqual(rights.rows[0],{table_access:false,function_access:false,rls:true});
  await db.query("insert into public.eco_reports(id,user_id,client_nonce,city,claimed_count,ai_status) values($1,$2,$3,'Adana',3,'unavailable')",[ids.report,ids.user,ids.nonce]);
  for(const [i,kind] of ['before','after','disposal'].entries()) await db.query("insert into public.eco_report_photos(report_id,kind,drive_file_id,media_type) values($1,$2,$3,'image/jpeg')",[ids.report,kind,`file${i}`]);
  await assert.rejects(()=>db.query("select public.eco_record_vote($1,$2,'yes')",[ids.user,ids.report]),/vote_not_allowed/);
  await db.query("select public.eco_record_vote($1,$2,'yes')",[ids.reviewer,ids.report]);
  await assert.rejects(()=>db.query("select public.eco_record_vote($1,$2,'yes')",[ids.reviewer,ids.report]),/unique/);
  await assert.rejects(()=>db.query("select public.eco_moderate_report($1,$2,'approved',2)",[ids.user,ids.report]),/forbidden/);
  await db.query("select public.eco_moderate_report($1,$2,'approved',2)",[ids.admin,ids.report]);
  await assert.rejects(()=>db.query("select public.eco_moderate_report($1,$2,'approved',2)",[ids.admin,ids.report]),/already_decided/);
  const ledger=await db.query('select user_id,halfpoints from public.eco_ledger order by user_id');
  assert.deepEqual(ledger.rows.map(x=>[x.user_id,Number(x.halfpoints)]),[[ids.user,10],[ids.reviewer,2]]);
  await db.query("insert into public.eco_partners(id,owner_id,name,city,status) values($1,$2,'Demo','Adana','approved')",[ids.partnerId,ids.partner]);
  await db.query("insert into public.eco_offers(id,partner_id,title,available,active) values($1,$2,'Voucher',1,true)",[ids.offer,ids.partnerId]);
  await db.query("insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values($1,'adjustment',gen_random_uuid(),2000)",[ids.user]);
  const digest='a'.repeat(64);
  const issued=await db.query('select public.eco_issue_voucher($1,$2,$3,$4) as id',[ids.user,ids.offer,ids.request,digest]);
  const retried=await db.query('select public.eco_issue_voucher($1,$2,$3,$4) as id',[ids.user,ids.offer,ids.request,digest]);
  assert.equal(retried.rows[0].id,issued.rows[0].id);
  await assert.rejects(()=>db.query('select public.eco_issue_voucher($1,$2,$3,$4)',[ids.user,ids.offer,ids.request,'b'.repeat(64)]),/idempotency_conflict/);
  assert.equal((await db.query('select available from public.eco_offers where id=$1',[ids.offer])).rows[0].available,0);
  assert.equal(Number((await db.query('select sum(halfpoints) as balance from public.eco_ledger where user_id=$1',[ids.user])).rows[0].balance),10);
  assert.equal(Number((await db.query('select public.eco_user_balance($1) as balance',[ids.user])).rows[0].balance),10);
  assert.equal((await db.query("select has_function_privilege('authenticated','public.eco_user_balance(uuid)','execute') as allowed")).rows[0].allowed,false);
  await assert.rejects(()=>db.query('select public.eco_redeem_voucher($1,$2)',[ids.user,digest]),/forbidden/);
  await db.query('select public.eco_redeem_voucher($1,$2)',[ids.partner,digest]);
  await assert.rejects(()=>db.query('select public.eco_redeem_voucher($1,$2)',[ids.partner,digest]),/voucher_unavailable/);
 } finally {await db.close();}
});
