const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(path.join(process.env.RUNNER_TEMP,'market-qa/node_modules/playwright'));
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const tiny=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAIAAADZF8uwAAAAF0lEQVR4nGO0mRbAQAgwEVQxqmgAFAEAC0oBOge4cGoAAAAASUVORK5CYII=','base64');
async function run(browser,viewport){
 const context=await browser.newContext({viewport}),page=await context.newPage();
 await page.addInitScript(()=>localStorage.setItem('temiz-onboarding-complete','true'));let team=null,notice=true,purchases=0,created=0;
 const product={id:id(3),title:'Reusable Bottle',description:'A useful bottle',value_kurus:10000,price_halfpoints:4,available:5,terms:'Collect at shop',has_image:true,partner:{name:'Green Store',city:'Adana'}};
 await page.route('**/api/auth/session',r=>r.fulfill({status:200,contentType:'application/json',body:'{"authenticated":true}'}));
 await page.route('**/api/app/**',async r=>{
  const p=new URL(r.request().url()).pathname,body=r.request().postData(),method=r.request().method();
  if(p.startsWith('/api/app/offer-photo/'))return r.fulfill({status:200,contentType:'image/png',body:tiny});
  if(p==='/api/app/notification-read'){notice=false;return r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});}
  if(p==='/api/app/group-create'){assert.equal(JSON.parse(body).name,'Factory');team={id:id(5),name:'Factory',is_owner:true,invite_code:id(8),balance_halfpoints:10,members:[{name:'Test',city:'Adana',is_owner:true}]};return r.fulfill({status:201,contentType:'application/json',body:'{}'});}
  if(p==='/api/app/issue-group-voucher'){assert.equal(JSON.parse(body).group_id,id(5));purchases++;return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({voucher_id:id(9),code:'a'.repeat(32)})});}
  if(p==='/api/app/offer'&&method==='POST'){
   const incoming=new Request('http://localhost/test',{method:'POST',headers:{'content-type':r.request().headers()['content-type']},body:r.request().postDataBuffer(),duplex:'half'});
   const form=await incoming.formData();assert.equal(form.get('title'),'New bottle');assert.equal(form.get('description'),'Long lasting');assert.ok(form.get('photo').size>0);created++;
   return r.fulfill({status:201,contentType:'application/json',body:'{"offer":{}}'});
  }
  const data={
   '/api/app/me':{profile:{user_id:id(1),display_name:'Test',city:'Adana',is_admin:false},balance_halfpoints:20},
   '/api/app/my-reports':{reports:[]},'/api/app/review-queue':{reports:[]},'/api/app/offers':{offers:[product]},
   '/api/app/my-partner':{partner:{id:id(4),name:'Green Store',city:'Adana',status:'approved'}},'/api/app/my-offers':{offers:[product]},'/api/app/my-vouchers':{vouchers:[]},
   '/api/app/invite':{code:id(7),invited:1,rewarded:0},'/api/app/group':{group:team},'/api/app/notifications':{notifications:notice?[{id:id(10),kind:'cleanup',halfpoints:5}]:[]}
  };
  return r.fulfill({status:p in data?200:404,contentType:'application/json',body:JSON.stringify(data[p]||{})});
 });
 await page.goto('http://127.0.0.1:5174/live/',{waitUntil:'domcontentloaded'});
 const navigate=async name=>{if(viewport.width<=790){if(name==='Market')await page.locator('.mobile-nav').getByRole('button',{name,exact:true}).click();else{await page.locator('.mobile-menu-toggle').click();await page.locator('#temiz-mobile-menu').getByRole('button',{name,exact:true}).click();}}else await page.locator('.side-nav').getByRole('button',{name,exact:true}).click();};
 await page.getByRole('heading',{name:'Tebrikler!'}).waitFor();assert.ok(await page.locator('.earned-card').innerText().then(x=>x.includes('2,5')));
 await page.getByRole('button',{name:'Harika!'}).click();await page.locator('.earned-dialog').waitFor({state:'hidden'});
 await navigate('Market');await page.getByRole('heading',{name:'Reusable Bottle'}).waitFor();
 const hero=page.locator('.market-hero');
 const bg=await hero.evaluate(el=>getComputedStyle(el).backgroundImage);
 if(viewport.width>790){
  const art=hero.locator('.desktop-banner-art');
  assert.equal(await art.isVisible(),true,'desktop Market artwork must be visible');
  assert.equal(await art.getAttribute('src'),'/desktop-art/market.webp','desktop Market must use the supplied original image');
  assert.equal(await art.evaluate(el=>getComputedStyle(el).objectFit),'contain','desktop Market artwork must not be cropped');
  assert.equal(bg,'none','desktop banner should use the supplied image element, not an overlay background');
 }else{
  await page.waitForFunction(()=>document.querySelector('.market-hero')?.classList.contains('has-mobile-art'));
  const art=hero.locator('.mobile-banner-art');
  assert.equal(await art.isVisible(),true,'mobile Market artwork must be visible');
  assert.equal(await art.getAttribute('src'),'/mobile-art/market-mobile.webp','mobile Market must use the supplied original image');
  assert.equal(await art.evaluate(el=>getComputedStyle(el).objectFit),'contain','mobile Market artwork must not be cropped');
  assert.equal(bg,'none','mobile banner should use the supplied image element, not an overlay background');
  assert.equal(await hero.locator('.desktop-banner-art').isVisible(),false,'desktop artwork must not replace the mobile banner');
 }
 assert.equal(await page.locator('.market-image img').count(),1);await page.getByLabel('Ürün veya işletme ara').fill('missing');await page.getByText('Bu arama için ürün bulunamadı.').waitFor();await page.getByLabel('Ürün veya işletme ara').fill('');await page.screenshot({path:'live-dist/market-'+viewport.width+'.png',fullPage:true});
 await navigate('Gruplar');await page.getByLabel('Grup veya şirket adı').fill('Factory');await page.getByRole('button',{name:'Grup oluştur'}).click();await page.getByRole('heading',{name:'Factory'}).waitFor();
 await navigate('Market');await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname==='/api/app/issue-group-voucher'&&r.request().method()==='POST'),page.getByRole('button',{name:'Grup puanıyla al'}).click()]);assert.equal(purchases,1);
 await navigate('İşletmeler');await page.getByLabel('Ürün adı').fill('New bottle');await page.getByLabel('Ürün açıklaması').fill('Long lasting');
 await page.getByLabel('Ürün fotoğrafı').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:tiny});await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname==='/api/app/offer'&&r.request().method()==='POST'),page.getByRole('button',{name:'Ürün ekle',exact:true}).click()]);assert.equal(created,1);
 await context.close();console.log('Marketplace and group UI passed',viewport.width);
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined,args:['--no-sandbox']});for(const viewport of [{width:1280,height:800},{width:390,height:780}])await run(browser,viewport);await browser.close()})().catch(e=>{console.error(e);process.exit(1)});
