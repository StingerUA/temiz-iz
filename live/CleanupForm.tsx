import {newRequestId} from './request-id.mjs';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Camera} from 'lucide-react';
import {CameraDialog,type CameraText} from './camera';
import {analysePhoto} from './analyse';
import {geoText,LocationPicker,useLocationSelection,wasteTypes,type Lang,type WasteType} from './LocationPicker';
import {correctionAllowed,type CaptureFix} from './geo';
import {PROVINCE_NAMES} from './provinces';

type Request=(path:string,options?:RequestInit)=>Promise<Record<string,unknown>>;
type Copy={cleanup:string;aiNote:string;before:string;after:string;disposal:string;city:string;count:string;submit:string;processing:string;error:string;pointsDestination:string;personalPoints:string;groupPoints:string};
type PhotoCopy={take:string;change:string};
type Captured={file:File;fix:CaptureFix};

function UploadPhoto({photo,label,take,change,disabled,onOpen}:{photo:Captured|null;label:string;take:string;change:string;disabled:boolean;onOpen:()=>void}){
 const [preview,setPreview]=useState<string|null>(null);
 useEffect(()=>{if(!photo){setPreview(null);return;}const url=URL.createObjectURL(photo.file);setPreview(url);return()=>URL.revokeObjectURL(url);},[photo]);
 return <button type="button" className={'upload-card'+(preview?' has-preview':'')} disabled={disabled} onClick={onOpen} aria-label={label+': '+(photo?change:take)}>
  {preview?<img className="upload-preview" src={preview} alt=""/>:<span className="upload-icon"><Camera size={20}/></span>}
  <strong>{label}</strong><span className="upload-change">{photo?change:take}</span>
 </button>;
}

export function CleanupForm({lang,text,photoText,cameraText,defaultCity,userId,group,request,onDone}:{lang:Lang;text:Copy;photoText:PhotoCopy;cameraText:CameraText;defaultCity:string;userId:string;group:{id:string;name:string}|null;request:Request;onDone:()=>void}){
 const t=text,g=geoText[lang],geo=useLocationSelection();
 // If membership changes while the form is open, never submit a stale group destination.
 const [pointsDestination,setPointsDestination]=useState<'personal'|'group'>('personal');
 useEffect(()=>{if(!group&&pointsDestination==='group')setPointsDestination('personal');},[group,pointsDestination]);
 const effectivePointsDestination=group&&pointsDestination==='group'?'group':'personal';
 const [city,setCity]=useState(defaultCity),[wasteType,setWasteType]=useState<WasteType>('mixed'),[count,setCount]=useState(1),[consent,setConsent]=useState(false);
 const [photos,setPhotos]=useState<(Captured|null)[]>([null,null,null]),[slot,setSlot]=useState<number|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const attempt=useRef<{signature:string;nonce:string}|null>(null);
 const fixes=photos.flatMap(p=>p?[p.fix]:[]),locationReady=!!geo.origin&&!!geo.selected&&correctionAllowed(geo.origin,geo.selected,fixes);
 async function submit(e:FormEvent){
  e.preventDefault();if(busy||photos.some(p=>!p)||!consent||!locationReady||!geo.selected||!geo.origin)return;
  setBusy(true);setMessage('');
  const signature=JSON.stringify({userId,city,wasteType,count,pointsDestination:effectivePointsDestination,groupId:effectivePointsDestination==='group'?group?.id:null,selected:geo.selected,origin:geo.origin,photos:photos.map(p=>p!.fix)});
  if(attempt.current?.signature!==signature)attempt.current={signature,nonce:newRequestId()};
  const nonce=attempt.current.nonce;
  try{
   const ai=await analysePhoto(photos[0]!.file);const form=new FormData();
   form.set('nonce',nonce);form.set('city',city);form.set('count',String(count));form.set('waste_type',wasteType);form.set('consent','true');
   form.set('points_destination',effectivePointsDestination);if(effectivePointsDestination==='group'&&group)form.set('group_id',group.id);
   form.set('location',JSON.stringify({selected:geo.selected,origin:geo.origin,photos:photos.map(p=>p!.fix)}));
   form.set('ai_status',ai.status);form.set('ai_suggestions',JSON.stringify(ai.predictions));
   (['before','after','disposal'] as const).forEach((kind,i)=>form.set(kind,photos[i]!.file));
   await request('/report',{method:'POST',body:form});attempt.current=null;onDone();
  }catch(error){const code=error instanceof Error?error.message:'';setMessage(code==='location_mismatch'?g.far:code==='location_required'?g.noLocation:code==='duplicate_photo'?({tr:'Bu fotoğraf daha önce gönderilmiş.',ru:'Эта фотография уже отправлялась.',en:'This photo was already submitted.'} as const)[lang]:t.error);}
  finally{setBusy(false);}
 }
 return <div className="content-narrow"><div className="page-heading"><h1>{t.cleanup}</h1><p>{t.aiNote}</p></div>
  <form className="form-panel" onSubmit={e=>void submit(e)}>
   <LocationPicker lang={lang} geo={geo} photos={fixes}/>
   {!locationReady&&!geo.loading&&<p className="field-hint">{g.noLocation}</p>}
   <div className="upload-grid">{(['before','after','disposal'] as const).map((kind,i)=><UploadPhoto key={kind} photo={photos[i]} label={t[kind]} take={photoText.take} change={photoText.change} disabled={!locationReady||busy} onOpen={()=>setSlot(i)}/>)}</div>
   <label className="field"><span>{t.pointsDestination}</span><select value={effectivePointsDestination} onChange={e=>setPointsDestination(e.target.value as 'personal'|'group')}><option value="personal">{t.personalPoints}</option>{group&&<option value="group">{t.groupPoints} · {group.name}</option>}</select></label>
   <label className="field"><span>{t.city}</span><select value={city} onChange={e=>setCity(e.target.value)}>{PROVINCE_NAMES.map(c=><option key={c}>{c}</option>)}</select></label>
   <div className="spot-coordinates"><label className="field"><span>{g.wasteType}</span><select value={wasteType} onChange={e=>setWasteType(e.target.value as WasteType)}>{wasteTypes.map(x=><option key={x} value={x}>{g[x]}</option>)}</select></label>
    <label className="field"><span>{t.count}</span><input type="number" min="1" max="100" required value={count} onChange={e=>setCount(Number(e.target.value))}/></label></div>
   <label className="check-line"><input type="checkbox" required checked={consent} onChange={e=>setConsent(e.target.checked)}/>{g.geoConsent}</label>
   <button className="primary-button" disabled={busy||photos.some(p=>!p)||!consent||!locationReady}>{busy?t.processing:t.submit}</button>
   {message&&<p className="live-message" role="status">{message}</p>}
  </form>
  {slot!==null&&geo.selected&&<CameraDialog text={cameraText} geoText={g} point={geo.selected} label={t[(['before','after','disposal'] as const)[slot]]} onCapture={(file,fix)=>setPhotos(old=>old.map((p,i)=>i===slot?{file,fix}:p))} onClose={()=>setSlot(null)}/>}
 </div>;
}
