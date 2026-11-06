const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function createInsights(config,http=fetch){
 const base=config.SUPABASE_URL,key=config.SUPABASE_SERVICE_ROLE_KEY;
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base||'')||!key)throw Error('server_not_configured');
 return async req=>{
  try{
   const authorization=req.headers.get('Authorization')||'';
   if(!/^Bearer [A-Za-z0-9._-]+$/.test(authorization))return json({error:'not_signed_in'},401);
   const auth=await http(`${base}/auth/v1/user`,{headers:{apikey:key,Authorization:authorization},redirect:'manual',signal:AbortSignal.timeout(10000)});
   if(!auth.ok)return json({error:'not_signed_in'},401);
   const actor=await auth.json();if(!uuid.test(actor.id||'')||!actor.email_confirmed_at)return json({error:'not_signed_in'},401);
   const path=new URL(req.url).pathname.replace(/^.*\/eco-insights(?=\/|$)/,'');
   let name,params;
   if(req.method==='GET'&&path==='/insights'){name='eco_community_insights';params={p_actor:actor.id};}
   else if(req.method==='GET'&&/^\/ranking-(week|month)-(world|tr)$/.test(path)){
    const [,period,scope]=path.match(/^\/ranking-(week|month)-(world|tr)$/);name='eco_community_leaderboard';params={p_actor:actor.id,p_period:period,p_scope:scope};
   } else if(req.method==='POST'&&path==='/ranking-visibility'){
    if(!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type')||''))return json({error:'invalid_input'},400);
    const raw=await req.text();if(raw.length>1000)return json({error:'invalid_input'},400);
    const body=JSON.parse(raw);if(typeof body.visible!=='boolean')return json({error:'invalid_input'},400);
    name='eco_community_visibility';params={p_actor:actor.id,p_visible:body.visible};
   } else if(req.method==='POST'&&path==='/ai-claim'){name='eco_ai_claim';params={p_actor:actor.id};}
   else return json({error:'not_found'},404);
   const result=await http(`${base}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify(params),redirect:'manual',signal:AbortSignal.timeout(12000)});
   if(!result.ok){let detail={};try{detail=await result.json();}catch{}return json({error:detail.message==='forbidden'?'forbidden':'service_unavailable'},detail.message==='forbidden'?403:503);}
   const value=await result.json();if(name==='eco_ai_claim'&&value!==true)return json({error:'daily_limit'},429);
   if(name==='eco_community_insights'){const streak=await http(`${base}/rest/v1/rpc/eco_lifetime_streak`,{method:'POST',headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({p_actor:actor.id}),redirect:'manual',signal:AbortSignal.timeout(12000)});if(!streak.ok)return json({error:'service_unavailable'},503);const best=await streak.json();if(!Number.isSafeInteger(best))return json({error:'service_unavailable'},503);return json({insights:{...value,best_streak_days:best}});}
   return json(name==='eco_community_leaderboard'?{ranking:value}:name==='eco_community_visibility'?{visible:value}:{ok:true});
  }catch{return json({error:'service_unavailable'},503);}
 };
}
