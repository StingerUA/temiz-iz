import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
const N='00000000-0000-4000-8000-000000000011',M='00000000-0000-4000-8000-000000000012';
const H=c=>c.repeat(64), fix={latitude:37,longitude:35,accuracy:12,timestamp:1700000000000};
const geo=n=>({selected:{latitude:37,longitude:35},origin:fix,photos:Array.from({length:n},()=>({...fix,capturedAt:fix.timestamp}))});
async function database(){
 const db=new PGlite();
 await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);');
 for(const file of ['20261102153647_eco_foundation.sql','20261102163242_atomic_report_submission.sql','20261104223757_photo_fingerprints.sql','20261105013308_litter_spots.sql'])
  await db.exec(await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'));
 const migration=await readFile(new URL('../supabase/migrations/20261105105533_geo_location.sql',import.meta.url),'utf8');
 try{await db.exec(migration);}catch(error){console.error('Location migration failed:',error.message,'position:',error.position,'where:',error.where);throw error;}
 await db.query('insert into auth.users values ($1),($2)',[A,B]);
 await db.query("insert into public.eco_profiles(user_id,display_name,city,is_admin) values ($1,'A','Adana',false),($2,'B','Adana',true)",[A,B]);
 return db;
}
test('cleanup stores location and type atomically, with safe retries and private evidence',async()=>{
 const db=await database();try{
  const args=[A,N,'Adana',2,['file_id_0000001','file_id_0000002','file_id_0000003'],['image/jpeg','image/jpeg','image/jpeg'],[H('a'),H('b'),H('c')],'plastic',37,35,JSON.stringify(geo(3))];
  const q='select * from public.eco_create_report_geo($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)';
  const one=(await db.query(q,args)).rows[0];assert.equal(one.created,true);
  const row=(await db.query('select waste_type,latitude,longitude,geo_evidence from public.eco_reports where id=$1',[one.report_id])).rows[0];
  assert.equal(row.waste_type,'plastic');assert.equal(Number(row.latitude),37);assert.equal(row.geo_evidence.photos.length,3);
  const again=(await db.query(q,args)).rows[0];assert.equal(again.created,false);assert.equal(again.report_id,one.report_id);
  const changed=[...args];changed[7]='glass';await assert.rejects(()=>db.query(q,changed),/idempotency_conflict/);
  const other=[...args];other[0]=B;other[1]=M;other[4]=['other_file_001','other_file_002','other_file_003'];await assert.rejects(()=>db.query(q,other),/duplicate_photo/);
  assert.equal(Number((await db.query('select count(*) as n from public.eco_reports')).rows[0].n),1);
  const perm=(await db.query("select has_table_privilege('authenticated','public.eco_reports','select') as read_table,has_function_privilege('authenticated','public.eco_create_report_geo(uuid,uuid,text,integer,text[],text[],text[],text,numeric,numeric,jsonb)','execute') as run_rpc")).rows[0];
  assert.deepEqual(perm,{read_table:false,run_rpc:false});
 }finally{await db.close();}
});
test('map spot stores capture location and rejects changed retry',async()=>{
 const db=await database();try{
  const args=[A,N,'Adana',37,35,'mixed',1,'drive-file-id','image/jpeg',H('d'),JSON.stringify(geo(1))];
  const q='select * from public.eco_create_litter_spot_geo($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)';
  const first=(await db.query(q,args)).rows[0];assert.equal(first.created,true);
  assert.equal((await db.query(q,args)).rows[0].created,false);
  const changed=[...args];changed[10]=JSON.stringify({...geo(1),origin:{...fix,accuracy:30}});await assert.rejects(()=>db.query(q,changed),/idempotency_conflict/);
  assert.equal((await db.query('select geo_evidence from public.eco_litter_spots where id=$1',[first.spot_id])).rows[0].geo_evidence.photos.length,1);
 }finally{await db.close();}
});
