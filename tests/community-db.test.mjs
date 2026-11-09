import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',C='00000000-0000-4000-8000-000000000003';
async function setup(){const db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create table public.eco_profiles(user_id uuid primary key,display_name text,city text,is_blocked boolean not null default false);
create table public.eco_ledger(user_id uuid,event_type text,halfpoints bigint,created_at timestamptz default now());
create table public.eco_reports(user_id uuid,status text,approved_count int,decided_at timestamptz);
insert into eco_profiles values('${A}','Ayşe','Adana',false),('${B}','Mehmet','İzmir',false),('${C}','Hidden','Aydın',false);`);
await db.exec(await readFile(new URL('../supabase/migrations/20261106221325_eco_community_insights.sql',import.meta.url),'utf8'));await db.exec(await readFile(new URL('../supabase/migrations/20261106221921_eco_lifetime_streak.sql',import.meta.url),'utf8'));return db;}
test('community reports, streaks and opt-in rankings count only verified earned activity',async()=>{const db=await setup();try{
 await db.query("insert into eco_reports values($1,'approved',3,now()),($1,'pending',100,now()),($1,'rejected',200,now()),($2,'approved',2,now())",[A,B]);
 await db.query("insert into eco_ledger values($1,'cleanup',15,now()),($1,'adjustment',-15,now()),($1,'voucher',-4,now()),($1,'review',2,now()-interval '1 day'),($2,'cleanup',10,now()),($3,'cleanup',999,now())",[A,B,C]);
 await db.query("insert into eco_ledger values($1,'review',2,now()-interval '10 days'),($1,'review',2,now()-interval '11 days'),($1,'review',2,now()-interval '12 days')",[A]);
 assert.equal((await db.query('select public.eco_lifetime_streak($1) v',[A])).rows[0].v,3);
 let data=(await db.query('select public.eco_community_insights($1) v',[A])).rows[0].v;
 assert.equal(data.approved_items,3);assert.equal(data.approved_reports,1);assert.equal(data.streak_days,2);assert.equal(data.opted_in,false);assert.equal(data.periods.day.items,3);assert.equal(data.periods.day.reports,1,'pending and rejected reports are not successful cleanups');assert.equal(data.periods.day.items,3,'claimed items from pending and rejected reports are excluded');
 assert.deepEqual((await db.query("select * from public.eco_community_leaderboard($1,'week','world')",[A])).rows,[]);
 await db.query('select public.eco_community_visibility($1,true)',[A]);await db.query('select public.eco_community_visibility($1,true)',[B]);
 const ranks=(await db.query("select * from public.eco_community_leaderboard($1,'month','tr')",[A])).rows;
 assert.equal(ranks.length,2);assert.equal(ranks[0].display_name,'Ayşe');assert.equal(Number(ranks[0].score_halfpoints),Number(data.periods.month.earned_halfpoints));assert.equal(ranks[0].is_me,true);
 await db.query('select public.eco_community_visibility($1,false)',[A]);assert.equal((await db.query("select * from public.eco_community_leaderboard($1,'month','world')",[A])).rows.length,1);
 await assert.rejects(()=>db.query("select * from public.eco_community_leaderboard($1,'today','world')",[A]),/invalid_input/);
 const rights=(await db.query("select has_function_privilege('authenticated','public.eco_community_insights(uuid)','execute') v")).rows[0];assert.equal(rights.v,false);
 }finally{await db.close();}});
test('assistant quota is capped per user, and blocked users cannot obtain a quota',async()=>{const db=await setup();try{
 for(let i=0;i<10;i++)assert.equal((await db.query('select public.eco_ai_claim($1) v',[A])).rows[0].v,true);
 assert.equal((await db.query('select public.eco_ai_claim($1) v',[A])).rows[0].v,false);
 await db.query('update eco_profiles set is_blocked=true where user_id=$1',[B]);await assert.rejects(()=>db.query('select public.eco_ai_claim($1)',[B]),/forbidden/);
 }finally{await db.close();}});
