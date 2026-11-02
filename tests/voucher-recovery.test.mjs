import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const USER='00000000-0000-4000-8000-000000000002';
const PARTNER='00000000-0000-4000-8000-000000000003';
const PARTNER_ID='00000000-0000-4000-8000-000000000020';
const OFFER='00000000-0000-4000-8000-000000000030';
const REQ='00000000-0000-4000-8000-000000000040';
const REQ2='00000000-0000-4000-8000-000000000041';

test('voucher codes survive retries and key rotation; unauthorized recovery is rejected',async()=>{
 const db=new PGlite();
 try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);
   create schema extensions;
   -- Test-only deterministic substitutes; the hosted database uses pgcrypto.
   create function extensions.gen_random_bytes(n integer) returns bytea language sql immutable as $$select decode(repeat('ab',n),'hex')$$;
   create function extensions.hmac(data bytea,key bytea,algorithm text) returns bytea language sql immutable as $$select sha256(data||key)$$;
   create function extensions.digest(data text,algorithm text) returns bytea language sql immutable as $$select sha256(convert_to(data,'utf8'))$$;`);
  await db.exec(await readFile(new URL('../supabase/migrations/20261102153647_eco_foundation.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261102163619_voucher_code_recovery.sql',import.meta.url),'utf8'));
  for(const id of [USER,PARTNER]){await db.query('insert into auth.users values ($1)',[id]);await db.query("insert into public.eco_profiles(user_id,display_name,city) values($1,'Test','Adana')",[id]);}
  await db.query("insert into public.eco_partners(id,owner_id,name,city,status) values($1,$2,'Test','Adana','approved')",[PARTNER_ID,PARTNER]);
  await db.query("insert into public.eco_offers(id,partner_id,title,available,active) values($1,$2,'Test',2,true)",[OFFER,PARTNER_ID]);
  await db.query("insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values($1,'adjustment',gen_random_uuid(),4000)",[USER]);
  const first=(await db.query('select * from public.eco_issue_voucher_managed($1,$2,$3)',[USER,OFFER,REQ])).rows[0];
  const retry=(await db.query('select * from public.eco_issue_voucher_managed($1,$2,$3)',[USER,OFFER,REQ])).rows[0];
  assert.deepEqual(retry,first);assert.match(first.code,/^[0-9a-f]{32}$/);
  assert.equal(Number((await db.query('select sum(halfpoints) as balance from public.eco_ledger where user_id=$1',[USER])).rows[0].balance),2000);
  assert.equal((await db.query('select public.eco_get_voucher_code($1,$2) as code',[USER,first.voucher_id])).rows[0].code,first.code);
  await assert.rejects(()=>db.query('select public.eco_get_voucher_code($1,$2)',[PARTNER,first.voucher_id]),/voucher_unavailable/);
  await db.exec("update eco_private.voucher_signing_keys set active=false; insert into eco_private.voucher_signing_keys(version,secret,active) values(2,decode(repeat('cd',32),'hex'),true)");
  assert.equal((await db.query('select public.eco_get_voucher_code($1,$2) as code',[USER,first.voucher_id])).rows[0].code,first.code);
  assert.equal((await db.query('select * from public.eco_issue_voucher_managed($1,$2,$3)',[USER,OFFER,REQ])).rows[0].code,first.code);
  const second=(await db.query('select * from public.eco_issue_voucher_managed($1,$2,$3)',[USER,OFFER,REQ2])).rows[0];
  assert.notEqual(second.code,first.code);
  const digest=(await db.query("select encode(extensions.digest($1,'sha256'),'hex') as digest",[first.code])).rows[0].digest;
  await db.query('select public.eco_redeem_voucher($1,$2)',[PARTNER,digest]);
  await assert.rejects(()=>db.query('select public.eco_redeem_voucher($1,$2)',[PARTNER,digest]),/voucher_unavailable/);
  const rights=await db.query("select has_schema_privilege('authenticated','eco_private','usage') as user_schema,has_function_privilege('authenticated','public.eco_get_voucher_code(uuid,uuid)','execute') as user_function");
  assert.deepEqual(rights.rows[0],{user_schema:false,user_function:false});
 } finally { await db.close(); }
});
