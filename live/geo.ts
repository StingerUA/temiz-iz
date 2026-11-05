import {distanceMeters,MAX_PIN_ADJUSTMENT_M,PHOTO_TOLERANCE_M,validFix,validPoint} from '../supabase/functions/eco-api/geo.mjs';

export type Point={latitude:number;longitude:number};
export type GeoFix=Point&{accuracy:number;timestamp:number};
export type CaptureFix=GeoFix&{capturedAt:number};
export type Evidence={selected:Point;origin:GeoFix;photos:CaptureFix[]};
export type GeoError='denied'|'unavailable'|'inaccurate'|'far';

export function freshLocation():Promise<GeoFix>{
 return new Promise((resolve,reject)=>{
  if(!navigator.geolocation){reject(new Error('unavailable'));return;}
  navigator.geolocation.getCurrentPosition(position=>{
   const fix={latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,timestamp:position.timestamp};
   if(!validFix(fix)){reject(new Error('inaccurate'));return;}
   resolve(fix);
  },error=>reject(new Error(error.code===1?'denied':'unavailable')),{enableHighAccuracy:true,maximumAge:0,timeout:20000});
 });
}

export function correctionAllowed(origin:GeoFix|null,point:Point,photos:CaptureFix[]=[]):boolean{
 return !!origin&&validFix(origin)&&validPoint(point)
  &&distanceMeters(origin,point)<=MAX_PIN_ADJUSTMENT_M
  &&photos.every(photo=>validFix(photo)&&distanceMeters(point,photo)<=PHOTO_TOLERANCE_M+photo.accuracy);
}

export function captureAllowed(point:Point,fix:CaptureFix):boolean{
 return validFix(fix)&&distanceMeters(point,fix)<=PHOTO_TOLERANCE_M+fix.accuracy
  &&Math.abs(fix.timestamp-fix.capturedAt)<=30_000;
}

export function pointFromFix(fix:GeoFix):Point{
 return {latitude:Number(fix.latitude.toFixed(6)),longitude:Number(fix.longitude.toFixed(6))};
}
