import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const owner=U(1),member=U(2),friend=U(3),partner=U(4),partnerId=U(10),offer=U(11);
async function setup(){
 const db=new PGlite();
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);
 create schema extensions;
 create function extensions.gen_random_bytes(n integer) returns bytea language sql immutable as $$select decode(repeat('ab',n),'hex')$$;
 create function extensions.hmac(data bytea,key bytea,algorithm text) returns bytea language sql immutable as $$select sha256(data||key)$$;
 create function extensions.digest(data text,algorithm text) returns bytea language sql immutable as $$select sha256(convert_to(data,'utf8'))$$;`);
 for(const f of ['supabase/migrations/20261102153647_eco_foundation.sql','supabase/migrations/20261102163619_voucher_code_recovery.sql','supabase/migrations/20261102163830_user_balance.sql','supabase/migrations/20261105153559_market_groups.sql'])await db.exec(await readFile(new URL('../'+f,import.meta.url),'utf8'));
 await db.exec(`create function public.eco_create_report_geo(p_actor uuid,p_nonce uuid,p_city text,p_count integer,p_file_ids text[],p_media_types text[],p_hashes text[],p_type text,p_lat numeric,p_lng numeric,p_geo jsonb) returns table(report_id uuid,created boolean) language sql as 'select gen_random_uuid(), true';`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261108190000_cleanup_points_destination.sql',import.meta.url),'utf8'));
 for(const id of [owner,member,friend,partner])await db.query('insert into auth.users values ($1)',[id]);
 for(const id of [owner,member,partner])await db.query("insert into public.eco_profiles(user_id,display_name,city) values($1,'Test','Adana')",[id]);
 await db.query("insert into public.eco_partners(id,owner_id,name,city,status) values($1,$2,'Shop','Adana','approved')",[partnerId,partner]);
 await db.query("insert into public.eco_offers(id,partner_id,title,available,active,price_halfpoints) values($1,$2,'Bottle',2,true,5)",[offer,partnerId]);
 return db;
}

test('group credits, referrals, redemption, retries and privacy are transactional',async()=>{
 const db=await setup();try{
  await db.query("insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values($1,'adjustment',$2,20)",[member,U(100)]);
  const team=(await db.query("select public.eco_create_group($1,'Factory') as id",[owner])).rows[0].id;
  const code=(await db.query('select invite_code from public.eco_groups where id=$1',[team])).rows[0].invite_code;
  await db.query('select public.eco_join_group($1,$2)',[member,code]);
  await assert.rejects(()=>db.query('select public.eco_join_group($1,$2)',[member,code]),/already_in_group/);
  await db.query("insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values($1,'cleanup',$2,5)",[member,U(101)]);
  assert.equal(Number((await db.query('select public.eco_user_balance($1) as n',[member])).rows[0].n),20);
  assert.equal(Number((await db.query('select public.eco_group_balance($1,$2) as n',[owner,team])).rows[0].n),5);
  assert.deepEqual((await db.query('select kind,halfpoints from public.eco_notifications where user_id=$1',[member])).rows.map(x=>[x.kind,Number(x.halfpoints)]),[['group_cleanup',5]]);
  const ref=(await db.query('select public.eco_invite_code($1) as code',[owner])).rows[0].code;
  await db.query("select public.eco_register_invited_profile($1,'Friend','Adana',false,$2)",[friend,ref]);
  await db.query("insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values($1,'cleanup',$2,10),($1,'cleanup',$3,5)",[friend,U(102),U(103)]);
  assert.equal(Number((await db.query('select public.eco_group_balance($1,$2) as n',[owner,team])).rows[0].n),6);
  assert.equal(Number((await db.query("select count(*) as n from public.eco_group_ledger where event_type='referral'")).rows[0].n),1);
  assert.equal((await db.query('select kind from public.eco_notifications where user_id=$1',[owner])).rows[0].kind,'group_referral');
  await assert.rejects(()=>db.query('select * from public.eco_issue_group_voucher($1,$2,$3,$4)',[member,team,offer,U(104)]),/forbidden/);
  const issued=(await db.query('select * from public.eco_issue_group_voucher($1,$2,$3,$4)',[owner,team,offer,U(104)])).rows[0];
  assert.deepEqual((await db.query('select * from public.eco_issue_group_voucher($1,$2,$3,$4)',[owner,team,offer,U(104)])).rows[0],issued);
  assert.equal((await db.query('select public.eco_get_voucher_code($1,$2) as code',[owner,issued.voucher_id])).rows[0].code,issued.code);
  assert.equal(Number((await db.query('select public.eco_group_balance($1,$2) as n',[owner,team])).rows[0].n),1);
  await assert.rejects(()=>db.query('select * from public.eco_issue_group_voucher($1,$2,$3,$4)',[owner,team,offer,U(105)]),/insufficient_points/);
  assert.equal((await db.query('select available from public.eco_offers where id=$1',[offer])).rows[0].available,1);
  await assert.rejects(()=>db.query('select public.eco_leave_group($1)',[owner]),/owner_cannot_leave/);
  await db.query('select public.eco_leave_group($1)',[member]);
  await assert.rejects(()=>db.query('select public.eco_group_balance($1,$2)',[member,team]),/forbidden/);
  await db.query("insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values($1,'review',$2,2)",[member,U(106)]);
  assert.equal(Number((await db.query('select public.eco_user_balance($1) as n',[member])).rows[0].n),22);
  const rights=(await db.query("select has_table_privilege('authenticated','public.eco_group_ledger','select') as can_read,has_function_privilege('authenticated','public.eco_issue_group_voucher(uuid,uuid,uuid,uuid)','execute') as can_spend")).rows[0];
  assert.deepEqual(rights,{can_read:false,can_spend:false});
 }finally{await db.close();}
});


test('cleanup voting enforces eligibility, pending status and one vote per reviewer',async()=>{
 const db=await setup();try{
  await db.query("insert into public.eco_profiles(user_id,display_name,city) values($1,'Reviewer','Adana')",[friend]);
  const blocked=U(5);
  await db.query('insert into auth.users(id) values($1)',[blocked]);
  await db.query("insert into public.eco_profiles(user_id,display_name,city,is_blocked) values($1,'Blocked reviewer','Adana',true)",[blocked]);
  const addReport=async(id,actor,status='pending')=>db.query(
   "insert into public.eco_reports(id,user_id,client_nonce,city,claimed_count,status,ai_status) values($1,$2,$3,'Adana',2,$4,'unavailable')",
   [id,actor,U(Number(id.slice(-4))+300),status]);
  const pending=U(190),own=U(191),decided=U(192);
  await addReport(pending,member);
  await addReport(own,friend);
  await addReport(decided,member,'approved');
  await assert.rejects(()=>db.query("select public.eco_record_vote($1,$2,'invalid')",[friend,pending]),/invalid_vote/);
  await assert.rejects(()=>db.query("select public.eco_record_vote($1,$2,'yes')",[blocked,pending]),/forbidden/);
  await assert.rejects(()=>db.query("select public.eco_record_vote($1,$2,'yes')",[friend,own]),/vote_not_allowed/);
  await assert.rejects(()=>db.query("select public.eco_record_vote($1,$2,'yes')",[friend,decided]),/vote_not_allowed/);
  await assert.rejects(()=>db.query("select public.eco_record_vote($1,$2,'yes')",[friend,U(199)]),/vote_not_allowed/);
  await db.query("select public.eco_record_vote($1,$2,'yes')",[friend,pending]);
  await assert.rejects(()=>db.query("select public.eco_record_vote($1,$2,'no')",[friend,pending]),/duplicate key|unique constraint/i);
  assert.deepEqual((await db.query("select reviewer_id,choice from public.eco_votes where report_id=$1",[pending])).rows,
   [{reviewer_id:friend,choice:'yes'}]);
 }finally{await db.close();}
});

test('two different group purchases cannot spend the same balance',async()=>{
 const db=await setup();try{
  const team=(await db.query("select public.eco_create_group($1,'Factory') as id",[owner])).rows[0].id;
  await db.query("insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values($1,'cleanup',$2,5)",[owner,U(110)]);
  const attempts=await Promise.allSettled([U(111),U(112)].map(id=>db.query('select * from public.eco_issue_group_voucher($1,$2,$3,$4)',[owner,team,offer,id])));
  assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(attempts.filter(x=>x.status==='rejected').length,1);
  assert.equal(Number((await db.query('select public.eco_group_balance($1,$2) as n',[owner,team])).rows[0].n),0);
  assert.equal((await db.query('select available from public.eco_offers where id=$1',[offer])).rows[0].available,1);
 }finally{await db.close();}
});

test('an existing profile cannot claim a referral and an invite cannot refer its owner',async()=>{
 const db=await setup();try{
  const code=(await db.query('select public.eco_invite_code($1) as code',[owner])).rows[0].code;
  assert.equal((await db.query("select public.eco_register_invited_profile($1,'X','Adana',false,$2) as created",[member,code])).rows[0].created,false);
  assert.equal((await db.query("select public.eco_register_invited_profile($1,'X','Adana',false,$2) as created",[owner,code])).rows[0].created,false);
  assert.equal(Number((await db.query('select count(*) as n from public.eco_referrals')).rows[0].n),0);
 }finally{await db.close();}
});


test('full factory cleanup journey: moderation -> shared credit -> admin purchase -> partner redemption',async()=>{
 const db=await setup();try{
  await db.query("update public.eco_profiles set is_admin=true where user_id=$1",[owner]);
  const team=(await db.query("select public.eco_create_group($1,'Factory shift A') as id",[owner])).rows[0].id;
  const invite=(await db.query("select invite_code from public.eco_groups where id=$1",[team])).rows[0].invite_code;
  await db.query('select public.eco_join_group($1,$2)',[member,invite]);
  const report=(await db.query(
   "insert into public.eco_reports(user_id,client_nonce,city,claimed_count,ai_status) values($1,$2,'Adana',2,'unavailable') returning id",
   [member,U(150)])).rows[0].id;
  for (const [i,kind] of ['before','after','disposal'].entries())
    await db.query("insert into public.eco_report_photos(report_id,kind,drive_file_id,media_type) values($1,$2,$3,'image/jpeg')",
     [report,kind,'qa-photo-'+i+'-150']);
  assert.equal(Number((await db.query("select count(*) n from public.eco_notifications where user_id=$1",[member])).rows[0].n),0,
   'submission alone never triggers a reward');
  assert.equal(Number((await db.query("select public.eco_group_balance($1,$2) as n",[owner,team])).rows[0].n),0);
  await db.query("select public.eco_moderate_report($1,$2,'approved',1)",[owner,report]);
  assert.equal((await db.query('select approved_count,status from public.eco_reports where id=$1',[report])).rows[0].status,'approved');
  assert.equal(Number((await db.query("select public.eco_group_balance($1,$2) as n",[owner,team])).rows[0].n),5,
   'one approved item earns 2.5 TEMIZ points = 5 halfpoints');
  assert.equal(Number((await db.query("select public.eco_user_balance($1) as n",[member])).rows[0].n),0,
   'same reward cannot be spent in personal and shared wallets');
  const note=(await db.query("select kind,halfpoints,seen_at from public.eco_notifications where user_id=$1",[member])).rows;
  assert.equal(note.length,1);
  assert.equal(note[0].kind,'group_cleanup');
  assert.equal(Number(note[0].halfpoints),5);
  assert.equal(note[0].seen_at,null);
  await assert.rejects(()=>db.query("select public.eco_moderate_report($1,$2,'approved',1)",[owner,report]),/already_decided/,
   'moderating a report twice cannot grant more points');
  await assert.rejects(
   ()=>db.query('select * from public.eco_issue_group_voucher($1,$2,$3,$4)',[member,team,offer,U(151)]),/forbidden/,
   'a regular member cannot spend group points');
  const purchase=(await db.query('select * from public.eco_issue_group_voucher($1,$2,$3,$4)',
   [owner,team,offer,U(152)])).rows[0];
  assert.match(purchase.code,/^[0-9a-f]{32}$/);
  assert.deepEqual((await db.query('select * from public.eco_issue_group_voucher($1,$2,$3,$4)',
   [owner,team,offer,U(152)])).rows[0],purchase,'retry returns the same voucher');
  assert.equal(Number((await db.query("select public.eco_group_balance($1,$2) as n",[owner,team])).rows[0].n),0);
  assert.equal(Number((await db.query("select available from public.eco_offers where id=$1",[offer])).rows[0].available),1);
  assert.equal((await db.query('select funding_group_id from public.eco_vouchers where id=$1',
   [purchase.voucher_id])).rows[0].funding_group_id,team);
  const recovered=(await db.query('select public.eco_get_voucher_code($1,$2) as code',[owner,purchase.voucher_id])).rows[0].code;
  assert.equal(recovered,purchase.code);
  await assert.rejects(()=>db.query("select public.eco_redeem_voucher($1,encode(extensions.digest($2,'sha256'),'hex'))",
   [member,purchase.code]),/forbidden/,'a group member cannot redeem a partner voucher');
  const redeemed=(await db.query("select public.eco_redeem_voucher($1,encode(extensions.digest($2,'sha256'),'hex')) as id",
   [partner,purchase.code])).rows[0].id;
  assert.equal(redeemed,purchase.voucher_id);
  assert.equal((await db.query('select status from public.eco_vouchers where id=$1',[purchase.voucher_id])).rows[0].status,'redeemed');
  await assert.rejects(()=>db.query("select public.eco_redeem_voucher($1,encode(extensions.digest($2,'sha256'),'hex'))",
   [partner,purchase.code]),/voucher_unavailable/,'voucher can be redeemed only once');
 }finally{await db.close();}
});

test('moderation credits personal and group destinations independently with matching notifications',async()=>{
 const db=await setup();try{
  await db.query("update public.eco_profiles set is_admin=true where user_id=$1",[owner]);
  const team=(await db.query("select public.eco_create_group($1,'Factory') as id",[owner])).rows[0].id;
  const invite=(await db.query("select invite_code from public.eco_groups where id=$1",[team])).rows[0].invite_code;
  await db.query('select public.eco_join_group($1,$2)',[member,invite]);
  const addReport=async(id,nonce,destination,groupId,photoSuffix)=>{
   await db.query(
    "insert into public.eco_reports(id,user_id,client_nonce,city,claimed_count,ai_status,points_destination,points_group_id) values($1,$2,$3,'Adana',2,'unavailable',$4,$5)",
    [id,member,nonce,destination,groupId]);
   for(const [i,kind] of ['before','after','disposal'].entries())
    await db.query("insert into public.eco_report_photos(report_id,kind,drive_file_id,media_type) values($1,$2,$3,'image/jpeg')",
     [id,kind,`qa-${photoSuffix}-${i}`]);
  };
  const personalReport=U(160),groupReport=U(161);
  await addReport(personalReport,U(162),'personal',null,'personal');
  await addReport(groupReport,U(163),'group',team,'group');
  assert.equal(Number((await db.query('select public.eco_user_balance($1) as n',[member])).rows[0].n),0,
   'pending personal and group reports grant no points');
  assert.equal(Number((await db.query('select public.eco_group_balance($1,$2) as n',[owner,team])).rows[0].n),0);
  await db.query("select public.eco_moderate_report($1,$2,'approved',1)",[owner,personalReport]);
  assert.equal(Number((await db.query('select public.eco_user_balance($1) as n',[member])).rows[0].n),5,
   'approved personal report credits the member personal balance');
  assert.equal(Number((await db.query('select public.eco_group_balance($1,$2) as n',[owner,team])).rows[0].n),0,
   'personal reward does not leak into the group balance');
  await db.query("select public.eco_moderate_report($1,$2,'approved',1)",[owner,groupReport]);
  assert.equal(Number((await db.query('select public.eco_user_balance($1) as n',[member])).rows[0].n),5,
   'group reward does not change the personal balance');
  assert.equal(Number((await db.query('select public.eco_group_balance($1,$2) as n',[owner,team])).rows[0].n),5,
   'approved group report credits only the selected group');
  const notices=(await db.query('select kind,halfpoints,seen_at from public.eco_notifications where user_id=$1 order by kind',[member])).rows;
  assert.deepEqual(notices.map(n=>[n.kind,Number(n.halfpoints),n.seen_at]),[
   ['cleanup',5,null],['group_cleanup',5,null]
  ],'each destination produces its matching unseen notification');
  assert.equal(Number((await db.query("select count(*) as n from public.eco_ledger where user_id=$1 and event_type='cleanup'",[member])).rows[0].n),2);
  assert.equal(Number((await db.query("select count(*) as n from public.eco_group_ledger where group_id=$1 and event_type='cleanup'",[team])).rows[0].n),1);
  await assert.rejects(()=>db.query("select public.eco_moderate_report($1,$2,'approved',1)",[owner,personalReport]),/already_decided/);
  await assert.rejects(()=>db.query("select public.eco_moderate_report($1,$2,'approved',1)",[owner,groupReport]),/already_decided/);
  assert.equal(Number((await db.query('select public.eco_user_balance($1) as n',[member])).rows[0].n),5,
   'retrying moderation cannot duplicate personal rewards');
  assert.equal(Number((await db.query('select public.eco_group_balance($1,$2) as n',[owner,team])).rows[0].n),5,
   'retrying moderation cannot duplicate group rewards');
 }finally{await db.close();}
});

test('cleanup points respect the destination selected when the report was submitted',async()=>{
 const db=await setup();try{
  const team=(await db.query("select public.eco_create_group($1,'Factory') as id",[owner])).rows[0].id;
  await db.query("insert into public.eco_reports(id,user_id,client_nonce,city,claimed_count,ai_status,points_destination) values($1,$2,$3,'Adana',2,'unavailable','personal')",[U(150),owner,U(151)]);
  await db.query("insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values($1,'cleanup',$2,10)",[owner,U(150)]);
  assert.equal(Number((await db.query('select public.eco_user_balance($1) as n',[owner])).rows[0].n),10);
  assert.equal(Number((await db.query('select public.eco_group_balance($1,$2) as n',[owner,team])).rows[0].n),0);
  await db.query("insert into public.eco_reports(id,user_id,client_nonce,city,claimed_count,ai_status,points_destination,points_group_id) values($1,$2,$3,'Adana',2,'unavailable','group',$4)",[U(152),owner,U(153),team]);
  await db.query("insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values($1,'cleanup',$2,6)",[owner,U(152)]);
  assert.equal(Number((await db.query('select public.eco_user_balance($1) as n',[owner])).rows[0].n),10);
  assert.equal(Number((await db.query('select public.eco_group_balance($1,$2) as n',[owner,team])).rows[0].n),6);
  await db.query("insert into public.eco_reports(id,user_id,client_nonce,city,claimed_count,ai_status) values($1,$2,$3,'Adana',2,'unavailable')",[U(154),owner,U(155)]);
  await db.query("insert into public.eco_ledger(user_id,event_type,source_id,halfpoints) values($1,'cleanup',$2,4)",[owner,U(154)]);
  assert.equal(Number((await db.query('select public.eco_group_balance($1,$2) as n',[owner,team])).rows[0].n),10);
  assert.deepEqual((await db.query('select kind,halfpoints from public.eco_notifications where user_id=$1 order by created_at,id',[owner])).rows.map(x=>[x.kind,Number(x.halfpoints)]).sort((a,b)=>a[0].localeCompare(b[0])||a[1]-b[1]),[['cleanup',10],['group_cleanup',4],['group_cleanup',6]]);
 }finally{await db.close();}
});


test('rejecting personal and group cleanup reports grants no points or reward notifications',async()=>{
 const db=await setup();try{
  await db.query("update public.eco_profiles set is_admin=true where user_id=$1",[owner]);
  const team=(await db.query("select public.eco_create_group($1,'Factory') as id",[owner])).rows[0].id;
  const invite=(await db.query("select invite_code from public.eco_groups where id=$1",[team])).rows[0].invite_code;
  await db.query('select public.eco_join_group($1,$2)',[member,invite]);
  const addReport=async(id,nonce,destination,groupId,suffix)=>{
   await db.query(
    "insert into public.eco_reports(id,user_id,client_nonce,city,claimed_count,ai_status,points_destination,points_group_id) values($1,$2,$3,'Adana',3,'unavailable',$4,$5)",
    [id,member,nonce,destination,groupId]);
   for(const [i,kind] of ['before','after','disposal'].entries())
    await db.query("insert into public.eco_report_photos(report_id,kind,drive_file_id,media_type) values($1,$2,$3,'image/jpeg')",
     [id,kind,`qa-rejected-${suffix}-${i}`]);
  };
  const personalReport=U(170),groupReport=U(171);
  await addReport(personalReport,U(172),'personal',null,'personal');
  await addReport(groupReport,U(173),'group',team,'group');
  await db.query("select public.eco_moderate_report($1,$2,'rejected',3)",[owner,personalReport]);
  await db.query("select public.eco_moderate_report($1,$2,'rejected',3)",[owner,groupReport]);
  for(const report of [personalReport,groupReport]){
   const row=(await db.query('select status,approved_count from public.eco_reports where id=$1',[report])).rows[0];
   assert.equal(row.status,'rejected','rejected report must retain the rejected status');
   assert.equal(row.approved_count,0,'rejection forces the approved item count to zero');
  }
  assert.equal(Number((await db.query('select public.eco_user_balance($1) as n',[member])).rows[0].n),0,
   'rejected personal and group reports must not credit the personal wallet');
  assert.equal(Number((await db.query('select public.eco_group_balance($1,$2) as n',[owner,team])).rows[0].n),0,
   'rejected reports must not credit the group wallet');
  assert.equal(Number((await db.query("select count(*) as n from public.eco_ledger where user_id=$1 and event_type='cleanup'",[member])).rows[0].n),0);
  assert.equal(Number((await db.query("select count(*) as n from public.eco_group_ledger where group_id=$1 and event_type='cleanup'",[team])).rows[0].n),0);
  assert.equal(Number((await db.query("select count(*) as n from public.eco_notifications where user_id=$1 and kind in ('cleanup','group_cleanup')",[member])).rows[0].n),0,
   'rejection must not create a cleanup reward notification');
  await assert.rejects(()=>db.query("select public.eco_moderate_report($1,$2,'rejected',3)",[owner,personalReport]),/already_decided/);
  await assert.rejects(()=>db.query("select public.eco_moderate_report($1,$2,'approved',3)",[owner,groupReport]),/already_decided/,
   'a rejected report cannot later be approved');
  assert.equal(Number((await db.query('select public.eco_user_balance($1) as n',[member])).rows[0].n),0,
   'retrying or changing the decision cannot create personal points');
  assert.equal(Number((await db.query('select public.eco_group_balance($1,$2) as n',[owner,team])).rows[0].n),0,
   'retrying or changing the decision cannot create group points');
  assert.equal(Number((await db.query('select count(*) as n from public.eco_notifications where user_id=$1',[member])).rows[0].n),0);
 }finally{await db.close();}
});


test('moderation rejects unauthorized actors, invalid counts and incomplete evidence without changing reports',async()=>{
 const db=await setup();try{
  const admin=owner,reporter=member,nonAdmin=friend;
  await db.query("update public.eco_profiles set is_admin=true where user_id=$1",[admin]);
  await db.query("insert into public.eco_profiles(user_id,display_name,city) values($1,'Member','Adana')",[nonAdmin]);
  const complete=U(193),incomplete=U(194);
  for(const [id,nonce] of [[complete,U(195)],[incomplete,U(196)]]) await db.query("insert into public.eco_reports(id,user_id,client_nonce,city,claimed_count,ai_status) values($1,$2,$3,'Adana',2,'unavailable')",[id,reporter,nonce]);
  for(const [i,kind] of ['before','after','disposal'].entries()) await db.query("insert into public.eco_report_photos(report_id,kind,drive_file_id,media_type) values($1,$2,$3,'image/jpeg')",[complete,kind,'qa-mod-guard-'+i]);
  await assert.rejects(()=>db.query("select public.eco_moderate_report($1,$2,'approved',1)",[nonAdmin,complete]),/forbidden/);
  await assert.rejects(()=>db.query("select public.eco_moderate_report($1,$2,'approved',1)",[U(198),complete]),/forbidden/);
  await assert.rejects(()=>db.query("select public.eco_moderate_report($1,$2,'unknown',1)",[admin,complete]),/invalid_verdict/);
  for(const count of [-1,3]) await assert.rejects(()=>db.query("select public.eco_moderate_report($1,$2,'approved',$3)",[admin,complete,count]),/invalid_count/);
  await assert.rejects(()=>db.query("select public.eco_moderate_report($1,$2,'approved',1)",[admin,incomplete]),/incomplete_photos/);
  for(const id of [complete,incomplete]){const row=(await db.query("select status,approved_count,decided_at from public.eco_reports where id=$1",[id])).rows[0];assert.equal(row.status,'pending');assert.equal(row.approved_count,null);assert.equal(row.decided_at,null);}
  assert.equal(Number((await db.query("select count(*) n from public.eco_ledger where event_type='cleanup'")).rows[0].n),0);
 }finally{await db.close();}
});

test('moderation rewards only reviewers whose votes match the final decision',async()=>{
 const db=await setup();try{
  await db.query("update public.eco_profiles set is_admin=true where user_id=$1",[owner]);
  await db.query("insert into public.eco_profiles(user_id,display_name,city) values($1,'Reviewer','Adana')",[friend]);
  const blocked=U(5);
  await db.query('insert into auth.users(id) values($1)',[blocked]);
  await db.query("insert into public.eco_profiles(user_id,display_name,city,is_blocked) values($1,'Blocked reviewer','Adana',true)",[blocked]);
  const addReport=async(id,nonce,suffix)=>{
   await db.query(
    "insert into public.eco_reports(id,user_id,client_nonce,city,claimed_count,ai_status) values($1,$2,$3,'Adana',2,'unavailable')",
    [id,member,nonce]);
   for(const [i,kind] of ['before','after','disposal'].entries())
    await db.query("insert into public.eco_report_photos(report_id,kind,drive_file_id,media_type) values($1,$2,$3,'image/jpeg')",
     [id,kind,`qa-review-${suffix}-${i}`]);
  };
  const approved=U(180),rejected=U(181);
  await addReport(approved,U(182),'approved');
  await addReport(rejected,U(183),'rejected');
  await db.query("insert into public.eco_votes(report_id,reviewer_id,choice) values($1,$2,'yes'),($1,$3,'no'),($1,$4,'yes')",
   [approved,friend,owner,blocked]);
  await db.query("insert into public.eco_votes(report_id,reviewer_id,choice) values($1,$2,'no'),($1,$3,'yes')",
   [rejected,friend,owner]);
  await db.query("select public.eco_moderate_report($1,$2,'approved',1)",[owner,approved]);
  await db.query("select public.eco_moderate_report($1,$2,'rejected',2)",[owner,rejected]);
  const rewarded=(await db.query(
   "select l.user_id,v.report_id as source_id,l.halfpoints from public.eco_ledger l join public.eco_votes v on v.id=l.source_id where l.event_type='review' order by v.report_id,l.user_id")).rows;
  assert.deepEqual(rewarded.map(x=>[x.user_id,x.source_id,Number(x.halfpoints)]),[
   [friend,approved,2],
   [friend,rejected,2]
  ].sort((a,b)=>a[1].localeCompare(b[1])||a[0].localeCompare(b[0])),
   'matching yes votes earn review points on approval, matching no votes earn them on rejection, and dissenting or blocked reviewers earn none');
  assert.equal(Number((await db.query("select count(*) n from public.eco_ledger where event_type='review' and user_id=$1",[blocked])).rows[0].n),0,
   'blocked reviewers never receive review points');
  assert.equal(Number((await db.query("select count(*) n from public.eco_ledger where event_type='review' and user_id=$1",[member])).rows[0].n),0,
   'the report owner receives no review points unless they actually reviewed another report');
 }finally{await db.close();}
});
