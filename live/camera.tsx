import {useEffect,useRef,useState} from 'react';
import {Camera,X} from 'lucide-react';
import {captureAllowed,freshLocation,type CaptureFix,type GeoError,type Point} from './geo';

export type CameraText={title:string;hint:string;capture:string;close:string;starting:string;denied:string;unavailable:string;failed:string};

/** A live camera capture only. No gallery picker and no camera stream leaves the device. */
export function CameraDialog({text,geoText,label,point,onCapture,onClose}:{text:CameraText;geoText:Record<GeoError|string,string>;label:string;point:Point;onCapture:(file:File,fix:CaptureFix)=>void;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),video=useRef<HTMLVideoElement>(null),alive=useRef(true);
 const [status,setStatus]=useState<'starting'|'ready'|'denied'|'unavailable'|'failed'>('starting');
 const [capturing,setCapturing]=useState(false);
 const [geoError,setGeoError]=useState<GeoError|null>(null);
 useEffect(()=>{
  let active=true;let stream:MediaStream|null=null;alive.current=true;
  const box=dialog.current;
  if(box&&!box.open)box.showModal();
  const start=async()=>{
   try{
    if(!navigator.mediaDevices?.getUserMedia){if(active)setStatus('unavailable');return;}
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if(!active){stream.getTracks().forEach(track=>track.stop());return;}
    if(!video.current){stream.getTracks().forEach(track=>track.stop());setStatus('failed');return;}
    video.current.srcObject=stream;
    await video.current.play();
    if(active)setStatus('ready');
   }catch(error){
    if(stream)stream.getTracks().forEach(track=>track.stop());
    if(active)setStatus(error instanceof DOMException&&['NotAllowedError','SecurityError'].includes(error.name)?'denied':error instanceof DOMException&&['NotFoundError','OverconstrainedError'].includes(error.name)?'unavailable':'failed');
   }
  };
  void start();
  return()=>{active=false;alive.current=false;if(stream)stream.getTracks().forEach(track=>track.stop());if(video.current)video.current.srcObject=null;if(box?.open)box.close();};
 },[]);
 async function capture(){
  if(status!=='ready'||capturing||!video.current)return;
  setCapturing(true);setGeoError(null);
  try{
   const source=video.current,width=source.videoWidth,height=source.videoHeight;
   if(!width||!height)throw Error('camera_not_ready');
   const capturedAt=Date.now();
   const scale=Math.min(1,2048/Math.max(width,height));
   const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
   const context=canvas.getContext('2d');if(!context)throw Error('camera_unavailable');context.drawImage(source,0,0,canvas.width,canvas.height);
   // Request a fresh position for each frozen frame, rather than reusing the map fix.
   const location=freshLocation().then(fix=>({fix}),error=>({error}));
   let blob:Blob|null=null;
   for(const quality of [.86,.72,.55]){
    blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
    if(blob&&blob.size<=5*1024*1024)break;
   }
   const result=await location;
   if(!alive.current)return;
   if(!blob||blob.size>5*1024*1024)throw Error('capture_failed');
   if('error' in result)throw result.error;
   const fix={...result.fix,capturedAt};
   if(!captureAllowed(point,fix))throw Error('far');
   onCapture(new File([blob],`temiz-${capturedAt}.jpg`,{type:'image/jpeg',lastModified:capturedAt}),fix);
   onClose();
  }catch(error){if(alive.current){const why=error instanceof Error?error.message:'';if(['denied','unavailable','inaccurate','far'].includes(why))setGeoError(why as GeoError);else setStatus('failed');setCapturing(false);}}
 }
 return <dialog ref={dialog} className="capture-dialog" aria-label={text.title+': '+label} onCancel={e=>{e.preventDefault();onClose();}}>
  <div className="capture-header"><div><strong>{text.title}</strong><span>{label}</span></div><button type="button" aria-label={text.close} title={text.close} onClick={onClose}><X size={22}/></button></div>
  <div className="capture-screen"><video ref={video} autoPlay muted playsInline/>{status!=='ready'&&<p role="status">{status==='starting'?text.starting:text[status]}</p>}</div>
  <p className="capture-hint">{text.hint}</p>
  {geoError&&<p className="location-error" role="status">{geoText[geoError]}</p>}
  {capturing&&<p role="status">{geoText.captureWait}</p>}
  <button type="button" className="capture-button" disabled={status!=='ready'||capturing} onClick={()=>void capture()}><Camera size={20}/>{text.capture}</button>
 </dialog>;
}
