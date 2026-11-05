const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(path.join(process.env.RUNNER_TEMP,'geo-qa/node_modules/playwright'));
const tiny=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=','base64');
const routes={'/api/app/me':{profile:{user_id:'test-user',display_name:'Test',city:'Adana',is_admin:false},balance_halfpoints:0},'/api/app/my-reports':{reports:[]},'/api/app/review-queue':{reports:[]},'/api/app/offers':{offers:[]},'/api/app/my-partner':{partner:null},'/api/app/my-offers':{offers:[]},'/api/app/my-vouchers':{vouchers:[]},'/api/app/spots':{spots:[]}};
async function startPage(browser,viewport,mode='good'){
 const context=await browser.newContext({viewport,permissions:['camera']});
 await context.addInitScript(mode=>{
  window.__geoMode=mode;window.__geoCalls=0;
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(success,error){
   window.__geoCalls++;if(window.__geoMode==='denied')return error({code:1});
   const latitude=window.__geoMode==='far'?37.02:37.01;
   success({coords:{latitude,longitude:35.32,accuracy:12},timestamp:Date.now()});
  }}});
 },mode);
 const page=await context.newPage();let reports=0,spots=0;
 await page.route('**/live/spot-validation.ts*',route=>route.fulfill({status:200,contentType:'application/javascript',body:'export async function checkSpotPhoto(){return "ready";}'}));
 await page.route('**/live/analyse.ts*',route=>route.fulfill({status:200,contentType:'application/javascript',body:'export async function analysePhoto(){return {status:"unavailable",predictions:[]};}'}));
 await page.route('https://tile.openstreetmap.org/**',route=>route.fulfill({status:200,contentType:'image/png',body:tiny}));
 await page.route('**/api/auth/session',route=>route.fulfill({status:200,contentType:'application/json',body:'{"authenticated":true}'}));
 await page.route('**/api/app/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname;
  if(p==='/api/app/report'||p==='/api/app/spot'){
   const incoming=new Request('http://localhost/test',{method:'POST',headers:{'content-type':req.headers()['content-type']},body:req.postDataBuffer(),duplex:'half'});
   const f=await incoming.formData(),geo=JSON.parse(f.get('location'));assert.equal(geo.selected.latitude,37.01);assert.equal(geo.origin.accuracy,12);
   if(p.endsWith('/report')){assert.equal(f.get('waste_type'),'glass');assert.equal(f.get('count'),'4');assert.equal(geo.photos.length,3);reports++;}
   else{assert.equal(geo.photos.length,1);spots++;}
   return route.fulfill({status:201,contentType:'application/json',body:'{"ok":true}'});
  }
  return route.fulfill({status:p in routes?200:404,contentType:'application/json',body:JSON.stringify(routes[p]||{})});
 });
 await page.goto('http://127.0.0.1:5174/live/',{waitUntil:'domcontentloaded'});await page.locator('.app-shell').waitFor();
 return {page,context,getReports:()=>reports,getSpots:()=>spots};
}
async function openCamera(page,label){
 await page.getByRole('button',{name:label}).click();const dialog=page.locator('.capture-dialog');await dialog.waitFor({state:'visible'});
 await page.waitForFunction(()=>!document.querySelector('.capture-button').disabled);return dialog;
}
async function snap(dialog){await dialog.getByRole('button',{name:'Fotoğraf çek'}).click();await dialog.waitFor({state:'hidden'});}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 for(const viewport of [{width:1280,height:800},{width:390,height:780}]){
  const run=await startPage(browser,viewport),page=run.page;
  await page.getByRole('button',{name:'Temizlik',exact:true}).first().click();await page.getByText('Konumun yaklaşık hassasiyeti',{exact:false}).waitFor();
  await page.locator('.location-map').click({position:{x:5,y:5}});await page.getByText('İşaretlenen nokta konumundan',{exact:false}).waitFor();
  await snap(await openCamera(page,'Önce: Fotoğraf çek'));
  const dialog=await openCamera(page,'Sonra: Fotoğraf çek');await page.evaluate(()=>window.__geoMode='far');
  await dialog.getByRole('button',{name:'Fotoğraf çek'}).click();await dialog.getByText('İşaretlenen nokta konumundan',{exact:false}).waitFor();
  await page.evaluate(()=>window.__geoMode='good');await snap(dialog);
  await snap(await openCamera(page,'Atığı bırakırken: Fotoğraf çek'));
  assert.ok(await page.evaluate(()=>window.__geoCalls)>=5);
  await page.getByLabel('Atık türü').selectOption('glass');await page.getByLabel('Parça sayısı').fill('4');
  await page.locator('.check-line input').check();await page.screenshot({path:'live-dist/geo-cleanup-'+viewport.width+'.png'});
  await page.getByRole('button',{name:'İncelemeye gönder'}).click();await page.getByText('İşlem kaydedildi.',{exact:false}).waitFor();assert.equal(run.getReports(),1);
  await page.getByRole('button',{name:'Harita',exact:true}).first().click();await page.getByText('Konumun yaklaşık hassasiyeti',{exact:false}).waitFor();
  await snap(await openCamera(page,'Atığın fotoğrafı: Fotoğraf çek'));await page.getByText('Ön kontrol tamamlandı.',{exact:false}).waitFor();
  await page.locator('.spot-page .check-line input').check();await page.getByRole('button',{name:'İncelemeye gönder'}).click();await page.getByText('Kayıt gönderildi.',{exact:false}).waitFor();assert.equal(run.getSpots(),1);
  await run.context.close();console.log('Geo capture and submission passed',viewport.width);
 }
 const denied=await startPage(browser,{width:390,height:780},'denied');
 await denied.page.getByRole('button',{name:'Temizlik',exact:true}).first().click();await denied.page.getByText('Konum izni verilmedi.',{exact:false}).waitFor();
 assert.equal(await denied.page.getByRole('button',{name:'Önce: Fotoğraf çek'}).isDisabled(),true);await denied.context.close();
 console.log('Denied geolocation blocks capture');await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
