import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const [component,profile,market,css,worker]=await Promise.all([
 readFile(new URL('../live/DesktopBannerArt.tsx',import.meta.url),'utf8'),
 readFile(new URL('../live/ProfilePanel.tsx',import.meta.url),'utf8'),
 readFile(new URL('../live/Marketplace.tsx',import.meta.url),'utf8'),
 readFile(new URL('../live/live.css',import.meta.url),'utf8'),
 readFile(new URL('../live/build-worker.mjs',import.meta.url),'utf8')
]);

test('three optional mobile banner images use stable repository asset names',()=>{
 for(const file of ['account-mobile.webp','market-mobile.webp','friends-mobile.webp']){
  assert.ok(component.includes(file),file+' is declared by the mobile artwork component');
  assert.ok(worker.includes(file),file+' is served by the Worker asset route');
 }
 assert.match(profile,/MobileBannerArt file="account-mobile\.webp"/);
 assert.match(market,/MobileBannerArt file="market-mobile\.webp"/);
 assert.match(market,/MobileBannerArt file="friends-mobile\.webp"/);
 // The artwork image itself must load before its parent receives has-mobile-art.
 // Lazy loading on a CSS-hidden image can defer the request indefinitely.
 assert.doesNotMatch(component,/loading="lazy"/);
});

test('mobile banners preserve 3:4 artwork without cropping or exceeding half viewport height',()=>{
 assert.match(css,/aspect-ratio:3\/4/);
 assert.match(css,/max-height:50svh/);
 assert.match(css,/object-fit:contain/);
 for(const selector of ['.profile-hero.has-mobile-art','.market-hero.has-mobile-art','.invite-panel.has-mobile-art'])assert.ok(css.includes(selector));
});
