import {useCallback,useEffect,useRef,useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {correctionAllowed,freshLocation,pointFromFix,type CaptureFix,type GeoError,type GeoFix,type Point} from './geo';

export type Lang='tr'|'ru'|'en';
export const geoText={
 tr:{location:'Temizlik yeri',mapLocation:'Konum',locating:'Konum belirleniyor…',retry:'Konumu tekrar bul',denied:'Konum izni verilmedi. Tarayıcı ayarlarından konuma izin ver ve tekrar dene.',unavailable:'Konum bulunamadı. Telefonun konumunu açıp tekrar dene.',inaccurate:'Konum yeterince hassas değil. Açık bir alana çıkıp tekrar dene.',far:'İşaretlenen nokta konumundan veya çekilen fotoğraflardan çok uzak.',hint:'Konumunu kontrol et; gerekirse haritaya dokunarak en fazla 100 m düzelt.',accuracy:'Konumun yaklaşık hassasiyeti',meters:'m',captureWait:'Konum doğrulanıyor…',noLocation:'Fotoğraf çekmek için önce konum iznine ve yeterli GPS hassasiyetine ihtiyaç var.',geoConsent:'Fotoğraflarımın ve çekim konumlarının incelenmesini kabul ediyorum; yüz ve plakaları kadraja almadım.',wasteType:'Atık türü',plastic:'Plastik',glass:'Cam',metal:'Metal',paper:'Kağıt',mixed:'Karışık',other:'Diğer',clientSignal:'Cihazın bildirdiği konum; insan kontrolü gerekir.'},
 ru:{location:'Место уборки',mapLocation:'Место',locating:'Определяем местоположение…',retry:'Определить местоположение снова',denied:'Доступ к геопозиции запрещён. Разрешите его в настройках браузера и повторите.',unavailable:'Не удалось определить местоположение. Включите геолокацию на телефоне и повторите.',inaccurate:'Местоположение определено слишком неточно. Выйдите на открытое место и повторите.',far:'Отмеченная точка слишком далеко от вашего местоположения или места съёмки.',hint:'Проверьте место и при необходимости поправьте точку на карте в пределах 100 м.',accuracy:'Примерная точность определения',meters:'м',captureWait:'Проверяем местоположение…',noLocation:'Для снимка нужно разрешить геолокацию и дождаться достаточно точного определения.',geoConsent:'Я согласен на проверку фотографий и мест их съёмки; я постарался не снимать лица и номера машин.',wasteType:'Тип мусора',plastic:'Пластик',glass:'Стекло',metal:'Металл',paper:'Бумага',mixed:'Смешанный',other:'Другое',clientSignal:'Координаты сообщены устройством; нужна проверка человеком.'},
 en:{location:'Cleanup location',mapLocation:'Location',locating:'Finding your location…',retry:'Find my location again',denied:'Location permission was denied. Allow location in browser settings and try again.',unavailable:'Could not find your location. Enable location on your phone and try again.',inaccurate:'The location is not accurate enough. Move outdoors and try again.',far:'The selected point is too far from your location or a photo location.',hint:'Check the location and tap the map to adjust the pin by up to 100 m.',accuracy:'Approximate location accuracy',meters:'m',captureWait:'Checking location…',noLocation:'Allow location and wait for an accurate position before taking a photo.',geoConsent:'I agree to review of my photos and capture locations; I avoided faces and number plates.',wasteType:'Waste type',plastic:'Plastic',glass:'Glass',metal:'Metal',paper:'Paper',mixed:'Mixed',other:'Other',clientSignal:'Location is reported by the device and needs human review.'}
} as const;
export const wasteTypes=['plastic','glass','metal','paper','mixed','other'] as const;
export type WasteType=typeof wasteTypes[number];

export function useLocationSelection(){
 const [origin,setOrigin]=useState<GeoFix|null>(null),[selected,setSelected]=useState<Point|null>(null);
 const [loading,setLoading]=useState(false),[error,setError]=useState<GeoError|null>(null);
 const serial=useRef(0);
 const locate=useCallback(async()=>{
  const id=++serial.current;setLoading(true);setError(null);
  try{const fix=await freshLocation();if(id!==serial.current)return;setOrigin(fix);setSelected(pointFromFix(fix));}
  catch(e){if(id===serial.current){setOrigin(null);setSelected(null);const why=e instanceof Error?e.message:'unavailable';setError(why==='denied'||why==='inaccurate'?why:'unavailable');}}
  finally{if(id===serial.current)setLoading(false);}
 },[]);
 useEffect(()=>{void locate();return()=>{serial.current++;};},[locate]);
 const choose=useCallback((point:Point,photos:CaptureFix[]=[])=>{
  const rounded={latitude:Number(point.latitude.toFixed(6)),longitude:Number(point.longitude.toFixed(6))};
  if(!correctionAllowed(origin,rounded,photos)){setError('far');return false;}
  setSelected(rounded);setError(null);return true;
 },[origin]);
 return {origin,selected,loading,error,locate,choose,setError};
}

type Selection=ReturnType<typeof useLocationSelection>;
export function LocationPicker({lang,geo,photos=[]}:{lang:Lang;geo:Selection;photos?:CaptureFix[]}){
 const t=geoText[lang],container=useRef<HTMLDivElement>(null),map=useRef<L.Map|null>(null),layer=useRef<L.LayerGroup|null>(null);
 const choose=useRef(geo.choose),photoRef=useRef(photos);choose.current=geo.choose;photoRef.current=photos;
 useEffect(()=>{
  if(!container.current)return;
  const current=L.map(container.current,{scrollWheelZoom:false}).setView([37,35.32],13);map.current=current;
  const Tile=L.TileLayer.extend({_initTile(tile:HTMLImageElement){(L.TileLayer.prototype as any)._initTile.call(this,tile);tile.referrerPolicy='strict-origin-when-cross-origin';}});
  new Tile('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(current);
  layer.current=L.layerGroup().addTo(current);
  current.on('click',(e:L.LeafletMouseEvent)=>choose.current({latitude:e.latlng.lat,longitude:e.latlng.lng},photoRef.current));
  return()=>{current.remove();map.current=null;layer.current=null;};
 },[]);
 useEffect(()=>{if(geo.origin)map.current?.setView([geo.origin.latitude,geo.origin.longitude],17);},[geo.origin]);
 useEffect(()=>{
  if(!layer.current)return;layer.current.clearLayers();
  if(geo.origin)L.circle([geo.origin.latitude,geo.origin.longitude],{radius:100,color:'#22835d',weight:1,fillOpacity:.07,interactive:false}).addTo(layer.current);
  if(geo.selected)L.circleMarker([geo.selected.latitude,geo.selected.longitude],{radius:10,color:'#0d78a0',fillColor:'#87d9df',fillOpacity:.85,interactive:false}).addTo(layer.current);
 },[geo.origin,geo.selected]);
 return <section className="location-picker"><strong>{t.location}</strong><p className="field-hint">{t.hint}</p><div className="spot-map location-map" ref={container} aria-label={t.location}/>
  {geo.loading?<p role="status" className="field-hint">{t.locating}</p>:geo.origin?<p className="field-hint">{t.accuracy}: ±{Math.ceil(geo.origin.accuracy)} {t.meters}</p>:null}
  {geo.error&&<p role="status" className="location-error">{t[geo.error]}</p>}
  {!geo.origin&&!geo.loading&&<button type="button" className="small-secondary" onClick={()=>void geo.locate()}>{t.retry}</button>}
 </section>;
}
