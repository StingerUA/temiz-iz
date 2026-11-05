const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const {chromium}=require(path.join(process.env.RUNNER_TEMP,'map-qa/node_modules/playwright'));
const SPOT='00000000-0000-4000-8000-000000000010';
const tiny=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=','base64');
const routes={'/api/app/me':{profile:{user_id:'test-user',display_name:'Test',city:'Adana',is_admin:true},balance_halfpoints:0},'/api/app/my-reports':{reports:[]},'/api/app/review-queue':{reports:[]},'/api/app/offers':{offers:[]},'/api/app/my-partner':{partner:null},'/api/app/my-offers':{offers:[]},'/api/app/my-vouchers':{vouchers:[]},'/api/app/admin/reports':{reports:[]},'/api/app/admin/partners':{partners:[]},'/api/app/admin/spots':{spots:[{id:SPOT,city:'Adana',latitude:37,longitude:35.32,waste_type:'plastic',approx_count:1,status:'pending'}]},'/api/app/spots':{spots:[]}};
async function startPage(browser,viewport){
 const context=await browser.newContext({viewport,permissions:['camera']});
 await context.addInitScript(()=>{window.__spotCheck='face';});
 const page=await context.newPage();let submissions=0,approvals=0;
 await page.route('**/live/spot-validation.ts*',route=>route.fulfill({status:200,contentType:'application/javascript',body:'export async function checkSpotPhoto(){ return window.__spotCheck; }'}));
 await page.route('https://tile.openstreetmap.org/**',route=>route.fulfill({status:200,contentType:'image/png',body:tiny}));
 await page.route('**/api/auth/session',route=>route.fulfill({status:200,contentType:'application/json',body:'{"authenticated":true}'}));
 await page.route('**/api/app/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname;
  if(p.startsWith('/api/app/spot-photo/'))return route.fulfill({status:200,contentType:'image/png',body:tiny});
  if(p==='/api/app/spot'){
   const response=new Request('http://localhost/spot',{method:'POST',headers:{'content-type':req.headers()['content-type']},body:req.postDataBuffer(),duplex:'half'});
   const data=await response.formData();assert.equal(data.get('city'),'Adana');assert.ok(data.get('latitude'));assert.ok(data.get('longitude'));assert.equal(data.get('photo').type,'image/jpeg');assert.equal(data.get('consent'),'true');submissions++;
   return route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({spot_id:SPOT})});
  }
  if(p==='/api/app/moderate-spot'){assert.equal(req.postDataJSON().verdict,'approved');approvals++;return route.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});}
  return route.fulfill({status:p in routes?200:404,contentType:'application/json',body:JSON.stringify(routes[p]||{})});
 });
 await page.goto('http://127.0.0.1:5174/live/',{waitUntil:'domcontentloaded'});await page.locator('.app-shell').waitFor();
 return {page,context,getSubmissions:()=>submissions,getApprovals:()=>approvals};
}
async function take(page,label){
 await page.getByRole('button',{name:label}).click();const dialog=page.locator('.capture-dialog');await dialog.waitFor({state:'visible'});
 await page.waitForFunction(()=>!document.querySelector('.capture-button').disabled);await dialog.getByRole('button',{name:'Fotoğraf çek'}).click();await dialog.waitFor({state:'hidden'});
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 for(const viewport of [{width:1280,height:800},{width:390,height:780}]){
  const run=await startPage(browser,viewport),page=run.page;
  await page.getByRole('button',{name:'Harita',exact:true}).first().click();await page.locator('.spot-map').waitFor();
  assert.equal(await page.locator('input[type=file]').count(),0);
  await page.locator('.spot-map').click({position:{x:75,y:75}});
  assert.ok(await page.getByLabel('Enlem').inputValue());assert.ok(await page.getByLabel('Boylam').inputValue());
  await take(page,'Atığın fotoğrafı: Fotoğraf çek');await page.getByText('Fotoğrafta yüz algılandı.',{exact:false}).waitFor();
  assert.equal(await page.getByRole('button',{name:'İncelemeye gönder'}).isDisabled(),true);
  await page.evaluate(()=>window.__spotCheck='no_litter');await take(page,'Atığın fotoğrafı: Yeniden çek');await page.getByText('Atık algılanamadı.',{exact:false}).waitFor();
  assert.equal(await page.getByRole('button',{name:'İncelemeye gönder'}).isDisabled(),true);
  await page.evaluate(()=>window.__spotCheck='unavailable');await take(page,'Atığın fotoğrafı: Yeniden çek');await page.getByText('Fotoğraf kontrolü şu anda kullanılamıyor.',{exact:false}).waitFor();
  await page.evaluate(()=>window.__spotCheck='ready');await page.getByRole('button',{name:'Kontrolü tekrar dene'}).click();await page.getByText('Ön kontrol tamamlandı.',{exact:false}).waitFor();
  assert.equal(await page.getByRole('button',{name:'İncelemeye gönder'}).isDisabled(),true);
  await page.locator('.spot-page .check-line input').check();assert.equal(await page.getByRole('button',{name:'İncelemeye gönder'}).isEnabled(),true);
  await page.screenshot({path:'live-dist/map-qa-'+viewport.width+'.png'});
  await page.getByRole('button',{name:'İncelemeye gönder'}).click();await page.getByText('Kayıt gönderildi.',{exact:false}).waitFor();assert.equal(run.getSubmissions(),1);
  await page.getByRole('button',{name:'Yönetim',exact:true}).first().click();await page.getByText('Atık konumları',{exact:true}).waitFor();
  await page.locator('.spot-admin-photo').click();assert.equal(await page.locator('.photo-dialog').isVisible(),true);await page.locator('.photo-dialog').getByRole('button',{name:'Kapat'}).click();
  await Promise.all([page.waitForResponse('**/api/app/moderate-spot'),page.locator('.spot-admin-photo').locator('..').getByRole('button',{name:'Onayla'}).click()]);assert.equal(run.getApprovals(),1);
  await run.context.close();console.log('Map UI passed',viewport.width);
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
