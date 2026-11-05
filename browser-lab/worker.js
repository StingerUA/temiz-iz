importScripts('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@3.20.0/dist/tf.min.js');
importScripts('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-tflite@0.0.1-alpha.9/dist/tf-tflite.min.js');
let model;
async function load(){
 await tf.setBackend('cpu');await tf.ready();
 tflite.setWasmPath('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-tflite@0.0.1-alpha.9/dist/');
 const bytes=await (await fetch('https://cdn.jsdelivr.net/gh/NSTiwari/TFJS-TFLite-Object-Detection@bdcd4fa2440ff5e680fbf9a6136fb9dc6176e361/Static%20Detection/model/waste.tflite')).arrayBuffer();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!=='f3cfdcef96154b77eccfe3a71181f77f2599dd34d91bbda83702b55d1ee81869')throw Error('invalid model digest');
 return tflite.loadTFLiteModel(bytes,{numThreads:1});
}
self.onmessage=async(event)=>{
 try {
  if(!model)model=await load();
  const bitmap=await createImageBitmap(event.data);
  const canvas=new OffscreenCanvas(bitmap.width,bitmap.height),ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();
  const input=tf.tidy(()=>tf.cast(tf.expandDims(tf.image.resizeBilinear(tf.browser.fromPixels(canvas),[448,448])),'int32'));
  const result=await model.predict(input);input.dispose();
  const items=[];for(const [name,t] of Object.entries(result)){items.push({name,shape:t.shape,values:Array.from(await t.data()).slice(0,3)});t.dispose();}
  self.postMessage({ok:true,items});
 }catch(e){self.postMessage({ok:false,error:String(e)});}
};
