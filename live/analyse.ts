/** Browser-side object suggestions only; these do not prove collection or disposal. */
export async function analysePhoto(file:File) {
  let objectUrl='';
  try {
    await import('@tensorflow/tfjs');
    const coco=await import('@tensorflow-models/coco-ssd');
    const model=await coco.load({base:'lite_mobilenet_v2'});
    try {
      objectUrl=URL.createObjectURL(file);
      const image=new Image();image.src=objectUrl;await image.decode();
      const found=await model.detect(image,12,0.35);
      return {status:'complete' as const,predictions:found.map(p=>({name:p.class,score:p.score}))};
    } finally { model.dispose(); }
  } catch { return {status:'unavailable' as const,predictions:[]}; }
  finally { if(objectUrl)URL.revokeObjectURL(objectUrl); }
}
