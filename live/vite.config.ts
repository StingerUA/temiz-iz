import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
import {Readable} from 'node:stream';
import {createGateway} from './gateway.mjs';
const root=fileURLToPath(new URL('..',import.meta.url));
const gatewayPreview={name:'temiz-api-preview',async configureServer(server:any){
 const fixtureMode=process.env.TEMIZ_QA_FIXTURES;
 const fixtures=(fixtureMode==='true'||fixtureMode==='guest')?(await import('../tests/preview-fixtures.mjs')).createPreviewFixtures(fixtureMode):null;
 server.middlewares.use(async(req:any,res:any,next:any)=>{
  if(req.url==='/'||req.url?.startsWith('/?'))req.url='/live/'+req.url.slice(1);
  if(fixtures&&await fixtures(req,res))return;
  // Match the Cloudflare static-asset route when previewing original banner art locally.
  if(req.url?.startsWith('/desktop-art/')){req.url='/banner-art/'+req.url.slice('/desktop-art/'.length);return next();}
  if(req.url?.startsWith('/mobile-art/')){req.url='/banner-art/'+req.url.slice('/mobile-art/'.length);return next();}
  if(!req.url?.startsWith('/api/')&&!req.url?.startsWith('/auth/callback'))return next();
  try{
   const gateway=createGateway({SUPABASE_URL:'https://uqgeyeqoyoopikhjtgxi.supabase.co',SUPABASE_PUBLISHABLE_KEY:process.env.TEMIZ_SUPABASE_PUBLISHABLE_KEY});
   const headers=new Headers();for(const [key,value] of Object.entries(req.headers)){if(value!==undefined)headers.set(key,String(value));}
   const host=headers.get('x-forwarded-host')||headers.get('host');
   const url=(headers.get('x-forwarded-proto')?.split(',')[0].trim()||(req.socket.encrypted?'https':'http'))+'://'+host+req.url;
   const init:any={method:req.method,headers};if(!['GET','HEAD'].includes(req.method)){init.body=Readable.toWeb(req);init.duplex='half';}
   const response=await gateway(new Request(url,init));if(!response)return next();
   res.statusCode=response.status;response.headers.forEach((value:string,key:string)=>{if(key!=='set-cookie')res.setHeader(key,value);});
   const cookies=response.headers.getSetCookie();if(cookies.length)res.setHeader('set-cookie',cookies);
   res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.statusCode=503;res.setHeader('content-type','application/json');res.end('{"error":"service_unavailable"}');}
 });
}};
export default defineConfig({root,publicDir:'live/public',plugins:[react(),gatewayPreview],server:{host:'0.0.0.0',allowedHosts:['terminal.local']},resolve:{alias:{'@':root}},build:{outDir:'live-dist',emptyOutDir:true,rollupOptions:{input:'live/index.html'}}});
