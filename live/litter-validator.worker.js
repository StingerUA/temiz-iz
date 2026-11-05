// The image stays in this worker. The network is used only to download pinned model/runtime files.
importScripts('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@3.20.0/dist/tf.min.js');
importScripts('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-tflite@0.0.1-alpha.9/dist/tf-tflite.min.js');
const MODEL='https://cdn.jsdelivr.net/gh/NSTiwari/TFJS-TFLite-Object-Detection@bdcd4fa2440ff5e680fbf9a6136fb9dc6176e361/Static%20Detection/model/waste.tflite';
const DIGEST='f3cfdcef96154b77eccfe3a71181f77f2599dd34d91bbda83702b55d1ee81869';
self.onmessage=async(event)=>{
 try{
  await tf.setBackend('cpu');await tf.ready();
  tflite.setWasmPath('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-tflite@0.0.1-alpha.9/dist/');
  const response=await fetch(MODEL,{credentials:'omit'});if(!response.ok)throw Error('model_unavailable');
  const bytes=await response.arrayBuffer();if(bytes.byteLength>8*1024*1024)throw Error('model_size');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  if(digest!==DIGEST)throw Error('model_integrity');
  const model=await tflite.loadTFLiteModel(bytes,{numThreads:1});
  const bitmap=await createImageBitmap(event.data);
  const scale=Math.min(1,1024/Math.max(bitmap.width,bitmap.height));
  const canvas=new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)));
  const context=canvas.getContext('2d');if(!context)throw Error('canvas_unavailable');
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  const input=tf.tidy(()=>tf.cast(tf.expandDims(tf.image.resizeBilinear(tf.browser.fromPixels(canvas),[448,448])),'int32'));
  const output=await model.predict(input);input.dispose();
  const scoreTensor=output['StatefulPartitionedCall:33'],classTensor=output['StatefulPartitionedCall:32'];if(!scoreTensor||!classTensor)throw Error('invalid_output');
  const scores=Array.from(await scoreTensor.data()),classes=Array.from(await classTensor.data());
  for(const tensor of Object.values(output))tensor.dispose();
  if(scores.length!==25||classes.length!==25||scores.some(v=>!Number.isFinite(v)||v<0||v>1)||classes.some(v=>!Number.isInteger(v)||v<0||v>4))throw Error('invalid_output');
  // Overflowing-bin predictions are not evidence of litter on the ground.
  // This remains a noisy prompt to a human, not proof of litter.
  self.postMessage({ok:true,possibleLitter:scores.some((v,i)=>v>=0.20&&classes[i]!==1)});
 }catch{self.postMessage({ok:false});}
};
