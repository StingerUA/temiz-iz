/** Local preflight only. Clients can be modified; a human must review every spot. */
export type SpotCheck='face'|'no_litter'|'ready'|'unavailable';
export async function checkSpotPhoto(file:File, signal:AbortSignal):Promise<SpotCheck>{
 let objectUrl='';let detector:{estimateFaces:(image:HTMLImageElement)=>Promise<unknown[]>;dispose:()=>void}|null=null;
 try{
  const [,face]=await Promise.all([import('@tensorflow/tfjs'),import('@tensorflow-models/face-detection')]);
  if(signal.aborted)return 'unavailable';
  detector=await face.createDetector(face.SupportedModels.MediaPipeFaceDetector,{runtime:'tfjs',modelType:'full',maxFaces:5});
  objectUrl=URL.createObjectURL(file);const image=new Image();image.src=objectUrl;await image.decode();
  const faces=await detector.estimateFaces(image);if(signal.aborted)return 'unavailable';
  if(faces.length)return 'face';
 }catch{return 'unavailable';}
 finally{detector?.dispose();if(objectUrl)URL.revokeObjectURL(objectUrl);}
 if(signal.aborted)return 'unavailable';
 return new Promise(resolve=>{
  let done=false;const worker=new Worker(new URL('./litter-validator.worker.js',import.meta.url));
  const finish=(value:SpotCheck)=>{if(done)return;done=true;clearTimeout(timeout);signal.removeEventListener('abort',cancel);worker.terminate();resolve(value);};
  const cancel=()=>finish('unavailable');const timeout=window.setTimeout(cancel,90000);
  signal.addEventListener('abort',cancel,{once:true});
  worker.onmessage=e=>finish(e.data?.ok?(e.data.possibleLitter?'ready':'no_litter'):'unavailable');
  worker.onerror=()=>finish('unavailable');
  worker.postMessage(file);
 });
}
