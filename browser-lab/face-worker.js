importScripts('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js');
importScripts('https://cdn.jsdelivr.net/npm/@mediapipe/face_detection@0.4.1646425229/face_detection.js');
importScripts('https://cdn.jsdelivr.net/npm/@tensorflow-models/face-detection@1.0.3/dist/face-detection.min.js');
self.onmessage=async(e)=>{
 try{
  await tf.setBackend('cpu');await tf.ready();
  const detector=await faceDetection.createDetector(faceDetection.SupportedModels.MediaPipeFaceDetector,{runtime:'tfjs',modelType:'full',maxFaces:5});
  const bitmap=await createImageBitmap(e.data);const canvas=new OffscreenCanvas(bitmap.width,bitmap.height);
  canvas.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
  const result=await detector.estimateFaces(canvas);detector.dispose();
  self.postMessage({ok:true,count:result.length});
 }catch(err){self.postMessage({ok:false,error:String(err)});}
};
