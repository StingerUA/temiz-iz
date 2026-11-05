const path=require('node:path'),fs=require('node:fs');
const {chromium}=require(path.join(process.env.RUNNER_TEMP,'map-qa/node_modules/playwright'));
const routes={'/api/app/me':{profile:{user_id:'test-user',display_name:'Test',city:'Adana',is_admin:false},balance_halfpoints:0},'/api/app/my-reports':{reports:[]},'/api/app/review-queue':{reports:[]},'/api/app/offers':{offers:[]},'/api/app/my-partner':{partner:null},'/api/app/my-offers':{offers:[]},'/api/app/my-vouchers':{vouchers:[]},'/api/app/spots':{spots:[]}};
const tiny=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=','base64');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined,args:['--no-sandbox']});
 for(const mode of ['portrait','blank','litter']){
  const context=await browser.newContext({viewport:{width:1000,height:800}}),page=await context.newPage();
  await context.addInitScript((mode)=>{
   navigator.mediaDevices.getUserMedia=async()=>{
    const c=document.createElement('canvas');c.width=640;c.height=480;const ctx=c.getContext('2d');
    if(mode==='blank'){ctx.fillStyle='#808080';ctx.fillRect(0,0,c.width,c.height);}
    else{const img=new Image();img.src='/fixture.jpg';await img.decode();ctx.drawImage(img,0,0,c.width,c.height);}
    return c.captureStream(10);
   };
  },mode);
  await page.route('**/fixture.jpg',route=>route.fulfill({status:200,contentType:'image/jpeg',path:path.join(process.env.RUNNER_TEMP,mode==='portrait'?'portrait.jpg':'litter.jpg')}));
  await page.route('https://tile.openstreetmap.org/**',route=>route.fulfill({status:200,contentType:'image/png',body:tiny}));
  await page.route('**/api/app/**',route=>{const p=new URL(route.request().url()).pathname;return route.fulfill({status:p in routes?200:404,contentType:'application/json',body:JSON.stringify(routes[p]||{})});});
  await page.goto('http://127.0.0.1:5174/live/',{waitUntil:'domcontentloaded'});await page.locator('.app-shell').waitFor();
  await page.getByRole('button',{name:'Harita',exact:true}).first().click();
  await page.getByRole('button',{name:'Atığın fotoğrafı: Fotoğraf çek'}).click();
  await page.waitForFunction(()=>!document.querySelector('.capture-button').disabled);await page.locator('.capture-dialog .capture-button').click();
  const expected=mode==='portrait'?'Fotoğrafta yüz algılandı.':mode==='blank'?'Atık algılanamadı.':'Ön kontrol tamamlandı.';
  await page.getByText(expected,{exact:false}).waitFor({timeout:120000});
  console.log('Real on-device AI preflight:',mode,'passed');await context.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
