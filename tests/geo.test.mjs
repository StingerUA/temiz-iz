import test from 'node:test';
import assert from 'node:assert/strict';
import {distanceMeters,validEvidence} from '../supabase/functions/eco-api/geo.mjs';

const now=Date.now();
const base={latitude:37,longitude:35,accuracy:15,timestamp:now};
const evidence=()=>({selected:{latitude:37,longitude:35},origin:{...base},photos:[{...base,capturedAt:now}]});

test('distance uses metres and handles antimeridian crossings',()=>{
 assert.ok(distanceMeters({latitude:0,longitude:0},{latitude:0,longitude:0.001})>110);
 assert.ok(distanceMeters({latitude:0,longitude:179.9999},{latitude:0,longitude:-179.9999})<25);
});
test('fresh accurate capture near the selected pin passes',()=>assert.equal(validEvidence(evidence(),1,now),true));
test('location needs an accurate fix, the correct number of photos, and finite values',()=>{
 for(const mutate of [e=>e.origin.accuracy=101,e=>e.photos[0].accuracy=0,e=>e.photos[0].latitude=NaN,e=>e.photos=[],e=>e.selected=null]){
  const e=evidence();mutate(e);assert.equal(validEvidence(e,1,now),false);
 }
});
test('rejects a map pin more than 100m from the initial fix',()=>{
 const e=evidence();e.selected.latitude+=0.001;assert.equal(validEvidence(e,1,now),false);
});
test('rejects a distant photo and a location fix taken too long after capture',()=>{
 const distant=evidence();distant.photos[0].latitude+=0.002;assert.equal(validEvidence(distant,1,now),false);
 const stale=evidence();stale.photos[0].timestamp-=31_000;assert.equal(validEvidence(stale,1,now),false);
});
test('GPS inaccuracy is allowed for a nearby photographed position',()=>{
 const e=evidence();e.photos[0].latitude+=0.00097;e.photos[0].accuracy=20;
 assert.equal(validEvidence(e,1,now),true);
});
