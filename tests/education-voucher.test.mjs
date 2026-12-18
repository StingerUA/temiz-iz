// Applies every real migration in order, then follows education points to a redeemed voucher.
import test from 'node:test';import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {content} from '../education/build.mjs';
const dir=new URL('../supabase/migrations/',import.meta.url),id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
test('education points buy and redeem a voucher on the full schema, beside cleanup points',async()=>{
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create schema extensions;grant usage on schema extensions,public to service_role;
  create function extensions.gen_random_bytes(n integer) returns bytea language sql as $$select decode(repeat('ab',n),'hex')$$;
  create function extensions.hmac(data bytea,key bytea,algorithm text) returns bytea language sql as $$select sha256(data||key)$$;
  create function extensions.digest(data text,algorithm text) returns bytea language sql as $$select sha256(convert_to(data,'UTF8'))$$;`);
 for(const f of (await readdir(dir)).filter(f=>f.endsWith('.sql')).sort())try{await db.exec(await readFile(new URL(f,dir),'utf8'));}catch(e){throw Error(f+': '+e.message);}
 const one=async q=>Object.values((await db.query(q)).rows[0])[0];
 await db.exec(`insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,3) n;
  insert into eco_profiles(user_id,display_name,city,is_admin) values('${id(1)}','Öğrenci','Adana',false),('${id(2)}','Yönetici','Adana',true),('${id(3)}','İşletme','Adana',false);
  insert into eco_partners(id,owner_id,name,city,status) values('${id(10)}','${id(3)}','Dükkan','Adana','approved');
  insert into eco_offers(id,partner_id,title,price_halfpoints,available,active) values('${id(11)}','${id(10)}','Matara',100,2,true);set role service_role;`);
 await db.query('select eco_edu_seed($1::jsonb)',[JSON.stringify(content())]);
 const m=await one(`select id from eco_edu_modules order by position limit 1`);
 for(const {id:l} of (await db.query(`select id from eco_edu_lessons where module_id='${m}' and published order by position`)).rows){
  await db.query(`select eco_edu_lesson('${id(1)}','${l}')`);await db.exec(`update eco_edu_progress set opened_at=now()-interval '1 minute'`);}
 for(const q of (await db.query(`select id,kind,data from eco_edu_questions where module_id='${m}'`)).rows)
  assert.equal((await one(`select eco_edu_answer('${id(1)}','${q.id}','${JSON.stringify(q.kind==='match'?q.data.pairs.map(p=>p[1]):q.data.correct).replaceAll("'","''")}'::jsonb)`)).correct,true);
 for(const {id:l} of (await db.query(`select id from eco_edu_lessons where module_id='${m}' and published`)).rows)await db.query(`select eco_edu_finish_lesson('${id(1)}','${l}')`);
 await db.query(`select eco_edu_finish_module('${id(1)}','${m}')`);
 assert.equal(Number(await one(`select eco_user_balance('${id(1)}')`)),120);
 const v=(await db.query(`select * from eco_issue_voucher_managed('${id(1)}','${id(11)}','${id(20)}')`)).rows[0];
 assert.equal(Number(await one(`select eco_user_balance('${id(1)}')`)),20);
 await assert.rejects(()=>db.query(`select * from eco_issue_voucher_managed('${id(1)}','${id(11)}','${id(21)}')`),/insufficient_points/);
 const digest=createHash('sha256').update(v.code).digest('hex');
 await db.query(`select eco_redeem_voucher('${id(3)}','${digest}')`);assert.equal(await one(`select status from eco_vouchers where id='${v.voucher_id}'`),'redeemed');
 await assert.rejects(()=>db.query(`select eco_redeem_voucher('${id(3)}','${digest}')`),/voucher_unavailable/);
 assert.equal((await one(`select eco_community_insights('${id(1)}')`)).periods.day.earned_halfpoints,0,'the cleanup leaderboard stays about cleanups');
});
