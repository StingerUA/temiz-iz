// Education centre API. Identity always comes from Supabase Auth; every rule
// (locks, grading, points, administration) is enforced again inside the database.
import {uploadPrivateMedia,readPrivatePhoto,deletePrivatePhoto,mediaType} from './drive.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_JSON=128*1024,MAX_MEDIA=50*1024*1024;
const DB_ERRORS={forbidden:403,profile_required:403,module_locked:403,not_found:404,too_fast:409,activity_incomplete:409,article_required:409,video_required:409,video_missing:409,invalid_input:400};
const BLOCKS=new Set(['h','p','info','example','summary','source','list','chart','img']);
class ApiError extends Error{constructor(code,status){super(code);this.status=status;}}
const fail=(code,status=400)=>{throw new ApiError(code,status);};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const uuid=v=>typeof v==='string'&&UUID.test(v)?v:fail('invalid_input');
const maybe=v=>v==null||v===''?null:uuid(v);
const text=(v,max,required=false)=>{if(typeof v!=='string'||v.trim().length>max||(required&&!v.trim()))fail('invalid_input');return v.trim();};
const int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b?v:fail('invalid_input');

export function youtubeId(raw){
 try{const u=new URL(raw),h=u.hostname.replace(/^(www|m)\./,'');
  const id=h==='youtu.be'?u.pathname.slice(1):['youtube.com','youtube-nocookie.com'].includes(h)?(u.searchParams.get('v')||u.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1]):null;
  return u.protocol==='https:'&&/^[A-Za-z0-9_-]{11}$/.test(id||'')?id:null;
 }catch{return null;}
}
function videoUrl(raw){
 if(raw==null||raw==='')return null;
 const value=text(raw,500);const id=youtubeId(value);if(id)return 'https://www.youtube.com/watch?v='+id;
 let u;try{u=new URL(value);}catch{fail('invalid_video');}
 if(u.protocol!=='https:'||u.username||u.password||!/\.(mp4|webm)$/i.test(u.pathname))fail('invalid_video');
 return u.toString();
}
function blocks(raw){
 if(!Array.isArray(raw)||raw.length>120)fail('invalid_input');
 return raw.map(b=>{
  if(!b||!BLOCKS.has(b.t))fail('invalid_input');
  if(b.t==='list'){if(!Array.isArray(b.items)||b.items.length>30)fail('invalid_input');return {t:'list',items:b.items.map(x=>text(x,400)).filter(Boolean)};}
  if(b.t==='chart'){if(!Array.isArray(b.items)||b.items.length>12)fail('invalid_input');return {t:'chart',x:text(b.x||'',160),items:b.items.map(r=>{if(!Array.isArray(r)||!Number.isFinite(r[1])||r[1]<0)fail('invalid_input');return [text(r[0],80),r[1]];})};}
  if(b.t==='img')return {t:'img',media:uuid(b.media),x:text(b.x||'',300)};
  return {t:b.t,x:text(b.x||'',5000)};
 });
}
export function questionData(kind,d){
 if(!d||typeof d!=='object')fail('invalid_input');
 if(kind==='tf')return typeof d.correct==='boolean'?{correct:d.correct}:fail('invalid_input');
 if(kind==='match'){
  if(!Array.isArray(d.pairs)||d.pairs.length<2||d.pairs.length>6)fail('invalid_input');
  const pairs=d.pairs.map(p=>Array.isArray(p)&&p.length===2?[text(p[0],200,true),text(p[1],200,true)]:fail('invalid_input'));
  if(new Set(pairs.map(p=>p[1])).size!==pairs.length||new Set(pairs.map(p=>p[0])).size!==pairs.length)fail('duplicate_option');
  return {pairs};
 }
 if(!['choice','image','scenario'].includes(kind)||!Array.isArray(d.options)||d.options.length<2||d.options.length>6)fail('invalid_input');
 const options=d.options.map(o=>({text:text(o?.text,300,true),...(o.icon?{icon:text(o.icon,16)}:{})}));
 return {options,correct:int(d.correct,0,options.length-1)};
}
function pick(kind,d){
 const row={};
 if('title' in d)row.title=text(d.title,160,true);
 if('published' in d)row.published=d.published===true;
 if('points' in d)row.points=int(d.points,0,100);
 if('cover_id' in d)row.cover_id=maybe(d.cover_id);
 if(kind==='module'){
  if('summary' in d)row.summary=text(d.summary,600);
  if('icon' in d)row.icon=/^[a-z]{2,20}$/.test(d.icon)?d.icon:fail('invalid_input');
  if('active' in d)row.active=d.active===true;
 }else if(kind==='lesson'){
  if(!d.id){row.module_id=uuid(d.module_id);row.kind=['article','video'].includes(d.kind)?d.kind:fail('invalid_input');}
  if('intro' in d)row.intro=text(d.intro,1000);
  if('blocks' in d)row.blocks=blocks(d.blocks);
  if('video_url' in d)row.video_url=videoUrl(d.video_url);
  if('video_id' in d)row.video_id=maybe(d.video_id);
 }else if(kind==='question'){
  delete row.title;delete row.points;delete row.cover_id;
  if(!d.id){row.module_id=uuid(d.module_id);row.lesson_id=maybe(d.lesson_id);}
  if('data' in d||!d.id){row.kind=['choice','tf','match','image','scenario'].includes(d.kind)?d.kind:fail('invalid_input');row.data=questionData(d.kind,d.data);}
  if('prompt' in d)row.prompt=text(d.prompt,600,true);
  if('explanation' in d)row.explanation=text(d.explanation,1000);
  if('media_id' in d)row.media_id=maybe(d.media_id);
 }else fail('invalid_input');
 if(!d.id&&kind!=='question'&&!row.title)fail('invalid_input');
 if(!d.id&&kind==='question'&&!row.prompt)fail('invalid_input');
 return row;
}
async function body(req,limit){
 if(!req.body)fail('invalid_input');
 const reader=req.body.getReader(),parts=[];let size=0;
 for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();fail('too_large',413);}parts.push(value);}
 const out=new Uint8Array(size);let at=0;for(const p of parts){out.set(p,at);at+=p.byteLength;}return out;
}
async function readJson(req,limit=MAX_JSON){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))fail('invalid_content_type',415);
 const bytes=await body(req,limit);let v;try{v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{fail('invalid_input');}
 return v&&typeof v==='object'&&!Array.isArray(v)?v:fail('invalid_input');
}
/** `http` is injectable so that the rules can be tested without the network. */
export function createEducation(config,http=fetch){
 const url=config.SUPABASE_URL,key=config.SUPABASE_SERVICE_ROLE_KEY;
 if(!key||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url||''))throw Error('server_not_configured');
 const drive={clientId:config.GOOGLE_CLIENT_ID,clientSecret:config.GOOGLE_CLIENT_SECRET,refreshToken:config.GOOGLE_REFRESH_TOKEN,folderId:config.GOOGLE_FOLDER_ID};
 async function user(req){
  const header=req.headers.get('Authorization')||'';if(!/^Bearer [A-Za-z0-9._-]+$/.test(header))fail('not_signed_in',401);
  const r=await http(`${url}/auth/v1/user`,{headers:{apikey:key,Authorization:header},cache:'no-store'});if(!r.ok)fail('not_signed_in',401);
  const u=await r.json();return UUID.test(u?.id||'')&&u.email_confirmed_at?u.id:fail('not_signed_in',401);
 }
 async function rpc(name,args){
  const r=await http(`${url}/rest/v1/rpc/eco_edu_${name}`,{method:'POST',headers:{apikey:key,Authorization:`Bearer ${key}`,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(args),cache:'no-store'});
  const raw=await r.text();let value=null;try{value=raw?JSON.parse(raw):null;}catch{}
  if(r.ok)return value;
  if(DB_ERRORS[value?.message])fail(value.message,DB_ERRORS[value.message]);
  if(/^(22|23)/.test(value?.code||''))fail('invalid_input');
  fail('request_failed',503);
 }
 return async function handle(req){
  try{
   const path=new URL(req.url).pathname.replace(/^.*\/eco-edu(?=\/|$)/,'').replace(/^\/edu(?=\/|$)/,'')||'/';
   const p_actor=await user(req),get=req.method==='GET',post=req.method==='POST';
   const tail=p=>path.startsWith(p)?uuid(path.slice(p.length)):null;
   if(get&&path==='/')return json(await rpc('overview',{p_actor}));
   if(get&&path.startsWith('/lesson/'))return json({lesson:await rpc('lesson',{p_actor,p_lesson:tail('/lesson/')})});
   if(get&&path.startsWith('/test/'))return json(await rpc('test',{p_actor,p_module:tail('/test/')}));
   if(get&&path.startsWith('/media/')){
    const m=await rpc('media_get',{p_actor,p_media:tail('/media/')});if(!m)fail('not_found',404);
    const range=req.headers.get('Range')||'';
    const source=await readPrivatePhoto(drive,m.file,http,/^bytes=\d*-\d*$/.test(range)?range:'');
    const headers={'Content-Type':m.type,'Cache-Control':'private, max-age=3600','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Accept-Ranges':'bytes'};
    for(const h of ['Content-Range','Content-Length']){const v=source.headers.get(h);if(v)headers[h]=v;}
    return new Response(source.body,{status:source.status===206?206:200,headers});
   }
   if(get&&path==='/admin')return json({modules:await rpc('admin_tree',{p_actor})});
   if(!post)fail('not_found',404);
   if(path==='/admin/media'){
    await rpc('admin',{p_actor});
    const type=req.headers.get('content-type')||'';if(!/^multipart\/form-data\s*;/i.test(type))fail('invalid_content_type',415);
    const bytes=await body(req,MAX_MEDIA+256*1024);
    let form;try{form=await new Request('https://upload.invalid/',{method:'POST',headers:{'Content-Type':type},body:bytes}).formData();}catch{fail('invalid_input');}
    const file=form.get('media');if(!(file instanceof File)||!file.size||file.size>MAX_MEDIA)fail('invalid_media');
    const data=new Uint8Array(await file.arrayBuffer());let kind;try{kind=mediaType(data);}catch{fail('invalid_media');}
    const up=await uploadPrivateMedia(drive,data,http);
    try{return json({id:await rpc('admin_media',{p_actor,p_file:up.fileId,p_type:up.mimeType,p_size:data.length}),type:kind},201);}
    catch(error){await deletePrivatePhoto(drive,up.fileId,http).catch(()=>{});throw error;}
   }
   // One-time load of the starter lessons that ship with the app.
   if(path==='/admin/seed'){
    await rpc('admin',{p_actor});const p_content=(await readJson(req,512*1024)).modules;
    if(!Array.isArray(p_content)||!p_content.length||p_content.length>50)fail('invalid_input');
    return json({loaded:await rpc('seed',{p_content})});
   }
   const d=await readJson(req);
   if(path==='/answer'){
    const a=d.answer;if(!(typeof a==='boolean'||Number.isSafeInteger(a)||(Array.isArray(a)&&a.length<=6&&a.every(x=>typeof x==='string'&&x.length<=200))))fail('invalid_input');
    return json(await rpc('answer',{p_actor,p_question:uuid(d.question_id),p_answer:a}));
   }
   if(path==='/finish-lesson')return json(await rpc('finish_lesson',{p_actor,p_lesson:uuid(d.lesson_id)}));
   if(path==='/finish-module')return json(await rpc('finish_module',{p_actor,p_module:uuid(d.module_id)}));
   if(path==='/ping'){await rpc('ping',{p_actor,p_seconds:int(d.seconds,0,60)});return json({ok:true});}
   if(path==='/goal'){await rpc('goal',{p_actor,p_goal:int(d.goal,1,5)});return json({ok:true});}
   if(path==='/admin/save')return json({id:await rpc('admin_save',{p_actor,p_kind:text(d.kind,10,true),p_id:maybe(d.row?.id),p_row:pick(d.kind,d.row&&typeof d.row==='object'?d.row:fail('invalid_input'))})});
   if(path==='/admin/order'){if(!Array.isArray(d.ids)||d.ids.length>200)fail('invalid_input');await rpc('admin_order',{p_actor,p_kind:text(d.kind,10,true),p_ids:d.ids.map(uuid)});return json({ok:true});}
   if(path==='/admin/delete'){await rpc('admin_delete',{p_actor,p_kind:text(d.kind,10,true),p_id:uuid(d.id)});return json({ok:true});}
   fail('not_found',404);
  }catch(error){
   if(error instanceof ApiError)return json({error:error.message},error.status);
   return json({error:'service_unavailable'},503);
  }
 };
}
