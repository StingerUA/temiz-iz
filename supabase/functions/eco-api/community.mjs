// Community endpoints. Authentication and database access are supplied by eco-api/api.mjs.
// The actor is always derived from Supabase Auth, never from request JSON.
export async function handleCommunityRoute({path,req,actor,activeProfile,db,rpc,readJson,str,requireUuid,fail,json}) {
 if(req.method==='GET' && path==='/group') {
   await activeProfile(actor.id);
   return json({group:await rpc('eco_group_snapshot',{p_actor:actor.id})});
 }
 if(req.method==='POST' && path==='/group/create') {
   await activeProfile(actor.id);
   const data=await readJson(req);
   const name=str(data.name,100);
   if(name.length<3 || !['Adana','Aydın','İzmir'].includes(data.city)) fail('invalid_group');
   await rpc('eco_create_group',{p_actor:actor.id,p_name:name,p_city:data.city});
   return json({group:await rpc('eco_group_snapshot',{p_actor:actor.id})},201);
 }
 if(req.method==='POST' && path==='/group/join') {
   await activeProfile(actor.id);
   const data=await readJson(req);
   if(typeof data.code!=='string' || !/^[0-9a-f]{20}$/i.test(data.code)) fail('invalid_group_code');
   await rpc('eco_join_group',{p_actor:actor.id,p_code:data.code});
   return json({group:await rpc('eco_group_snapshot',{p_actor:actor.id})});
 }
 if(req.method==='POST' && path==='/group/leave') {
   await activeProfile(actor.id);
   await rpc('eco_leave_group',{p_actor:actor.id});
   return json({ok:true});
 }
 if(req.method==='POST' && path==='/group/buy') {
   await activeProfile(actor.id);
   const data=await readJson(req);
   const group=requireUuid(data.group_id),offer=requireUuid(data.offer_id),requestId=requireUuid(data.request_id);
   const rows=await rpc('eco_issue_group_voucher',{p_actor:actor.id,p_group:group,p_offer:offer,p_request:requestId});
   const issued=Array.isArray(rows)?rows[0]:null;
   if(!issued || !/^[0-9a-f-]{36}$/i.test(issued.voucher_id||'') || !/^[0-9a-f]{32}$/i.test(issued.code||'')) fail('request_failed',503);
   return json({voucher_id:issued.voucher_id,code:issued.code});
 }
 if(req.method==='GET' && path==='/referral') {
   await activeProfile(actor.id);
   const profiles=await db('eco_profiles',{params:{select:'referral_code',user_id:`eq.${actor.id}`,limit:'1'}});
   const referrals=await db('eco_referrals',{params:{select:'rewarded_at',referrer_user_id:`eq.${actor.id}`,limit:'1000'}});
   const rows=Array.isArray(referrals)?referrals:[];
   return json({code:profiles?.[0]?.referral_code||null,invited:rows.length,rewarded:rows.filter(r=>r.rewarded_at).length});
 }
 if(req.method==='POST' && path==='/referral/apply') {
   await activeProfile(actor.id);
   const data=await readJson(req);
   if(typeof data.code!=='string'|| !/^[0-9a-f]{12}$/i.test(data.code)) fail('invalid_referral_code');
   await rpc('eco_apply_referral',{p_actor:actor.id,p_code:data.code});
   return json({ok:true});
 }
 if(req.method==='GET' && path==='/awards') {
   await activeProfile(actor.id);
   const rows=await db('eco_award_events',{params:{select:'id,event_type,source_id,halfpoints,group_id,created_at',user_id:`eq.${actor.id}`,order:'created_at.desc',limit:'50'}});
   return json({awards:rows||[]});
 }
 return null;
}
