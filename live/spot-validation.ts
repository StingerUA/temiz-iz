/** Local preflight only. Clients can be modified; a human must review every spot. */
export type SpotCheck='face'|'no_litter'|'ready'|'unavailable';
function runWorker(kind:'face'|'litter',file:File,signal:AbortSignal):Promise<boolean|null>{
 if(signal.aborted)return Promise.resolve(null);
 return new Promise(resolve=>{
  let done=false;
  let worker:Worker;
  try{
   worker=kind==='face'?new Worker(new URL('./face-validator.worker.js',import.meta.url)):new Worker(new URL('./litter-validator.worker.js',import.meta.url));
  }catch{resolve(null);return;}
  const finish=(value:boolean|null)=>{if(done)return;done=true;clearTimeout(timeout);signal.removeEventListener('abort',cancel);worker.terminate();resolve(value);};
  const cancel=()=>finish(null);const timeout=window.setTimeout(cancel,90000);
  signal.addEventListener('abort',cancel,{once:true});
  worker.onmessage=e=>finish(e.data?.ok?(kind==='face'?!!e.data.found:!!e.data.possibleLitter):null);
  worker.onerror=()=>finish(null);
  worker.postMessage(file);
 });
}
export async function checkSpotPhoto(file:File,signal:AbortSignal):Promise<SpotCheck>{
 const face=await runWorker('face',file,signal);
 if(face===null)return 'unavailable';
 if(face)return 'face';
 const litter=await runWorker('litter',file,signal);
 if(litter===null)return 'unavailable';
 return litter?'ready':'no_litter';
}
