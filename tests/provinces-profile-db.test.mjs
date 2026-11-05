import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {PROVINCES,CITIES} from '../supabase/functions/eco-api/provinces.mjs';
const U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
async function setup(){
 const db=new PGlite();
 await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);");
 for(const p of ['20261102153647_eco_foundation.sql','20261102163242_atomic_report_submission.sql','20261104223757_photo_fingerprints.sql','20261105013308_litter_spots.sql','20261105222500_81_provinces_profiles.sql']){
  await db.exec(await readFile(new URL('../supabase/migrations/'+p,import.meta.url),'utf8'));
 }
 return db;
}
test('all 81 provinces are valid across profiles, reports, partners and locations; unknown city is rejected',async()=>{
 assert.equal(PROVINCES.length,81);assert.equal(CITIES.size,81);
 assert.equal(new Set(PROVINCES).size,81);assert.ok(CITIES.has('İstanbul'));assert.ok(CITIES.has('Düzce'));assert.ok(CITIES.has('Mersin'));
 const db=await setup();
 try{
  const list=await db.query("select name from public.eco_provinces order by code");
  assert.equal(list.rows.length,81);
  assert.deepEqual(list.rows.map(r=>r.name),PROVINCES);
  const account=U(1),report=U(2),partner=U(3);
  await db.query("insert into auth.users(id) values ($1)",[account]);
  await db.query("insert into public.eco_profiles(user_id,display_name,city,bio) values($1,'Ankara team','Ankara','Less waste')",[account]);
  await db.query("update public.eco_profiles set city='İstanbul' where user_id=$1",[account]);
  const p=await db.query('select city,bio from public.eco_profiles where user_id=$1',[account]);
  assert.deepEqual(p.rows[0],{city:'İstanbul',bio:'Less waste'});
  await db.query("insert into public.eco_partners(id,owner_id,name,city) values($1,$2,'Store','Mersin')",[partner,account]);
  await db.query("insert into public.eco_reports(id,user_id,client_nonce,city,claimed_count,ai_status) values($1,$2,$3,'Düzce',1,'unavailable')",[report,account,U(4)]);
  await db.query("insert into public.eco_litter_spots(user_id,client_nonce,city,latitude,longitude,waste_type,approx_count,drive_file_id,media_type,sha256) values($1,$2,'Van',38.48,43.4,'mixed',2,'photo_0000000001','image/jpeg',$3)",[account,U(5),'a'.repeat(64)]);
  assert.equal((await db.query("select public.eco_is_province('Şanlıurfa') as valid")).rows[0].valid,true);
  assert.equal((await db.query("select public.eco_is_province('NotAProvince') as valid")).rows[0].valid,false);
  await assert.rejects(()=>db.query("update public.eco_profiles set city='NotAProvince' where user_id=$1",[account]),/eco_profiles_city_check/);
  await assert.rejects(()=>db.query("update public.eco_reports set city='NotAProvince' where id=$1",[report]),/eco_reports_city_check/);
  await assert.rejects(()=>db.query("update public.eco_partners set city='NotAProvince' where id=$1",[partner]),/eco_partners_city_check/);
  assert.equal((await db.query("select has_table_privilege('authenticated','public.eco_profiles','select') as private_profile,has_table_privilege('anon','public.eco_provinces','select') as private_catalog")).rows[0].private_profile,false);
  assert.equal((await db.query("select has_table_privilege('anon','public.eco_provinces','select') as permitted")).rows[0].permitted,false);
 }finally{await db.close();}
});
test('legacy atomic cleanup path accepts a formerly excluded province and profile image remains private',async()=>{
 const db=await setup();try{
  const a=U(8);await db.query("insert into auth.users values ($1)",[a]);
  await db.query("insert into public.eco_profiles(user_id,display_name,city) values($1,'Worker','Trabzon')",[a]);
  const args=[a,U(9),'Trabzon',1,['file_00000000001','file_00000000002','file_00000000003'],['image/jpeg','image/jpeg','image/jpeg']];
  const r=await db.query('select * from public.eco_create_report($1,$2,$3,$4,$5,$6)',args);
  assert.equal(r.rows[0].created,true);
  await db.query("update public.eco_profiles set avatar_drive_file_id='privatefile000001',avatar_media_type='image/jpeg',avatar_updated_at=now() where user_id=$1",[a]);
  assert.equal((await db.query('select avatar_drive_file_id from public.eco_profiles where user_id=$1',[a])).rows[0].avatar_drive_file_id,'privatefile000001');
  await assert.rejects(()=>db.query('select * from public.eco_create_report($1,$2,$3,$4,$5,$6)',[a,U(10),'InvalidProvince',1,args[4],args[5]]),/invalid_report/);
 }finally{await db.close();}
});
