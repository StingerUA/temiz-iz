import {uploadPrivatePhoto, uploadPrivateMedia, readPrivatePhoto, deletePrivatePhoto, imageType, mediaType} from './drive.mjs';
import {validEvidence} from './geo.mjs';
import {CITIES} from './provinces.mjs';

// Server-side API. Never expose SUPABASE_SERVICE_ROLE_KEY to a client.
// All identities below come from Supabase Auth's verified /user response.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_JSON = 16 * 1024;
const MAX_PHOTO = 5 * 1024 * 1024;
const MAX_ANNOUNCEMENT_MEDIA = 50 * 1024 * 1024;
const PHOTO_KINDS = ['before','after','disposal'];
// Untrusted client-side suggestions only. They never determine a decision or points.
const AI_CLASSES = new Set(['bottle','wine glass','cup','fork','knife','spoon','bowl','banana','apple','sandwich','orange','broccoli','carrot','hot dog','pizza','donut','cake','backpack','handbag','book','cell phone','scissors','toothbrush','vase']);
const SAFE_DB_ERRORS = new Set(['forbidden','profile_required','invalid_report','invalid_photos','invalid_spot','invalid_location','duplicate_photo','idempotency_conflict','vote_not_allowed','already_decided','invalid_count','incomplete_photos','offer_unavailable','insufficient_points','voucher_unavailable','already_in_group','group_not_found','owner_cannot_leave']);
const WASTE_TYPES = new Set(['plastic','glass','metal','paper','mixed','other']);

class ApiError extends Error {
  constructor(code, status) { super(code); this.status = status; }
}
const fail = (code, status = 400) => { throw new ApiError(code, status); };
const json = (value, status = 200) => new Response(JSON.stringify(value), {
  status, headers: {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
});
const requireUuid = value => { if (typeof value !== 'string' || !UUID.test(value)) fail('invalid_input'); return value; };
const str = (value, max) => { if (typeof value !== 'string' || !value.trim() || value.trim().length > max) fail('invalid_input'); return value.trim(); };
const int = (value, min, max) => { if (!Number.isSafeInteger(value) || value < min || value > max) fail('invalid_input'); return value; };
const sha256 = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');

// These values originate on the user's device. Validate their consistency,
// but never treat them as a tamper-proof attestation or proof of cleanup.
function locationFrom(form, photoCount) {
  const raw=form.get('location');
  if(typeof raw!=='string'||!raw||raw.length>8192)fail('location_required');
  let evidence;try{evidence=JSON.parse(raw);}catch{fail('location_required');}
  if(!validEvidence(evidence,photoCount))fail('location_mismatch');
  const point={latitude:Number(evidence.selected.latitude.toFixed(6)),longitude:Number(evidence.selected.longitude.toFixed(6))};
  // Keep only the declared fields, and compare the same rounded pin as the UI.
  const fix=f=>({latitude:f.latitude,longitude:f.longitude,accuracy:f.accuracy,timestamp:f.timestamp});
  const clean={selected:point,origin:fix(evidence.origin),photos:evidence.photos.map(p=>({...fix(p),capturedAt:p.capturedAt}))};
  if(!validEvidence(clean,photoCount))fail('location_mismatch');
  return clean;
}
const locationKey=e=>JSON.stringify([e?.selected?.latitude,e?.selected?.longitude,e?.origin?.latitude,e?.origin?.longitude,e?.origin?.accuracy,e?.origin?.timestamp,...(Array.isArray(e?.photos)?e.photos.flatMap(p=>[p.latitude,p.longitude,p.accuracy,p.timestamp,p.capturedAt]):[])]);

async function boundedBody(req, limit) {
  if (!req.body) fail('invalid_input');
  const reader = req.body.getReader();
  let total = 0; const chunks = [];
  for (;;) {
    const {value,done} = await reader.read(); if (done) break;
    total += value.byteLength; if (total > limit) { await reader.cancel(); fail('too_large', 413); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.byteLength; }
  return bytes;
}
async function readJson(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type') || '')) fail('invalid_content_type', 415);
  const bytes=await boundedBody(req,MAX_JSON);
  try { const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail('invalid_input'); return body;
  } catch (error) { if (error instanceof ApiError) throw error; fail('invalid_input'); }
}

/** `http` is injectable solely so authorization and failure behavior can be tested. */
export function createApi(config, http = fetch) {
  const url = config.SUPABASE_URL, serviceKey = config.SUPABASE_SERVICE_ROLE_KEY;
  const drive={clientId:config.GOOGLE_CLIENT_ID,clientSecret:config.GOOGLE_CLIENT_SECRET,refreshToken:config.GOOGLE_REFRESH_TOKEN,folderId:config.GOOGLE_FOLDER_ID};
  const initialAdminEmail=typeof config.INITIAL_ADMIN_EMAIL==='string' ? config.INITIAL_ADMIN_EMAIL.trim().toLowerCase() : '';
  if (!url || !serviceKey || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) throw new Error('server_not_configured');

  async function userFor(req) {
    const header = req.headers.get('Authorization') || '';
    if (!/^Bearer [A-Za-z0-9._-]+$/.test(header)) fail('not_signed_in', 401);
    const r = await http(`${url}/auth/v1/user`, {headers:{apikey:serviceKey,Authorization:header},cache:'no-store'});
    if (!r.ok) fail('not_signed_in', 401);
    const data = await r.json();
    if (typeof data.id !== 'string' || !UUID.test(data.id) || !data.email_confirmed_at) fail('not_signed_in', 401);
    return {id:data.id,email:typeof data.email==='string'?data.email.trim().toLowerCase():'',createdAt:typeof data.created_at==='string'?data.created_at:''};
  }
  async function db(path, {method='GET',params,body,prefer} = {}) {
    const target = new URL(`${url}/rest/v1/${path}`);
    for (const [key,value] of Object.entries(params || {})) target.searchParams.set(key,value);
    const headers = {apikey:serviceKey,Authorization:`Bearer ${serviceKey}`,Accept:'application/json'};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
    const response = await http(target.toString(), {method,headers,body:body === undefined ? undefined : JSON.stringify(body),cache:'no-store'});
    if (!response.ok) {
      let detail={};try { detail=await response.json(); } catch {}
      if (SAFE_DB_ERRORS.has(detail.message)) fail(detail.message,detail.message==='forbidden' ? 403 : 409);
      if (response.status===409 || detail.code==='23505') fail('already_exists',409);
      fail('request_failed',503);
    }
    if (response.status === 204) return null;
    const text = await response.text(); return text ? JSON.parse(text) : null;
  }
  async function profile(id) {
    const records=await db('eco_profiles',{params:{select:'user_id,display_name,city,is_admin,is_blocked,bio,avatar_drive_file_id,avatar_media_type,avatar_updated_at',user_id:`eq.${id}`,limit:'1'}});
    return Array.isArray(records) ? records[0] || null : null;
  }
  async function activeProfile(id) {
    const p=await profile(id); if (!p || p.is_blocked) fail('profile_required', 403); return p;
  }
  async function admin(id) { const p=await activeProfile(id); if (!p.is_admin) fail('forbidden',403); }
  async function rpc(name, body) { return await db(`rpc/${name}`,{method:'POST',body}); }
  async function existingReport(actor,nonce) {
    const rows=await db('eco_reports',{params:{select:'id,city,claimed_count,status,waste_type,latitude,longitude,geo_evidence,points_destination,points_group_id',user_id:`eq.${actor}`,client_nonce:`eq.${nonce}`,limit:'1'}});
    return Array.isArray(rows) ? rows[0] || null : null;
  }
  async function photos(reportId) {
    const rows=await db('eco_report_photos',{params:{select:'kind,drive_file_id,media_type,sha256',report_id:`eq.${reportId}`}});
    return Array.isArray(rows) ? rows : [];
  }
  async function existingSpot(actor, nonce) {
    const rows=await db('eco_litter_spots',{params:{select:'id,city,latitude,longitude,waste_type,approx_count,sha256,drive_file_id,geo_evidence',user_id:`eq.${actor}`,client_nonce:`eq.${nonce}`,limit:'1'}});
    return Array.isArray(rows) ? rows[0] || null : null;
  }

  // Older submissions predate fingerprinting. Index them before accepting new
  // photos so an existing image cannot be used again. Bytes stay on the server.
  async function indexLegacyPhotos() {
    const rows=await db('eco_report_photos',{params:{select:'id,drive_file_id',sha256:'is.null',limit:'51'}});
    if (!Array.isArray(rows) || rows.length>50) fail('photo_verification_unavailable',503);
    for (const row of rows) {
      const source=await readPrivatePhoto(drive,row.drive_file_id,http);
      const data=await boundedBody(source,MAX_PHOTO);
      await rpc('eco_backfill_photo_fingerprint',{p_photo:row.id,p_hash:await sha256(data)});
    }
  }

  return async function handle(req) {
    try {
      const path=new URL(req.url).pathname.replace(/^.*\/eco-api(?=\/|$)/,'') || '/';
      const actor=await userFor(req);
      if (req.method === 'GET' && path === '/me') {
        const p=await profile(actor.id);
        if (p?.is_blocked) fail('forbidden',403);
        const balance=p ? await rpc('eco_user_balance',{p_actor:actor.id}) : null;
        if(p && !Number.isSafeInteger(balance)) fail('request_failed',503);
        const safe=p?{user_id:p.user_id,display_name:p.display_name,city:p.city,is_admin:p.is_admin,bio:p.bio||'',has_avatar:!!p.avatar_drive_file_id,avatar_updated_at:p.avatar_updated_at,created_at:actor.createdAt}:null;
        return json({profile:safe,balance_halfpoints:balance,email:actor.email});
      }
      if (req.method === 'POST' && path === '/profile-update') {
        await activeProfile(actor.id);const data=await readJson(req);
        const display_name=str(data.display_name,100);
        if(!CITIES.has(data.city)||typeof data.bio!=='string'||data.bio.trim().length>500)fail('invalid_input');
        await db('eco_profiles',{method:'PATCH',params:{user_id:`eq.${actor.id}`},prefer:'return=minimal',body:{display_name,city:data.city,bio:data.bio.trim()}});
        return json({ok:true});
      }
      if (req.method === 'GET' && path === '/avatar') {
        const p=await activeProfile(actor.id);
        if(!p.avatar_drive_file_id||!p.avatar_media_type)fail('not_found',404);
        const source=await readPrivatePhoto(drive,p.avatar_drive_file_id,http);
        const bytes=await boundedBody(source,MAX_PHOTO);
        return new Response(bytes,{headers:{'Content-Type':p.avatar_media_type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
      }
      if (req.method === 'POST' && path === '/avatar') {
        const p=await activeProfile(actor.id);
        const contentType=req.headers.get('content-type')||'';
        if(!/^multipart\/form-data\s*;/i.test(contentType))fail('invalid_content_type',415);
        const bytes=await boundedBody(req,MAX_PHOTO+256*1024);
        let form;try{form=await new Request('https://upload.invalid/',{method:'POST',headers:{'Content-Type':contentType},body:bytes}).formData();}catch{fail('invalid_input');}
        const file=form.get('photo');
        if(!(file instanceof File)||!file.size||file.size>MAX_PHOTO)fail('invalid_photo');
        const data=new Uint8Array(await file.arrayBuffer());
        let mime;try{mime=imageType(data);}catch{fail('invalid_photo');}
        if(!['image/jpeg','image/png','image/webp'].includes(file.type)||mime!==file.type)fail('invalid_photo');
        const uploaded=await uploadPrivatePhoto(drive,data,http);
        try {
          await db('eco_profiles',{method:'PATCH',params:{user_id:`eq.${actor.id}`},prefer:'return=minimal',
            body:{avatar_drive_file_id:uploaded.fileId,avatar_media_type:uploaded.mimeType,avatar_updated_at:new Date().toISOString()}});
        }catch(error){await deletePrivatePhoto(drive,uploaded.fileId,http).catch(()=>{});throw error;}
        if(p.avatar_drive_file_id&&p.avatar_drive_file_id!==uploaded.fileId)
          await deletePrivatePhoto(drive,p.avatar_drive_file_id,http).catch(()=>{});
        return json({ok:true,has_avatar:true});
      }
      if (req.method === 'POST' && path === '/avatar-remove') {
        const p=await activeProfile(actor.id);
        await db('eco_profiles',{method:'PATCH',params:{user_id:`eq.${actor.id}`},prefer:'return=minimal',
          body:{avatar_drive_file_id:null,avatar_media_type:null,avatar_updated_at:new Date().toISOString()}});
        if(p.avatar_drive_file_id)await deletePrivatePhoto(drive,p.avatar_drive_file_id,http).catch(()=>{});
        return json({ok:true,has_avatar:false});
      }
      if (req.method === 'GET' && path === '/my-reports') {
        await activeProfile(actor.id);
        const rows=await db('eco_reports',{params:{select:'id,city,claimed_count,approved_count,status,ai_status,created_at,decided_at,waste_type,latitude,longitude',user_id:`eq.${actor.id}`,order:'created_at.desc',limit:'100'}});
        return json({reports:rows || []});
      }
      if (req.method === 'GET' && path === '/review-queue') {
        await activeProfile(actor.id);
        const rows=await db('eco_reports',{params:{select:'id,user_id,city,claimed_count,status,ai_status,ai_suggestions,created_at,waste_type,latitude,longitude,photos:eco_report_photos(kind)',user_id:`neq.${actor.id}`,status:'eq.pending',order:'created_at.asc',limit:'100'}});
        const votes=await db('eco_votes',{params:{select:'report_id',reviewer_id:`eq.${actor.id}`,limit:'1000'}});
        const done=new Set((votes || []).map(v=>v.report_id)), ready=[];
        for (const report of rows || []) {
          if (done.has(report.id)) continue;
          const items=Array.isArray(report.photos) ? report.photos : [];
          if (items.length !== 3 || !PHOTO_KINDS.every(k=>items.some(x=>x.kind===k))) continue;
          const {user_id:_,photos:__,...safe}=report; ready.push(safe);
        }
        return json({reports:ready});
      }
      if (req.method === 'GET' && path === '/admin/reports') {
        await admin(actor.id);
        const rows=await db('eco_reports',{params:{select:'id,user_id,city,claimed_count,status,ai_status,ai_suggestions,created_at,waste_type,latitude,longitude,votes:eco_votes(choice),photos:eco_report_photos(kind)',status:'eq.pending',order:'created_at.asc',limit:'100'}});
        return json({reports:(rows || []).filter(r=>Array.isArray(r.photos)&&r.photos.length===3)});
      }
      if (req.method === 'GET' && path === '/my-partner') {
        await activeProfile(actor.id);
        const rows=await db('eco_partners',{params:{select:'id,name,city,status,created_at',owner_id:`eq.${actor.id}`,limit:'1'}});
        return json({partner:Array.isArray(rows)?rows[0] || null:null});
      }
      if (req.method === 'GET' && path === '/my-offers') {
        await activeProfile(actor.id);
        const partners=await db('eco_partners',{params:{select:'id',owner_id:`eq.${actor.id}`,limit:'1'}});
        const partner=Array.isArray(partners) ? partners[0] : null;
        if(!partner) return json({offers:[]});
        const rows=await db('eco_offers',{params:{select:'id,title,value_kurus,price_halfpoints,available,terms,description,image_drive_file_id,active,created_at',partner_id:`eq.${partner.id}`,order:'created_at.desc',limit:'100'}});
        return json({offers:(rows || []).map(({image_drive_file_id,...offer})=>({...offer,has_image:!!image_drive_file_id}))});
      }
      if (req.method === 'POST' && path === '/invite') {
        await activeProfile(actor.id);
        const code=await rpc('eco_invite_code',{p_actor:actor.id});
        if(typeof code!=='string'||!UUID.test(code))fail('request_failed',503);
        const rows=await db('eco_referrals',{params:{select:'rewarded_at',inviter_user_id:`eq.${actor.id}`,limit:'1000'}});
        return json({code,invited:(rows||[]).length,rewarded:(rows||[]).filter(x=>x.rewarded_at).length});
      }
      if (req.method === 'GET' && path === '/notifications') {
        await activeProfile(actor.id);
        const rows=await db('eco_notifications',{params:{select:'id,kind,halfpoints,created_at',user_id:`eq.${actor.id}`,seen_at:'is.null',order:'created_at.asc',limit:'20'}});
        return json({notifications:rows||[]});
      }
      if (req.method === 'POST' && path === '/notification-read') {
        await activeProfile(actor.id); const data=await readJson(req), id=requireUuid(data.id);
        await db('eco_notifications',{method:'PATCH',params:{id:`eq.${id}`,user_id:`eq.${actor.id}`,seen_at:'is.null'},prefer:'return=minimal',body:{seen_at:new Date().toISOString()}});
        return json({ok:true});
      }
      if (req.method === 'GET' && path === '/group') {
        await activeProfile(actor.id);
        const membership=await db('eco_group_members',{params:{select:'group_id,joined_at',user_id:`eq.${actor.id}`,limit:'1'}});
        if(!Array.isArray(membership)||!membership[0])return json({group:null});
        const id=membership[0].group_id;
        const [groups,members,balance,activity]=await Promise.all([
          db('eco_groups',{params:{select:'id,name,owner_id,invite_code',id:`eq.${id}`,limit:'1'}}),
          db('eco_group_members',{params:{select:'user_id,joined_at,profile:eco_profiles(display_name,city)',group_id:`eq.${id}`,order:'joined_at.asc',limit:'100'}}),
          rpc('eco_group_balance',{p_actor:actor.id,p_group:id}),
          db('eco_group_ledger',{params:{select:'id,event_type,halfpoints,created_at,profile:eco_profiles(display_name)',group_id:`eq.${id}`,order:'created_at.desc',limit:'30'}})
        ]);
        const group=Array.isArray(groups)?groups[0]:null;
        if(!group||!Number.isSafeInteger(balance))fail('request_failed',503);
        const owner=group.owner_id===actor.id;
        return json({group:{id:group.id,name:group.name,is_owner:owner,invite_code:owner?group.invite_code:null,balance_halfpoints:balance,members:(members||[]).map(m=>({name:m.profile?.display_name||'',city:m.profile?.city||'',is_owner:m.user_id===group.owner_id})),activity:(activity||[]).map(a=>({id:a.id,kind:a.event_type,halfpoints:a.halfpoints,created_at:a.created_at,name:a.profile?.display_name||''}))}});
      }
      if (req.method === 'POST' && path === '/group-create') {
        await activeProfile(actor.id); const data=await readJson(req),name=str(data.name,100);
        const id=await rpc('eco_create_group',{p_actor:actor.id,p_name:name});return json({group_id:id},201);
      }
      if (req.method === 'POST' && path === '/group-join') {
        await activeProfile(actor.id); const data=await readJson(req),code=requireUuid(data.code);
        const id=await rpc('eco_join_group',{p_actor:actor.id,p_code:code});return json({group_id:id});
      }
      if (req.method === 'POST' && path === '/group-leave') {
        await activeProfile(actor.id);await rpc('eco_leave_group',{p_actor:actor.id});return json({ok:true});
      }
      if (req.method === 'GET' && path === '/admin/partners') {
        await admin(actor.id);
        const rows=await db('eco_partners',{params:{select:'id,name,city,status,created_at',status:'eq.pending',order:'created_at.asc',limit:'100'}});
        return json({partners:rows || []});
      }
      if (req.method === 'GET' && path === '/admin/announcements') {
        await admin(actor.id);
        const rows=await db('eco_announcements',{params:{select:'id,title,description,link_url,media_type,active,sort_order,created_at',order:'sort_order.asc,created_at.desc',limit:'100'}});
        return json({announcements:rows||[]});
      }
      if (req.method === 'POST' && path === '/admin/announcement') {
        await admin(actor.id);
        const contentType=req.headers.get('content-type')||'';
        if(!/^multipart\/form-data\s*;/i.test(contentType))fail('invalid_content_type',415);
        const bytes=await boundedBody(req,MAX_ANNOUNCEMENT_MEDIA+256*1024);
        let form;try{form=await new Request('https://upload.invalid/',{method:'POST',headers:{'Content-Type':contentType},body:bytes}).formData();}catch{fail('invalid_input');}
        const title=str(form.get('title'),120);
        const description=typeof form.get('description')==='string'?form.get('description').trim():'';
        if(description.length>1000)fail('invalid_input');
        const rawLink=typeof form.get('link_url')==='string'?form.get('link_url').trim():'';
        let linkUrl=null;
        if(rawLink){try{const parsed=new URL(rawLink);if(parsed.protocol!=='https:'||parsed.username||parsed.password)fail('invalid_input');linkUrl=parsed.toString();}catch{fail('invalid_input');}}
        const active=form.get('active')==='true';
        const sortOrder=Number(form.get('sort_order')||0);
        int(sortOrder,-10000,10000);
        const file=form.get('media');
        if(!(file instanceof File)||!file.size||file.size>MAX_ANNOUNCEMENT_MEDIA)fail('invalid_media');
        const mediaBytes=new Uint8Array(await file.arrayBuffer());
        try{mediaType(mediaBytes);}catch{fail('invalid_media');}
        const uploaded=await uploadPrivateMedia(drive,mediaBytes,http);
        try{
          const rows=await db('eco_announcements',{method:'POST',prefer:'return=representation',body:{title,description,link_url:linkUrl,media_drive_file_id:uploaded.fileId,media_type:uploaded.mimeType,media_size:mediaBytes.length,active,sort_order:sortOrder,created_by:actor.id}});
          if(!Array.isArray(rows)||!rows[0])fail('request_failed',503);
          const {media_drive_file_id,media_size,...safe}=rows[0];
          return json({announcement:safe},201);
        }catch(error){await deletePrivatePhoto(drive,uploaded.fileId,http).catch(()=>{});throw error;}
      }
      if (req.method === 'POST' && path === '/admin/announcement-update') {
        await admin(actor.id);
        const data=await readJson(req),id=requireUuid(data.id),body={};
        if(typeof data.active==='boolean')body.active=data.active;
        if(data.sort_order!==undefined)body.sort_order=int(data.sort_order,-10000,10000);
        if(typeof data.title==='string')body.title=str(data.title,120);
        if(typeof data.description==='string'){if(data.description.length>1000)fail('invalid_input');body.description=data.description.trim();}
        if(!Object.keys(body).length)fail('invalid_input');
        const rows=await db('eco_announcements',{method:'PATCH',params:{id:`eq.${id}`},prefer:'return=representation',body});
        if(!Array.isArray(rows)||!rows[0])fail('not_found',404);
        const {media_drive_file_id,media_size,...safe}=rows[0];
        return json({announcement:safe});
      }
      if (req.method === 'POST' && path === '/admin/announcement-delete') {
        await admin(actor.id);
        const data=await readJson(req),id=requireUuid(data.id);
        const found=await db('eco_announcements',{params:{select:'id,media_drive_file_id',id:`eq.${id}`,limit:'1'}});
        const row=Array.isArray(found)?found[0]:null;if(!row)fail('not_found',404);
        await db('eco_announcements',{method:'DELETE',params:{id:`eq.${id}`},prefer:'return=minimal'});
        await deletePrivatePhoto(drive,row.media_drive_file_id,http).catch(()=>{});
        return json({ok:true});
      }
      if (req.method === 'GET' && path.startsWith('/photo/')) {
        const p=await activeProfile(actor.id), reportId=requireUuid(path.slice('/photo/'.length));
        const kind=new URL(req.url).searchParams.get('kind'); if (!PHOTO_KINDS.includes(kind)) fail('invalid_input');
        const rows=await db('eco_reports',{params:{select:'id,user_id,status',id:`eq.${reportId}`,limit:'1'}});
        const report=Array.isArray(rows) ? rows[0] : null;
        if (!report || !(p.is_admin || report.user_id===actor.id || (report.status==='pending' && report.user_id!==actor.id))) fail('not_found',404);
        const photo=(await photos(reportId)).find(x=>x.kind===kind); if(!photo) fail('not_found',404);
        const source=await readPrivatePhoto(drive,photo.drive_file_id,http);
        return new Response(source.body,{headers:{'Content-Type':photo.media_type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
      }
      if (req.method === 'POST' && path === '/report') {
        // Kept off until Google credentials and end-to-end checks are complete.
        if (config.EXPERIMENTAL_REPORTS !== 'true') fail('feature_not_enabled',503);
        await activeProfile(actor.id);
        const contentType=req.headers.get('content-type') || '';
        if (!/^multipart\/form-data\s*;/i.test(contentType)) fail('invalid_content_type',415);
        const bytes=await boundedBody(req,3*MAX_PHOTO+256*1024);
        let form;try { form=await new Request('https://upload.invalid/',{method:'POST',headers:{'Content-Type':contentType},body:bytes}).formData(); } catch { fail('invalid_input'); }
        const nonce=requireUuid(form.get('nonce')),city=form.get('city'),count=int(Number(form.get('count')),1,100),type=form.get('waste_type');
        const destination=form.get('points_destination'),groupRaw=form.get('group_id');
        if (!CITIES.has(city) || !WASTE_TYPES.has(type) || form.get('consent') !== 'true' || !['personal','group'].includes(destination)) fail('invalid_input');
        const groupId=destination==='group'?requireUuid(groupRaw):null;
        if(destination==='group') {
          const membership=await db('eco_group_members',{params:{select:'group_id',user_id:`eq.${actor.id}`,group_id:`eq.${groupId}`,limit:'1'}});
          if(!Array.isArray(membership)||!membership[0])fail('forbidden',403);
        } else if(groupRaw) fail('invalid_input');
        const location=locationFrom(form,3);
        let aiSuggestions=null;const aiRaw=form.get('ai_suggestions');
        if(form.get('ai_status')==='complete' && typeof aiRaw==='string' && aiRaw.length<=4096) {
          try {const parsed=JSON.parse(aiRaw);
            if(Array.isArray(parsed)&&parsed.length<=12&&parsed.every(x=>x&&typeof x.name==='string'&&typeof x.score==='number'&&Number.isFinite(x.score)&&x.score>=0&&x.score<=1))
              aiSuggestions=parsed.filter(x=>AI_CLASSES.has(x.name)).map(x=>({name:x.name,score:Math.round(x.score*1000)/1000}));
          } catch {}
        }
        const inputs=[];
        for(const kind of PHOTO_KINDS) {
          const file=form.get(kind);
          if (!(file instanceof File) || !file.size || file.size > MAX_PHOTO) fail('invalid_photo');
          const data=new Uint8Array(await file.arrayBuffer());
          try { imageType(data); } catch { fail('invalid_photo'); }
          inputs.push({kind,data,hash:await sha256(data)});
        }
        if(new Set(inputs.map(x=>x.hash)).size!==inputs.length) fail('duplicate_photo',409);
        const matchesReport=report=>report.city===city&&report.claimed_count===count&&report.waste_type===type
          &&Number(report.latitude)===location.selected.latitude&&Number(report.longitude)===location.selected.longitude
          &&locationKey(report.geo_evidence)===locationKey(location)
          &&(report.points_destination==null||(report.points_destination===destination&&report.points_group_id===(groupId||null)));
        const hashesMatch=stored=>stored.length===3&&inputs.every(p=>stored.some(s=>s.kind===p.kind&&s.sha256===p.hash));
        const old=await existingReport(actor.id,nonce);
        if(old) {
          const stored=await photos(old.id);
          if(stored.length!==3)fail('report_processing',409);
          if(!matchesReport(old)||!hashesMatch(stored))fail('idempotency_conflict',409);
          return json({report_id:old.id,already_submitted:true});
        }
        await indexLegacyPhotos();
        const matches=await db('eco_photo_fingerprints',{params:{select:'sha256',sha256:`in.(${inputs.map(x=>x.hash).join(',')})`,limit:'1'}});
        if(!Array.isArray(matches)) fail('photo_verification_unavailable',503);
        if(matches.length) fail('duplicate_photo',409);
        const uploaded=[]; let rpcAttempted=false;
        const removeUnreferenced=async referenced => {
          const ids=new Set(referenced.map(p=>p.drive_file_id));
          await Promise.allSettled(uploaded.filter(p=>!ids.has(p.fileId)).map(p=>deletePrivatePhoto(drive,p.fileId,http)));
        };
        try {
          for(const item of inputs) uploaded.push({kind:item.kind,...await uploadPrivatePhoto(drive,item.data,http)});
          rpcAttempted=true;
          const results=await db('rpc/eco_create_report_geo_v2',{method:'POST',body:{p_actor:actor.id,p_nonce:nonce,p_city:city,p_count:count,p_file_ids:uploaded.map(p=>p.fileId),p_media_types:uploaded.map(p=>p.mimeType),p_hashes:inputs.map(p=>p.hash),p_type:type,p_lat:location.selected.latitude,p_lng:location.selected.longitude,p_geo:location,p_points_destination:destination,p_group_id:groupId}});
          const result=Array.isArray(results) ? results[0] : null;
          if(!result || !UUID.test(result.report_id || '') || typeof result.created!=='boolean') throw new Error('report_create_failed');
          if(!result.created) {
            const referenced=await photos(result.report_id);
            const duplicate=await existingReport(actor.id,nonce);
            if(referenced.length!==3||!duplicate||!matchesReport(duplicate)||!hashesMatch(referenced)) throw new Error('incomplete_existing_report');
            await removeUnreferenced(referenced);
          }
          if(result.created && aiSuggestions!==null) {
            // Advisory data comes from the user's device and may be altered. A human
            // must check the photos; the suggestions never authorize points.
            try {await db('eco_reports',{method:'PATCH',params:{id:`eq.${result.report_id}`,user_id:`eq.${actor.id}`,status:'eq.pending'},prefer:'return=minimal',body:{ai_status:'complete',ai_suggestions:aiSuggestions}});} catch {}
          }
          return json({report_id:result.report_id,already_submitted:!result.created},result.created ? 201 : 200);
        } catch(error) {
          // A duplicate rejection is a rolled-back transaction, so these newly
          // uploaded files are known not to belong to any saved report.
          if(!rpcAttempted || (error instanceof ApiError && error.message==='duplicate_photo')) await removeUnreferenced([]);
          else try {
            // The transaction may have committed despite a lost response. Retain files
            // unless an existing complete report shows exactly which ones are referenced.
            const duplicate=await existingReport(actor.id,nonce);
            if(duplicate) {
              const referenced=await photos(duplicate.id);
              if(referenced.length===3) {
                await removeUnreferenced(referenced);
                if(matchesReport(duplicate)&&hashesMatch(referenced)) return json({report_id:duplicate.id,already_submitted:true});
                fail('idempotency_conflict',409);
              }
            }
          } catch(recoveryError) { if(recoveryError instanceof ApiError && recoveryError.message==='idempotency_conflict') throw recoveryError; }
          throw error;
        }
      }
      if (req.method === 'GET' && path === '/spots') {
        await activeProfile(actor.id);
        const rows=await db('eco_litter_spots',{params:{select:'id,city,latitude,longitude,waste_type,approx_count,status,created_at',or:`(status.eq.approved,user_id.eq.${actor.id})`,order:'created_at.desc',limit:'500'}});
        return json({spots:rows || []});
      }
      if (req.method === 'GET' && path === '/admin/spots') {
        await admin(actor.id);
        const rows=await db('eco_litter_spots',{params:{select:'id,city,latitude,longitude,waste_type,approx_count,status,created_at',status:'eq.pending',order:'created_at.asc',limit:'100'}});
        return json({spots:rows || []});
      }
      if (req.method === 'GET' && path.startsWith('/spot-photo/')) {
        const p=await activeProfile(actor.id), id=requireUuid(path.slice('/spot-photo/'.length));
        const rows=await db('eco_litter_spots',{params:{select:'user_id,status,drive_file_id,media_type',id:`eq.${id}`,limit:'1'}});
        const spot=Array.isArray(rows)?rows[0]:null;
        if (!spot || !(p.is_admin || spot.user_id===actor.id || spot.status==='approved')) fail('not_found',404);
        const source=await readPrivatePhoto(drive,spot.drive_file_id,http);
        return new Response(source.body,{headers:{'Content-Type':spot.media_type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
      }
      if (req.method === 'POST' && path === '/spot') {
        if (config.EXPERIMENTAL_REPORTS !== 'true') fail('feature_not_enabled',503);
        await activeProfile(actor.id);
        const contentType=req.headers.get('content-type') || '';
        if (!/^multipart\/form-data\s*;/i.test(contentType)) fail('invalid_content_type',415);
        const bytes=await boundedBody(req,MAX_PHOTO+256*1024);
        let form;try {form=await new Request('https://upload.invalid/',{method:'POST',headers:{'Content-Type':contentType},body:bytes}).formData();}catch{fail('invalid_input');}
        const nonce=requireUuid(form.get('nonce')), city=form.get('city'), type=form.get('waste_type');
        const latText=form.get('latitude'),lngText=form.get('longitude');
        if(typeof latText!=='string'||typeof lngText!=='string'||!latText.trim()||!lngText.trim())fail('invalid_input');
        const lat=Number(latText),lng=Number(lngText),count=int(Number(form.get('count')),1,10000);
        if(!CITIES.has(city)||!WASTE_TYPES.has(type)||!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180||form.get('consent')!=='true')fail('invalid_input');
        const latitude=Number(lat.toFixed(6)),longitude=Number(lng.toFixed(6));
        const location=locationFrom(form,1);
        if(location.selected.latitude!==latitude||location.selected.longitude!==longitude)fail('location_mismatch');
        const file=form.get('photo');if(!(file instanceof File)||!file.size||file.size>MAX_PHOTO)fail('invalid_photo');
        const data=new Uint8Array(await file.arrayBuffer());try{imageType(data);}catch{fail('invalid_photo');}
        const hash=await sha256(data);
        const matchesRequest=spot=>spot.city===city&&Number(spot.latitude)===latitude&&Number(spot.longitude)===longitude&&spot.waste_type===type&&spot.approx_count===count&&spot.sha256===hash&&locationKey(spot.geo_evidence)===locationKey(location);
        const old=await existingSpot(actor.id,nonce);
        if(old){if(!matchesRequest(old))fail('idempotency_conflict',409);return json({spot_id:old.id,already_submitted:true});}
        await indexLegacyPhotos();
        const matches=await db('eco_photo_fingerprints',{params:{select:'sha256',sha256:`eq.${hash}`,limit:'1'}});
        if(!Array.isArray(matches))fail('photo_verification_unavailable',503);
        if(matches.length)fail('duplicate_photo',409);
        let uploaded=null,rpcAttempted=false;
        try {
          uploaded=await uploadPrivatePhoto(drive,data,http);
          rpcAttempted=true;
          const results=await rpc('eco_create_litter_spot_geo',{p_actor:actor.id,p_nonce:nonce,p_city:city,p_lat:latitude,p_lng:longitude,p_waste_type:type,p_count:count,p_file_id:uploaded.fileId,p_media_type:uploaded.mimeType,p_hash:hash,p_geo:location});
          const result=Array.isArray(results)?results[0]:null;
          if(!result||!UUID.test(result.spot_id||'')||typeof result.created!=='boolean')throw new Error('spot_create_failed');
          if(!result.created) {
            const existing=await existingSpot(actor.id,nonce);
            if(!existing||!matchesRequest(existing))throw new Error('spot_recovery_failed');
            if(existing.drive_file_id!==uploaded.fileId)await deletePrivatePhoto(drive,uploaded.fileId,http).catch(()=>{});
          }
          return json({spot_id:result.spot_id,already_submitted:!result.created},result.created?201:200);
        } catch(error) {
          if(uploaded&&(!rpcAttempted||(error instanceof ApiError&&['duplicate_photo','idempotency_conflict'].includes(error.message)))) {
            await deletePrivatePhoto(drive,uploaded.fileId,http).catch(()=>{});
          } else if(uploaded) try {
            const existing=await existingSpot(actor.id,nonce);
            if(existing) {
              if(existing.drive_file_id!==uploaded.fileId)await deletePrivatePhoto(drive,uploaded.fileId,http).catch(()=>{});
              if(matchesRequest(existing))return json({spot_id:existing.id,already_submitted:true});
              fail('idempotency_conflict',409);
            }
          }catch(recoveryError){if(recoveryError instanceof ApiError&&recoveryError.message==='idempotency_conflict')throw recoveryError;}
          throw error;
        }
      }
      if (req.method === 'POST' && path === '/moderate-spot') {
        await admin(actor.id);const data=await readJson(req),spot=requireUuid(data.spot_id);
        if(!['approved','rejected'].includes(data.verdict))fail('invalid_input');
        await rpc('eco_moderate_litter_spot',{p_actor:actor.id,p_spot:spot,p_verdict:data.verdict});
        return json({ok:true});
      }
      if (req.method === 'POST' && path === '/profile') {
        const data=await readJson(req), name=str(data.display_name,100);
        if (!CITIES.has(data.city)) fail('invalid_city');
        const existing=await profile(actor.id);
        if (existing?.is_blocked) fail('forbidden',403);
        if (!existing) {
          const body={user_id:actor.id,display_name:name,city:data.city};
          // The initial moderator is chosen by server configuration and verified
          // Supabase Auth data, never by profile fields supplied by a client.
          if(initialAdminEmail && actor.email===initialAdminEmail) body.is_admin=true;
          const age=Date.now()-Date.parse(actor.createdAt);
          if(typeof data.referral_code==='string' && UUID.test(data.referral_code) && Number.isFinite(age) && age>=-60000 && age<7*86400000) {
            await rpc('eco_register_invited_profile',{p_actor:actor.id,p_name:name,p_city:data.city,p_admin:body.is_admin===true,p_invite:data.referral_code});
          } else await db('eco_profiles',{method:'POST',prefer:'resolution=ignore-duplicates,return=minimal',body});
        }
        else await db('eco_profiles',{method:'PATCH',params:{user_id:`eq.${actor.id}`},prefer:'return=minimal',body:{display_name:name,city:data.city}});
        return json({profile:await profile(actor.id)});
      }
      if (req.method === 'GET' && path === '/offers') {
        await activeProfile(actor.id);
        const rows=await db('eco_offers',{params:{select:'id,title,value_kurus,price_halfpoints,available,terms,description,image_drive_file_id,partner:eco_partners!inner(name,city,status)',active:'eq.true','partner.status':'eq.approved',available:'gt.0',order:'created_at.desc',limit:'100'}});
        return json({offers:(rows || []).map(({image_drive_file_id,...offer})=>({...offer,has_image:!!image_drive_file_id}))});
      }
      if (req.method === 'GET' && path.startsWith('/offer-photo/')) {
        const p=await activeProfile(actor.id),id=requireUuid(path.slice('/offer-photo/'.length));
        const rows=await db('eco_offers',{params:{select:'image_drive_file_id,image_media_type,active,partner:eco_partners!inner(owner_id,status)',id:`eq.${id}`,limit:'1'}});
        const offer=Array.isArray(rows)?rows[0]:null;
        if(!offer?.image_drive_file_id || !(p.is_admin||offer.partner?.owner_id===actor.id||(offer.active&&offer.partner?.status==='approved')))fail('not_found',404);
        const source=await readPrivatePhoto(drive,offer.image_drive_file_id,http);
        return new Response(source.body,{headers:{'Content-Type':offer.image_media_type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
      }
      if (req.method === 'GET' && path === '/my-vouchers') {
        await activeProfile(actor.id);
        const rows=await db('eco_vouchers',{params:{select:'id,offer_id,status,created_at,redeemed_at,funding_group_id,offer:eco_offers(title,value_kurus,partner:eco_partners(name,city))',user_id:`eq.${actor.id}`,order:'created_at.desc',limit:'100'}});
        return json({vouchers:rows || []});
      }
      if (req.method === 'GET' && path.startsWith('/voucher-code/')) {
        await activeProfile(actor.id);const id=requireUuid(path.slice('/voucher-code/'.length));
        const code=await rpc('eco_get_voucher_code',{p_actor:actor.id,p_voucher:id});
        if(typeof code!=='string'||!/^[0-9a-f]{32}$/.test(code)) fail('voucher_unavailable',404);
        return json({voucher_id:id,code});
      }
      if (req.method === 'POST' && path === '/issue-voucher') {
        await activeProfile(actor.id);const data=await readJson(req),offer=requireUuid(data.offer_id),requestId=requireUuid(data.request_id);
        const rows=await rpc('eco_issue_voucher_managed',{p_actor:actor.id,p_offer:offer,p_request:requestId});
        const issued=Array.isArray(rows)?rows[0]:null;
        if(!issued||!UUID.test(issued.voucher_id||'')||!/^[0-9a-f]{32}$/.test(issued.code||''))fail('request_failed',503);
        return json({voucher_id:issued.voucher_id,code:issued.code});
      }
      if (req.method === 'POST' && path === '/issue-group-voucher') {
        await activeProfile(actor.id);const data=await readJson(req),group=requireUuid(data.group_id),offer=requireUuid(data.offer_id),requestId=requireUuid(data.request_id);
        const rows=await rpc('eco_issue_group_voucher',{p_actor:actor.id,p_group:group,p_offer:offer,p_request:requestId});
        const issued=Array.isArray(rows)?rows[0]:null;
        if(!issued||!UUID.test(issued.voucher_id||'')||!/^[0-9a-f]{32}$/.test(issued.code||''))fail('request_failed',503);
        return json({voucher_id:issued.voucher_id,code:issued.code});
      }
      if (req.method === 'POST' && path === '/redeem-voucher') {
        await activeProfile(actor.id);const data=await readJson(req);
        if(typeof data.code!=='string'||!/^[0-9a-f]{32}$/.test(data.code))fail('invalid_input');
        const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data.code)));
        const digest=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
        await rpc('eco_redeem_voucher',{p_actor:actor.id,p_digest:digest});
        return json({ok:true});
      }
      if (req.method === 'POST' && path === '/vote') {
        await activeProfile(actor.id); const data=await readJson(req);
        const report=requireUuid(data.report_id);
        if (!['yes','no','unsure'].includes(data.choice)) fail('invalid_input');
        await rpc('eco_record_vote',{p_actor:actor.id,p_report:report,p_choice:data.choice});
        return json({ok:true});
      }
      if (req.method === 'POST' && path === '/moderate-report') {
        await admin(actor.id); const data=await readJson(req), report=requireUuid(data.report_id);
        if (!['approved','rejected'].includes(data.verdict)) fail('invalid_input');
        const count=int(data.count,0,100);
        await rpc('eco_moderate_report',{p_actor:actor.id,p_report:report,p_verdict:data.verdict,p_count:count});
        return json({ok:true});
      }
      if (req.method === 'POST' && path === '/partner') {
        await activeProfile(actor.id); const data=await readJson(req), name=str(data.name,100);
        if (!CITIES.has(data.city)) fail('invalid_city');
        const rows=await db('eco_partners',{method:'POST',prefer:'return=representation',body:{owner_id:actor.id,name,city:data.city}});
        return json({partner:Array.isArray(rows) ? rows[0] : null},201);
      }
      if (req.method === 'POST' && path === '/partner-status') {
        await admin(actor.id); const data=await readJson(req), id=requireUuid(data.partner_id);
        if (!['approved','rejected','suspended'].includes(data.status)) fail('invalid_input');
        const rows=await db('eco_partners',{method:'PATCH',params:{id:`eq.${id}`},prefer:'return=representation',body:{status:data.status}});
        if (!Array.isArray(rows) || rows.length !== 1) fail('not_found',404);
        return json({ok:true});
      }
      if (req.method === 'POST' && (path === '/offer'||path === '/offer-update')) {
        await activeProfile(actor.id);
        const partners=await db('eco_partners',{params:{select:'id,status',owner_id:`eq.${actor.id}`,limit:'1'}});
        const partner=Array.isArray(partners) ? partners[0] : null;
        if (!partner || partner.status !== 'approved') fail('forbidden',403);
        let data,photo=null;
        const contentType=req.headers.get('content-type')||'';
        if(/^multipart\/form-data\s*;/i.test(contentType)) {
          const bytes=await boundedBody(req,MAX_PHOTO+128*1024);
          let form;try{form=await new Request('https://upload.invalid/',{method:'POST',headers:{'Content-Type':contentType},body:bytes}).formData();}catch{fail('invalid_input');}
          data={title:form.get('title'),value_kurus:Number(form.get('value_kurus')),price_halfpoints:Number(form.get('price_halfpoints')),available:Number(form.get('available')),terms:form.get('terms'),description:form.get('description'),offer_id:form.get('offer_id')};
          const file=form.get('photo');
          if(file instanceof File && file.size){if(file.size>MAX_PHOTO)fail('invalid_photo');photo=new Uint8Array(await file.arrayBuffer());try{imageType(photo);}catch{fail('invalid_photo');}}
        } else data=await readJson(req);
        const title=str(data.title,150), value=int(data.value_kurus,1,10_000_000), price=int(data.price_halfpoints,1,1_000_000), available=int(data.available,1,100_000);
        const terms=typeof data.terms === 'string' && data.terms.length <= 4000 ? data.terms : fail('invalid_input');
        const description=typeof data.description==='string'&&data.description.length<=4000?data.description.trim():data.description===undefined?'':fail('invalid_input');
        const id=path==='/offer-update'?requireUuid(data.offer_id):null;
        let existing=null;
        if(id){const found=await db('eco_offers',{params:{select:'id,image_drive_file_id',id:`eq.${id}`,partner_id:`eq.${partner.id}`,limit:'1'}});existing=Array.isArray(found)?found[0]:null;if(!existing)fail('not_found',404);}
        const uploaded=photo?await uploadPrivatePhoto(drive,photo,http):null;
        const body={title,value_kurus:value,price_halfpoints:price,available,terms,description};
        if(uploaded){body.image_drive_file_id=uploaded.fileId;body.image_media_type=uploaded.mimeType;}
        if(!id){body.partner_id=partner.id;body.active=true;}
        const rows=await db('eco_offers',{method:id?'PATCH':'POST',params:id?{id:`eq.${id}`,partner_id:`eq.${partner.id}`}:{},prefer:'return=representation',body});
        if(!Array.isArray(rows)||!rows[0])fail('request_failed',503);
        if(uploaded&&existing?.image_drive_file_id)await deletePrivatePhoto(drive,existing.image_drive_file_id,http).catch(()=>{});
        const {image_drive_file_id,image_media_type,...safe}=rows[0];
        return json({offer:{...safe,has_image:!!image_drive_file_id}},id?200:201);
      }
      fail('not_found',404);
    } catch (error) {
      if (error instanceof ApiError) return json({error:error.message},error.status);
      return json({error:'server_unavailable'},503);
    }
  };
}
