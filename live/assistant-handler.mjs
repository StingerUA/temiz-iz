// The AI helper is reachable only through a Cloudflare service binding. The
// helper verifies the Supabase JWT and enforces a database-backed daily quota.
export async function handleAssistant(request,env={},headers={}) {
 const url=new URL(request.url);
 const enabled=env.TEMIZ_AI_ENABLED==='true'&&typeof env.TEMIZ_AI_HELPER?.fetch==='function';
 const json=(body,status=200)=>Response.json(body,{status,headers:{...headers,'Cache-Control':'no-store'}});
 if(url.pathname==='/api/assistant-status'&&request.method==='GET')return json({available:enabled});
 if(url.pathname!=='/api/assistant')return null;
 if(request.method!=='POST'||request.headers.get('Origin')!==url.origin)return json({error:'origin_denied'},403);
 if(!enabled)return json({error:'ai_unavailable'},503);
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||'')||!request.body)return json({error:'invalid_input'},400);
 let bytes=0;const reader=request.body.getReader(),parts=[];
 for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.length;if(bytes>4096){await reader.cancel();return json({error:'invalid_input'},400);}parts.push(value);}
 let data;try{const merged=new Uint8Array(bytes);let i=0;for(const p of parts){merged.set(p,i);i+=p.length;}data=JSON.parse(new TextDecoder().decode(merged));}catch{return json({error:'invalid_input'},400);}
 if(typeof data.message!=='string'||!data.message.trim()||data.message.length>500||!['tr','ru','en'].includes(data.language)||!['chat','image'].includes(data.mode||'chat')||(data.mode==='image'&&!['forest','ocean','planet'].includes(data.message)))return json({error:'invalid_input'},400);
 const token=(request.headers.get('Cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('__Host-ti_access='))?.slice(17);
 if(!token||token.length>8192||!/^[A-Za-z0-9._-]+$/.test(token))return json({error:'not_signed_in'},401);
 try {
  const result=await env.TEMIZ_AI_HELPER.fetch('https://temiz-ai.internal/',{method:'POST',headers:{'Content-Type':'application/json',apikey:env.TEMIZ_SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+token},body:JSON.stringify({message:data.message.trim(),language:data.language,mode:data.mode||'chat'}),signal:AbortSignal.timeout(60000)});
  if(!result.ok)return json({error:result.status===429?'daily_limit':result.status===401?'not_signed_in':'ai_unavailable'},result.status===429?429:result.status===401?401:503);
  const answer=await result.json();
  if(data.mode==='image')return typeof answer?.image==='string'&&answer.image.length<=4000000?json({image:answer.image}):json({error:'ai_unavailable'},503);
  return typeof answer?.answer==='string'?json({answer:answer.answer.slice(0,3000)}):json({error:'ai_unavailable'},503);
 }catch{return json({error:'ai_unavailable'},503);}
}
