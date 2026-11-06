import {createGateway} from './gateway.mjs';

export const siteHeaders = {
  'X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow',
  'Referrer-Policy':'no-referrer',
};

// Sites enforces the owner's private access policy before this Worker runs.
// Application sessions and financial authorization remain in the existing API.
export function createSiteHandler({html,assets},http=fetch) {
  return async function handle(request,env={}) {
    const url=new URL(request.url);
    if(url.pathname.startsWith('/api/')||url.pathname==='/auth/callback') {
      try {
        const gateway=createGateway({
          SUPABASE_URL:'https://uqgeyeqoyoopikhjtgxi.supabase.co',
          SUPABASE_PUBLISHABLE_KEY:env.TEMIZ_SUPABASE_PUBLISHABLE_KEY,
        },http);
        if(url.pathname==='/api/assistant-status'&&request.method==='GET')return Response.json({available:env.TEMIZ_AI_ENABLED==='true'},{headers:{...siteHeaders,'Cache-Control':'no-store'}});
        if(url.pathname==='/api/assistant'){
          if(request.method!=='POST'||request.headers.get('Origin')!==url.origin)return Response.json({error:'origin_denied'},{status:403,headers:siteHeaders});
          if(env.TEMIZ_AI_ENABLED!=='true')return Response.json({error:'ai_unavailable'},{status:503,headers:siteHeaders});
          if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||'')||!request.body)return Response.json({error:'invalid_input'},{status:400,headers:siteHeaders});
          let bytes=0;const reader=request.body.getReader(),parts=[];
          for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.length;if(bytes>4096){await reader.cancel();return Response.json({error:'invalid_input'},{status:400,headers:siteHeaders});}parts.push(value);}
          let data;try{const merged=new Uint8Array(bytes);let i=0;for(const p of parts){merged.set(p,i);i+=p.length;}data=JSON.parse(new TextDecoder().decode(merged));}catch{return Response.json({error:'invalid_input'},{status:400,headers:siteHeaders});}
          if(typeof data.message!=='string'||!data.message.trim()||data.message.length>500||!['tr','ru','en'].includes(data.language)||!['chat','image'].includes(data.mode||'chat')||(data.mode==='image'&&!['forest','ocean','planet'].includes(data.message)))return Response.json({error:'invalid_input'},{status:400,headers:siteHeaders});
          const token=(request.headers.get('Cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('__Host-ti_access='))?.slice(17);
          if(!token||token.length>8192||!/^[A-Za-z0-9._-]+$/.test(token))return Response.json({error:'not_signed_in'},{status:401,headers:siteHeaders});
          const result=await http('https://temiz-iz-ai-helper.nncdecdgc.workers.dev/',{method:'POST',headers:{'Content-Type':'application/json',apikey:env.TEMIZ_SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+token},body:JSON.stringify({message:data.message.trim(),language:data.language,mode:data.mode||'chat'}),redirect:'manual',signal:AbortSignal.timeout(60000)});
          if(!result.ok)return Response.json({error:result.status===429?'daily_limit':result.status===401?'not_signed_in':'ai_unavailable'},{status:result.status===429?429:result.status===401?401:503,headers:siteHeaders});
          const answer=await result.json();
          if(data.mode==='image')return typeof answer?.image==='string'&&answer.image.length<=4000000?Response.json({image:answer.image},{headers:{...siteHeaders,'Cache-Control':'no-store'}}):Response.json({error:'ai_unavailable'},{status:503,headers:siteHeaders});
          return Response.json({answer:typeof answer?.answer==='string'?answer.answer.slice(0,3000):''},{headers:{...siteHeaders,'Cache-Control':'no-store'}});
        }
        return await gateway(request)||new Response('Not found',{status:404,headers:siteHeaders});
      } catch {
        return Response.json({error:'server_not_configured'},{status:503,headers:{...siteHeaders,'Cache-Control':'no-store'}});
      }
    }
    if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers:{...siteHeaders,Allow:'GET, HEAD'}});
    const asset=assets[url.pathname];
    if(asset) {
      const bytes=Uint8Array.from(atob(asset.body),c=>c.charCodeAt(0));
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      return new Response(request.method==='HEAD'?null:stream,{headers:{...siteHeaders,'Content-Type':asset.type,'Cache-Control':'private, max-age=3600'}});
    }
    if(['/', '/live/', '/admin', '/partner'].includes(url.pathname))return new Response(request.method==='HEAD'?null:html,{headers:{...siteHeaders,'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});
    return new Response('Not found',{status:404,headers:siteHeaders});
  };
}
