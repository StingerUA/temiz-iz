import {uploadPrivatePhoto, readPrivatePhoto, deletePrivatePhoto, imageType} from './drive.mjs';

// Server-side API. Never expose SUPABASE_SERVICE_ROLE_KEY to a client.
// All identities below come from Supabase Auth's verified /user response.
const CITIES = new Set(['Adana', 'Aydın', 'İzmir']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_JSON = 16 * 1024;
const MAX_PHOTO = 5 * 1024 * 1024;
const PHOTO_KINDS = ['before','after','disposal'];
// Untrusted client-side suggestions only. They never determine a decision or points.
const AI_CLASSES = new Set(['bottle','wine glass','cup','fork','knife','spoon','bowl','banana','apple','sandwich','orange','broccoli','carrot','hot dog','pizza','donut','cake','backpack','handbag','book','cell phone','scissors','toothbrush','vase']);
const SAFE_DB_ERRORS = new Set(['forbidden','profile_required','invalid_report','invalid_photos','duplicate_photo','idempotency_conflict','vote_not_allowed','already_decided','invalid_count','incomplete_photos','offer_unavailable','insufficient_points','voucher_unavailable']);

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
    return {id:data.id,email:typeof data.email==='string'?data.email.trim().toLowerCase():''};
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
    const records=await db('eco_profiles',{params:{select:'user_id,display_name,city,is_admin,is_blocked',user_id:`eq.${id}`,limit:'1'}});
    return Array.isArray(records) ? records[0] || null : null;
  }
  async function activeProfile(id) {
    const p=await profile(id); if (!p || p.is_blocked) fail('profile_required', 403); return p;
  }
  async function admin(id) { const p=await activeProfile(id); if (!p.is_admin) fail('forbidden',403); }
  async function rpc(name, body) { return await db(`rpc/${name}`,{method:'POST',body}); }
  async function existingReport(actor,nonce) {
    const rows=await db('eco_reports',{params:{select:'id,city,claimed_count,status',user_id:`eq.${actor}`,client_nonce:`eq.${nonce}`,limit:'1'}});
    return Array.isArray(rows) ? rows[0] || null : null;
  }
  async function photos(reportId) {
    const rows=await db('eco_report_photos',{params:{select:'kind,drive_file_id,media_type',report_id:`eq.${reportId}`}});
    return Array.isArray(rows) ? rows : [];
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
        return json({profile:p,balance_halfpoints:balance});
      }
      if (req.method === 'GET' && path === '/my-reports') {
        await activeProfile(actor.id);
        const rows=await db('eco_reports',{params:{select:'id,city,claimed_count,approved_count,status,ai_status,created_at,decided_at',user_id:`eq.${actor.id}`,order:'created_at.desc',limit:'100'}});
        return json({reports:rows || []});
      }
      if (req.method === 'GET' && path === '/review-queue') {
        await activeProfile(actor.id);
        const rows=await db('eco_reports',{params:{select:'id,user_id,city,claimed_count,status,ai_status,ai_suggestions,created_at,photos:eco_report_photos(kind)',user_id:`neq.${actor.id}`,status:'eq.pending',order:'created_at.asc',limit:'100'}});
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
        const rows=await db('eco_reports',{params:{select:'id,user_id,city,claimed_count,status,ai_status,ai_suggestions,created_at,votes:eco_votes(choice),photos:eco_report_photos(kind)',status:'eq.pending',order:'created_at.asc',limit:'100'}});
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
        const rows=await db('eco_offers',{params:{select:'id,title,value_kurus,price_halfpoints,available,terms,active,created_at',partner_id:`eq.${partner.id}`,order:'created_at.desc',limit:'100'}});
        return json({offers:rows || []});
      }
      if (req.method === 'GET' && path === '/admin/partners') {
        await admin(actor.id);
        const rows=await db('eco_partners',{params:{select:'id,name,city,status,created_at',status:'eq.pending',order:'created_at.asc',limit:'100'}});
        return json({partners:rows || []});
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
        const nonce=requireUuid(form.get('nonce')),city=form.get('city'),count=int(Number(form.get('count')),1,100);
        if (!CITIES.has(city) || form.get('consent') !== 'true') fail('invalid_input');
        let aiSuggestions=null;const aiRaw=form.get('ai_suggestions');
        if(form.get('ai_status')==='complete' && typeof aiRaw==='string' && aiRaw.length<=4096) {
          try {const parsed=JSON.parse(aiRaw);
            if(Array.isArray(parsed)&&parsed.length<=12&&parsed.every(x=>x&&typeof x.name==='string'&&typeof x.score==='number'&&Number.isFinite(x.score)&&x.score>=0&&x.score<=1))
              aiSuggestions=parsed.filter(x=>AI_CLASSES.has(x.name)).map(x=>({name:x.name,score:Math.round(x.score*1000)/1000}));
          } catch {}
        }
        const old=await existingReport(actor.id,nonce);
        if(old) {
          if(old.city!==city || old.claimed_count!==count) fail('idempotency_conflict',409);
          if((await photos(old.id)).length!==3) fail('report_processing',409);
          return json({report_id:old.id,already_submitted:true});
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
          const results=await db('rpc/eco_create_report_with_hashes',{method:'POST',body:{p_actor:actor.id,p_nonce:nonce,p_city:city,p_count:count,p_file_ids:uploaded.map(p=>p.fileId),p_media_types:uploaded.map(p=>p.mimeType),p_hashes:inputs.map(p=>p.hash)}});
          const result=Array.isArray(results) ? results[0] : null;
          if(!result || !UUID.test(result.report_id || '') || typeof result.created!=='boolean') throw new Error('report_create_failed');
          if(!result.created) {
            const referenced=await photos(result.report_id);
            if(referenced.length!==3) throw new Error('incomplete_existing_report');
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
                if(duplicate.city===city && duplicate.claimed_count===count) return json({report_id:duplicate.id,already_submitted:true});
                fail('idempotency_conflict',409);
              }
            }
          } catch(recoveryError) { if(recoveryError instanceof ApiError && recoveryError.message==='idempotency_conflict') throw recoveryError; }
          throw error;
        }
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
          await db('eco_profiles',{method:'POST',prefer:'resolution=ignore-duplicates,return=minimal',body});
        }
        else await db('eco_profiles',{method:'PATCH',params:{user_id:`eq.${actor.id}`},prefer:'return=minimal',body:{display_name:name,city:data.city}});
        return json({profile:await profile(actor.id)});
      }
      if (req.method === 'GET' && path === '/offers') {
        await activeProfile(actor.id);
        const rows=await db('eco_offers',{params:{select:'id,title,value_kurus,price_halfpoints,available,terms,partner:eco_partners!inner(name,city,status)',active:'eq.true','partner.status':'eq.approved',available:'gt.0',order:'created_at.desc',limit:'100'}});
        return json({offers:rows || []});
      }
      if (req.method === 'GET' && path === '/my-vouchers') {
        await activeProfile(actor.id);
        const rows=await db('eco_vouchers',{params:{select:'id,offer_id,status,created_at,redeemed_at,offer:eco_offers(title,value_kurus,partner:eco_partners(name,city))',user_id:`eq.${actor.id}`,order:'created_at.desc',limit:'100'}});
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
      if (req.method === 'POST' && path === '/offer') {
        await activeProfile(actor.id); const data=await readJson(req);
        const partners=await db('eco_partners',{params:{select:'id,status',owner_id:`eq.${actor.id}`,limit:'1'}});
        const partner=Array.isArray(partners) ? partners[0] : null;
        if (!partner || partner.status !== 'approved') fail('forbidden',403);
        const title=str(data.title,150), value=int(data.value_kurus,1,10_000_000), price=int(data.price_halfpoints,1,1_000_000), available=int(data.available,1,100_000);
        const terms=typeof data.terms === 'string' && data.terms.length <= 4000 ? data.terms : fail('invalid_input');
        const rows=await db('eco_offers',{method:'POST',prefer:'return=representation',body:{partner_id:partner.id,title,value_kurus:value,price_halfpoints:price,available,terms,active:true}});
        return json({offer:Array.isArray(rows) ? rows[0] : null},201);
      }
      fail('not_found',404);
    } catch (error) {
      if (error instanceof ApiError) return json({error:error.message},error.status);
      return json({error:'server_unavailable'},503);
    }
  };
}
