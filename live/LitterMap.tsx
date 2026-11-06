import {newRequestId} from './request-id.mjs';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {CameraDialog,type CameraText} from './camera';
import {checkSpotPhoto,type SpotCheck} from './spot-validation';
import {geoText,useLocationSelection} from './LocationPicker';
import {correctionAllowed,type CaptureFix} from './geo';
import {PROVINCE_NAMES,PROVINCE_CENTERS} from './provinces';

type Lang='tr'|'ru'|'en';
type Spot={id:string;city:string;latitude:number;longitude:number;waste_type:string;approx_count:number;status:string};
type Request=(path:string,options?:RequestInit)=>Promise<Record<string,unknown>>;
type Props={lang:Lang;defaultCity:string;userId:string;request:Request;cameraText:CameraText;onOpenPhoto:(src:string,label:string)=>void};
const centers=PROVINCE_CENTERS;
const text={
 tr:{title:'Atık haritası',intro:'Haritada bir yer işaretle, atığın türünü ve yaklaşık miktarını yaz. Kayıt, kontrol edildikten sonra başkalarına gösterilir.',photo:'Atığın fotoğrafı',take:'Fotoğraf çek',retake:'Yeniden çek',city:'Şehir',type:'Atık türü',count:'Yaklaşık parça sayısı',pick:'Haritaya dokunarak konumu seç',latitude:'Enlem',longitude:'Boylam',consent:'Konumun ve fotoğrafın incelenmesini ve onaylanırsa gösterilmesini kabul ediyorum.',submit:'İncelemeye gönder',checking:'Fotoğraf cihazında kontrol ediliyor…',face:'Fotoğrafta yüz algılandı. Lütfen yüzleri kadraja almadan yeniden çek.',no_litter:'Atık algılanamadı. Lütfen atığı daha yakından ve net olarak yeniden çek.',unavailable:'Fotoğraf kontrolü şu anda kullanılamıyor. İnternet bağlantını kontrol edip tekrar dene.',ready:'Ön kontrol tamamlandı. Kayıt yine bir insan tarafından incelenecek.',retry:'Kontrolü tekrar dene',sent:'Kayıt gönderildi. Onaydan sonra haritada görünür.',error:'Kayıt gönderilemedi. Lütfen tekrar dene.',duplicate:'Bu fotoğraf daha önce gönderildi. Lütfen yeni bir fotoğraf çek.',pending:'İnceleniyor',approved:'Onaylandı',rejected:'Reddedildi',details:'Kayıt ayrıntıları',review:'Atık konumları',empty:'İncelenecek kayıt yok.',approve:'Onayla',reject:'Reddet',plastic:'Plastik',glass:'Cam',metal:'Metal',paper:'Kağıt',mixed:'Karışık',other:'Diğer',mapAttribution:'Harita',mapHint:'Harita yüklenmezse konumu enlem ve boylamla da girebilirsin.'},
 ru:{title:'Карта мусора',intro:'Отметьте место на карте, укажите тип и примерное количество. Заявка станет видна другим после проверки.',photo:'Фото мусора',take:'Сделать фото',retake:'Переснять',city:'Город',type:'Тип мусора',count:'Примерное количество предметов',pick:'Нажмите на карту, чтобы выбрать место',latitude:'Широта',longitude:'Долгота',consent:'Я согласен на проверку фотографии и координат и их показ другим после одобрения.',submit:'Отправить на проверку',checking:'Проверяем фото на устройстве…',face:'На фото обнаружено лицо. Переснимите, чтобы лица не попали в кадр.',no_litter:'ИИ не смог распознать мусор. Подойдите ближе и переснимите его.',unavailable:'Проверка фото сейчас недоступна. Проверьте интернет и попробуйте ещё раз.',ready:'Предварительная проверка пройдена. Заявку также проверит человек.',retry:'Повторить проверку',sent:'Заявка отправлена. После одобрения место появится у других на карте.',error:'Не удалось отправить заявку. Попробуйте ещё раз.',duplicate:'Эта фотография уже отправлялась. Сделайте новый снимок.',pending:'На проверке',approved:'Одобрено',rejected:'Отклонено',details:'Информация о месте',review:'Отметки мусора',empty:'Нет заявок для проверки.',approve:'Одобрить',reject:'Отклонить',plastic:'Пластик',glass:'Стекло',metal:'Металл',paper:'Бумага',mixed:'Смешанный',other:'Другое',mapAttribution:'Карта',mapHint:'Если карта не загружается, можно ввести широту и долготу вручную.'},
 en:{title:'Litter map',intro:'Choose a location on the map and enter the type and approximate count. People will see it after review.',photo:'Litter photo',take:'Take photo',retake:'Retake',city:'City',type:'Waste type',count:'Approximate number of items',pick:'Tap the map to choose the location',latitude:'Latitude',longitude:'Longitude',consent:'I agree to the photo and coordinates being reviewed and shown after approval.',submit:'Send for review',checking:'Checking the photo on your device…',face:'A face was detected. Retake the photo without faces.',no_litter:'The AI could not identify litter. Move closer and retake the photo.',unavailable:'Photo checking is unavailable. Check your connection and try again.',ready:'Pre-check complete. A person will still review the report.',retry:'Retry photo check',sent:'Submitted. Others will see the location after approval.',error:'Could not send the report. Please try again.',duplicate:'This photo has already been submitted. Take a new photo.',pending:'Under review',approved:'Approved',rejected:'Rejected',details:'Location details',review:'Litter locations',empty:'No reports to review.',approve:'Approve',reject:'Reject',plastic:'Plastic',glass:'Glass',metal:'Metal',paper:'Paper',mixed:'Mixed',other:'Other',mapAttribution:'Map',mapHint:'If the map cannot load, enter latitude and longitude manually.'}
} as const;
const types=['plastic','glass','metal','paper','mixed','other'] as const;
const statusLabel=(t:typeof text[Lang],status:string)=>status==='approved'?t.approved:status==='rejected'?t.rejected:t.pending;

export function LitterMap({lang,defaultCity,userId,request,cameraText,onOpenPhoto}:Props){
 const t=text[lang],g=geoText[lang],geo=useLocationSelection(),container=useRef<HTMLDivElement>(null),map=useRef<L.Map|null>(null),layer=useRef<L.LayerGroup|null>(null);
 const choose=useRef(geo.choose);choose.current=geo.choose;
 const [city,setCity]=useState(defaultCity in centers?defaultCity:'Adana'),[wasteType,setWasteType]=useState<typeof types[number]>('plastic');
 const [count,setCount]=useState(1),[consent,setConsent]=useState(false);
 const [photo,setPhoto]=useState<File|null>(null),[preview,setPreview]=useState<string|null>(null),[camera,setCamera]=useState(false);
 const [photoFix,setPhotoFix]=useState<CaptureFix|null>(null),photoFixRef=useRef<CaptureFix|null>(null);photoFixRef.current=photoFix;
 const [check,setCheck]=useState<SpotCheck|'idle'|'checking'>('idle'),[retry,setRetry]=useState(0);
 const [spots,setSpots]=useState<Spot[]>([]),[selected,setSelected]=useState<Spot|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const attempt=useRef<{signature:string;nonce:string}|null>(null);
 const latitude=geo.selected?.latitude??NaN,longitude=geo.selected?.longitude??NaN;
 const coordinatesOk=!!geo.origin&&!!geo.selected&&correctionAllowed(geo.origin,geo.selected,photoFix?[photoFix]:[]);
 const load=async()=>{const data=await request('/spots');setSpots(data.spots as Spot[]);};
 useEffect(()=>{let active=true;request('/spots').then(data=>{if(active)setSpots(data.spots as Spot[]);}).catch(()=>{if(active)setMessage(t.error);});return()=>{active=false;};},[request]);
 useEffect(()=>{
  if(!container.current)return;
  const current=L.map(container.current,{scrollWheelZoom:false}).setView(centers[city]||centers.Adana,13);map.current=current;
  // The tile service needs the application origin as a Referer; retain the
  // stricter no-referrer policy for authentication pages and other requests.
  const Tile=L.TileLayer.extend({_initTile(tile:HTMLImageElement){(L.TileLayer.prototype as any)._initTile.call(this,tile);tile.referrerPolicy='strict-origin-when-cross-origin';}});
  new Tile('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(current);
  layer.current=L.layerGroup().addTo(current);
  current.on('click',(e:L.LeafletMouseEvent)=>{choose.current({latitude:e.latlng.lat,longitude:e.latlng.lng},photoFixRef.current?[photoFixRef.current]:[]);setSelected(null);});
  return()=>{current.remove();map.current=null;layer.current=null;};
 },[]);
 useEffect(()=>{map.current?.setView(centers[city]||centers.Adana,13);},[city]);
 useEffect(()=>{
  if(!layer.current)return;layer.current.clearLayers();
  for(const spot of spots){
   const marker=L.circleMarker([Number(spot.latitude),Number(spot.longitude)],{radius:9,color:spot.status==='approved'?'#126b42':'#a66d11',fillOpacity:.75,bubblingMouseEvents:false});
   marker.on('click',()=>setSelected(spot));marker.addTo(layer.current);
  }
  if(geo.origin)L.circle([geo.origin.latitude,geo.origin.longitude],{radius:100,color:'#22835d',weight:1,fillOpacity:.07,interactive:false}).addTo(layer.current);
  if(coordinatesOk)L.circleMarker([latitude,longitude],{radius:11,color:'#0d78a0',fillColor:'#87d9df',fillOpacity:.8,bubblingMouseEvents:false}).addTo(layer.current);
 },[spots,latitude,longitude,geo.origin,coordinatesOk]);
 useEffect(()=>{if(geo.origin)map.current?.setView([geo.origin.latitude,geo.origin.longitude],17);},[geo.origin]);
 useEffect(()=>{
  if(!photo){setPreview(null);setCheck('idle');return;}
  const url=URL.createObjectURL(photo);setPreview(url);return()=>URL.revokeObjectURL(url);
 },[photo]);
 useEffect(()=>{
  if(!photo)return;
  const controller=new AbortController();setCheck('checking');
  checkSpotPhoto(photo,controller.signal).then(result=>{if(!controller.signal.aborted)setCheck(result);}).catch(()=>{if(!controller.signal.aborted)setCheck('unavailable');});
  return()=>controller.abort();
 },[photo,retry]);
 async function submit(e:FormEvent){
  e.preventDefault();if(busy||!photo||!photoFix||!geo.origin||!geo.selected||check!=='ready'||!coordinatesOk||!consent)return;
  setBusy(true);setMessage('');
  const signature=JSON.stringify({userId,city,wasteType,count,selected:geo.selected,origin:geo.origin,photo:photoFix});
  if(attempt.current?.signature!==signature)attempt.current={signature,nonce:newRequestId()};
  const nonce=attempt.current.nonce;
  const form=new FormData();form.set('nonce',nonce);form.set('city',city);form.set('latitude',String(latitude));form.set('longitude',String(longitude));form.set('waste_type',wasteType);form.set('count',String(count));form.set('consent','true');form.set('photo',photo);form.set('location',JSON.stringify({selected:geo.selected,origin:geo.origin,photos:[photoFix]}));
  try{
   await request('/spot',{method:'POST',body:form});attempt.current=null;
   setPhoto(null);setPhotoFix(null);setCheck('idle');setConsent(false);setMessage(t.sent);void geo.locate();
   // A refresh failure must not make a committed submission look like failure.
   try{await load();}catch{}
  }catch(error){setMessage(error instanceof Error&&error.message==='duplicate_photo'?t.duplicate:error instanceof Error&&error.message==='location_mismatch'?g.far:error instanceof Error&&error.message==='location_required'?g.noLocation:t.error);}
  finally{setBusy(false);}
 }
 return <div className="content-narrow spot-page"><div className="page-heading"><h1>{t.title}</h1><p>{t.intro}</p></div>
  <div className="spot-map-label">{t.pick}</div><div className="spot-map" ref={container} aria-label={t.pick}/><p className="field-hint">{g.hint}</p>
  {geo.loading?<p role="status" className="field-hint">{g.locating}</p>:geo.origin?<p className="field-hint">{g.accuracy}: ±{Math.ceil(geo.origin.accuracy)} {g.meters}</p>:null}
  {geo.error&&<p role="status" className="location-error">{g[geo.error]}</p>}{!geo.origin&&!geo.loading&&<button type="button" className="small-secondary" onClick={()=>void geo.locate()}>{g.retry}</button>}
  {selected&&<div className="spot-detail"><div><strong>{t.details}</strong><p>{selected.city} · {t[selected.waste_type as typeof types[number]]||selected.waste_type} · {selected.approx_count} · {statusLabel(t,selected.status)}</p></div><button type="button" className="spot-detail-image" onClick={()=>onOpenPhoto('/api/app/spot-photo/'+selected.id,t.photo)}><img src={'/api/app/spot-photo/'+selected.id} alt={t.photo}/></button></div>}
  <form className="form-panel live-section" onSubmit={submit}>
   <label className="field"><span>{t.city}</span><select value={city} onChange={e=>setCity(e.target.value)}>{PROVINCE_NAMES.map(c=><option key={c}>{c}</option>)}</select></label>
   {!coordinatesOk&&!geo.loading&&<p className="field-hint">{g.noLocation}</p>}
   <div className="spot-coordinates"><label className="field"><span>{t.type}</span><select value={wasteType} onChange={e=>setWasteType(e.target.value as typeof types[number])}>{types.map(x=><option value={x} key={x}>{t[x]}</option>)}</select></label><label className="field"><span>{t.count}</span><input type="number" min="1" max="10000" required value={count} onChange={e=>setCount(Number(e.target.value))}/></label></div>
   <button type="button" className={'upload-card spot-upload'+(preview?' has-preview':'')} disabled={!coordinatesOk||busy} aria-label={t.photo+': '+(photo?t.retake:t.take)} onClick={()=>setCamera(true)}>{preview?<img className="upload-preview" src={preview} alt=""/>:null}<strong>{t.photo}</strong><span className="upload-change">{photo?t.retake:t.take}</span></button>
   {check!=='idle'&&<p className={'spot-check '+(check==='ready'?'ok':'')} role="status">{t[check]}</p>}
   {check==='unavailable'&&<button type="button" className="small-secondary" onClick={()=>setRetry(x=>x+1)}>{t.retry}</button>}
   <label className="check-line"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/>{t.consent} {g.geoConsent}</label>
   <button className="primary-button" disabled={busy||!photo||!photoFix||check!=='ready'||!consent||!coordinatesOk}>{t.submit}</button>
   {message&&<p role="status" className="live-message">{message}</p>}
  </form>
  {camera&&geo.selected&&<CameraDialog text={cameraText} geoText={g} point={geo.selected} label={t.photo} onCapture={(file,fix)=>{setCheck('checking');setPhoto(file);setPhotoFix(fix);}} onClose={()=>setCamera(false)}/>}
 </div>;
}

export function AdminSpots({lang,request,onOpenPhoto}:{lang:Lang;request:Request;onOpenPhoto:(src:string,label:string)=>void}){
 const t=text[lang], [spots,setSpots]=useState<Spot[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const load=async()=>{const result=await request('/admin/spots');setSpots(result.spots as Spot[]);};
 useEffect(()=>{let active=true;request('/admin/spots').then(r=>{if(active)setSpots(r.spots as Spot[]);}).catch(()=>{if(active)setError(true);});return()=>{active=false;};},[request]);
 async function decide(id:string,verdict:'approved'|'rejected'){
  setBusy(true);setError(false);try{await request('/moderate-spot',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({spot_id:id,verdict})});await load();}catch{setError(true);}finally{setBusy(false);}
 }
 return <section><h2 className="subheading">{t.review}</h2>{error&&<p role="status">{t.error}</p>}{spots.length?spots.map(spot=><article className="review-card" key={spot.id}><div className="card-header"><h3>{spot.city} · {t[spot.waste_type as typeof types[number]]||spot.waste_type} · {spot.approx_count}</h3><span className="status pending">{t.pending}</span></div><p className="field-hint">{Number(spot.latitude).toFixed(6)}, {Number(spot.longitude).toFixed(6)}</p><button type="button" className="spot-admin-photo" onClick={()=>onOpenPhoto('/api/app/spot-photo/'+spot.id,t.photo)}><img src={'/api/app/spot-photo/'+spot.id} alt={t.photo}/></button><div className="vote-actions"><button disabled={busy} onClick={()=>void decide(spot.id,'approved')}>{t.approve}</button><button disabled={busy} onClick={()=>void decide(spot.id,'rejected')}>{t.reject}</button></div></article>):<div className="empty-history">{t.empty}</div>}</section>;
}
