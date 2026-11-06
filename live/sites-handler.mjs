import {createGateway} from './gateway.mjs';
import {handleAssistant} from './assistant-handler.mjs';

export const siteHeaders = {
  'X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow',
  'Referrer-Policy':'no-referrer',
};

// Site audience is managed separately. Application sessions and financial
// authorization remain in the existing API regardless of Site visibility.
export function createSiteHandler({html,assets},http=fetch) {
  return async function handle(request,env={}) {
    const url=new URL(request.url);
    if(url.pathname.startsWith('/api/')||url.pathname==='/auth/callback') {
      try {
        const gateway=createGateway({
          SUPABASE_URL:'https://uqgeyeqoyoopikhjtgxi.supabase.co',
          SUPABASE_PUBLISHABLE_KEY:env.TEMIZ_SUPABASE_PUBLISHABLE_KEY,
        },http);
        const assistant=await handleAssistant(request,env,siteHeaders);
        if(assistant)return assistant;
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
