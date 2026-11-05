// Photos are processed in this worker and are not sent to the model host.
importScripts('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js');
importScripts('https://cdn.jsdelivr.net/npm/@mediapipe/face_detection@0.4.1646425229/face_detection.js');
importScripts('https://cdn.jsdelivr.net/npm/@tensorflow-models/face-detection@1.0.3/dist/face-detection.min.js');
self.onmessage=async(event)=>{
 let detector=null;
 try{
  await tf.setBackend('cpu');await tf.ready();
  detector=await faceDetection.createDetector(faceDetection.SupportedModels.MediaPipeFaceDetector,{runtime:'tfjs',modelType:'full',maxFaces:5});
  const bitmap=await createImageBitmap(event.data);
  const scale=Math.min(1,1024/Math.max(bitmap.width,bitmap.height));
  const canvas=new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)));
  const context=canvas.getContext('2d');if(!context)throw Error('canvas_unavailable');
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  const result=await detector.estimateFaces(canvas);
  self.postMessage({ok:true,found:result.length>0});
 }catch{self.postMessage({ok:false});}
 finally{detector?.dispose();}
};
