// Runs the real eco-edu handler and the real SQL against an in-memory Postgres.
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {content} from '../education/build.mjs';
import {createEducation} from '../supabase/functions/eco-edu/handler.mjs';
const assert=ok=>{if(!ok)throw Error('starter content was not loaded');};
export const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const sql=f=>readFile(new URL('../supabase/migrations/'+f,import.meta.url),'utf8');
export async function educationServer({seed=true}={}){
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table public.eco_profiles(user_id uuid primary key,display_name text,is_admin boolean not null default false,is_blocked boolean not null default false);
 create table public.eco_ledger(id uuid primary key default gen_random_uuid(),user_id uuid not null references eco_profiles,event_type text not null constraint eco_ledger_event_type_check check(event_type in ('cleanup','review','voucher','adjustment','referral')),source_id uuid not null,halfpoints bigint not null check(halfpoints<>0),created_at timestamptz not null default now(),unique(user_id,event_type,source_id));
 insert into eco_profiles values('${id(1)}','Ayşe',false,false),('${id(2)}','İdris',true,false),('${id(3)}','Engelli hesap',false,true);`);
 await db.exec(await sql('20261218010000_education_center.sql'));
 const files=new Map();
 const http=async(target,init={})=>{
  const u=new URL(target),reply=(v,status=200,headers={})=>new Response(v instanceof Uint8Array?v:JSON.stringify(v),{status,headers});
  if(u.pathname==='/auth/v1/user'){const n=Number((init.headers.Authorization||'').split('user')[1]);return n?reply({id:id(n),email_confirmed_at:'2026-01-01'}):reply({},401);}
  if(u.pathname.startsWith('/rest/v1/rpc/')){
   const fn=u.pathname.split('/').pop(),args=JSON.parse(init.body),names=Object.keys(args);
   const cast=k=>k==='p_answer'||k==='p_row'||k==='p_content'?'::jsonb':k==='p_ids'?'::uuid[]':'';
   try{const r=await db.query(`select public.${fn}(${names.map((k,i)=>`${k}=>$${i+1}${cast(k)}`).join(',')}) as v`,names.map(k=>cast(k)==='::jsonb'?JSON.stringify(args[k]):args[k]),{parsers:{114:JSON.parse,3802:JSON.parse}});return reply(r.rows[0].v===''?null:r.rows[0].v);}
   catch(e){return reply({message:e.message,code:e.code},400);}
  }
  if(u.hostname==='oauth2.googleapis.com')return reply({access_token:'t'});
  if(u.pathname.startsWith('/upload/')){const raw=new Uint8Array(await init.body.arrayBuffer()),file='file_'+String(files.size).padStart(10,'0');const s=new TextDecoder('latin1').decode(raw);const type=s.match(/Content-Type: ((?:image|video)\/\w+)/)[1];const at=s.indexOf('\r\n\r\n',s.indexOf(type))+4;files.set(file,{type,data:raw.slice(at,s.lastIndexOf('\r\n--'))});return reply({id:file,mimeType:type});}
  const f=files.get(u.pathname.split('/').pop());if(!f)return reply({},404);
  const m=(init.headers?.Range||'').match(/bytes=(\d+)-(\d*)/);if(m){const a=+m[1],b=m[2]?+m[2]:f.data.length-1;return reply(f.data.slice(a,b+1),206,{'Content-Range':`bytes ${a}-${b}/${f.data.length}`});}
  return reply(f.data);
 };
 const handle=createEducation({SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'secret',GOOGLE_CLIENT_ID:'a',GOOGLE_CLIENT_SECRET:'b',GOOGLE_REFRESH_TOKEN:'c',GOOGLE_FOLDER_ID:'folder_0000000'},http);
 const call=async(n,path,body)=>{const r=await handle(new Request('https://example.supabase.co/functions/v1/eco-edu/edu'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer user'+n,...(body===undefined||body instanceof FormData?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:body instanceof FormData?body:JSON.stringify(body)}));return {status:r.status,body:await r.json()};};
 const waited=()=>db.exec(`update eco_edu_progress set opened_at=opened_at-interval '1 minute'`);
 if(seed)assert((await call(2,'/admin/seed',{modules:content()})).body.loaded===true);
 return {db,handle,call,waited};
}
