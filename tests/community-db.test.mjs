import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',C='00000000-0000-4000-8000-000000000003';
const R='00000000-0000-4000-8000-000000000051',S='00000000-0000-4000-8000-000000000052',T='00000000-0000-4000-8000-000000000053',U='00000000-0000-4000-8000-000000000054';
async function database(){
 const db=new PGlite();
 await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);');
 for(const file of ['20261102153647_eco_foundation.sql','20261105170000_community_marketplace.sql']){
  const sql=await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8');
  await db.exec(sql);
 }
 await db.query('insert into auth.users values ($1),($2),($3)',[A,B,C]);
 await db.query("insert into public.eco_profiles(user_id,display_name,city) values ($1,'Owner','Adana'),($2,'Worker','Adana'),($3,'Invitee','Adana')",[A,B,C]);
 return db;
}
test('members contribute only new approved cleanup earnings to the group; old points stay private',async()=>{
 const db=await database();try{
  await db.query("insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values ($1,'cleanup',$2,6)",[B,R]);
  const group=(await db.query("select public.eco_create_group($1,'Factory team','Adana') as id",[A])).rows[0].id;
  const before=await db.query('select halfpoints from public.eco_group_ledger where group_id=$1',[group]);
  assert.equal(before.rows.length,0);
  const snapshot=(await db.query('select public.eco_group_snapshot($1) as g',[A])).rows[0].g;
  assert.equal(snapshot.role,'admin');assert.match(snapshot.join_code,/^[0-9a-f]{20}$/);
  await db.query('select public.eco_join_group($1,$2)',[B,snapshot.join_code]);
  await db.query("insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values ($1,'cleanup',$2,5)",[B,S]);
  const personal=(await db.query("select sum(halfpoints) as total from public.eco_ledger where user_id=$1",[B])).rows[0];
  assert.equal(Number(personal.total),6);
  const updated=(await db.query('select public.eco_group_snapshot($1) as g',[A])).rows[0].g;
  assert.equal(Number(updated.balance_halfpoints),5);assert.equal(updated.members.length,2);
  assert.equal((await db.query("select group_id,halfpoints from public.eco_award_events where user_id=$1 and source_id=$2",[B,S])).rows[0].group_id,group);
  await assert.rejects(()=>db.query('select public.eco_leave_group($1)',[A]),/group_admin_cannot_leave/);
  await db.query('select public.eco_leave_group($1)',[B]);
  await db.query("insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values ($1,'cleanup',$2,5)",[B,T]);
  assert.equal(Number((await db.query('select sum(halfpoints) as total from public.eco_ledger where user_id=$1',[B])).rows[0].total),11);
  assert.equal(Number((await db.query('select sum(halfpoints) as total from public.eco_group_ledger where group_id=$1',[group])).rows[0].total),5);
  const blocked=(await db.query("select has_table_privilege('authenticated','public.eco_group_ledger','select') as read_table,has_function_privilege('authenticated','public.eco_create_group(uuid,text,text)','execute') as run_rpc")).rows[0];
  assert.deepEqual(blocked,{read_table:false,run_rpc:false});
 }finally{await db.close();}
});
test('referral awards 1 point after first approved cleanup, once only, never for self-referral',async()=>{
 const db=await database();try{
  const referral=(await db.query('select referral_code from public.eco_profiles where user_id=$1',[B])).rows[0].referral_code;
  assert.match(referral,/^[0-9a-f]{12}$/);
  await assert.rejects(()=>db.query('select public.eco_apply_referral($1,$2)',[B,referral]),/invalid_referral_code/);
  await db.query('select public.eco_apply_referral($1,$2)',[C,referral]);
  await assert.rejects(()=>db.query('select public.eco_apply_referral($1,$2)',[C,referral]),/referral_unavailable/);
  await db.query("insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values ($1,'cleanup',$2,5)",[C,R]);
  await db.query("insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values ($1,'cleanup',$2,5)",[C,S]);
  const awards=await db.query("select halfpoints from public.eco_ledger where user_id=$1 and event_type='referral'",[B]);
  assert.deepEqual(awards.rows.map(x=>Number(x.halfpoints)),[2]);
  const referralEvents=await db.query("select event_type,halfpoints from public.eco_award_events where user_id=$1 and event_type='referral'",[B]);
  assert.equal(referralEvents.rows.length,1);assert.equal(Number(referralEvents.rows[0].halfpoints),2);
  const earned=await db.query('select rewarded_at from public.eco_referrals where invited_user_id=$1',[C]);
  assert.ok(earned.rows[0].rewarded_at);
 }finally{await db.close();}
});
test('group checkout rejects a non-admin and insufficient points before touching inventory',async()=>{
 const db=await database();try{
  const group=(await db.query("select public.eco_create_group($1,'Another factory','Adana') as id",[A])).rows[0].id;
  const code=(await db.query('select join_code from public.eco_groups where id=$1',[group])).rows[0].join_code;
  await db.query('select public.eco_join_group($1,$2)',[B,code]);
  const partner=(await db.query("insert into public.eco_partners(owner_id,name,city,status) values($1,'Store','Adana','approved') returning id",[C])).rows[0].id;
  const offer=(await db.query("insert into public.eco_offers(partner_id,title,price_halfpoints,available,active) values($1,'Reward',10,2,true) returning id",[partner])).rows[0].id;
  await assert.rejects(()=>db.query('select * from public.eco_issue_group_voucher($1,$2,$3,$4)',[B,group,offer,R]),/forbidden/);
  await assert.rejects(()=>db.query('select * from public.eco_issue_group_voucher($1,$2,$3,$4)',[A,group,offer,R]),/insufficient_points/);
  assert.equal(Number((await db.query('select available from public.eco_offers where id=$1',[offer])).rows[0].available),2);
 }finally{await db.close();}
});
