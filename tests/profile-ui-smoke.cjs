const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(path.join(process.env.RUNNER_TEMP,'market-qa/node_modules/playwright'));
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
async function run(browser,viewport){
 const context=await browser.newContext({viewport}),page=await context.newPage();
 let profile={user_id:id(1),display_name:'Test Worker',city:'Adana',is_admin:false,bio:'',has_avatar:false,avatar_updated_at:null,created_at:'2026-11-01T09:00:00Z'};
 let photoUploads=0,passwordChanges=0,profileUpdates=0,bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAIAAADZF8uwAAAAF0lEQVR4nGO0mRbAQAgwEVQxqmgAFAEAC0oBOge4cGoAAAAASUVORK5CYII=','base64');
 await page.route('**/api/auth/session',r=>r.fulfill({status:200,contentType:'application/json',body:'{"authenticated":true}'}));
 await page.route('**/api/auth/change-password',r=>{
  passwordChanges++;const body=JSON.parse(r.request().postData());
  assert.equal(body.current_password,'old-password');assert.equal(body.new_password,'new-secure-password-123');
  return r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});
 });
 await page.route('**/api/app/**',async r=>{
  const p=new URL(r.request().url()).pathname,method=r.request().method();
  if(p==='/api/app/avatar'){return r.fulfill({status:200,contentType:'image/png',body:bytes});}
  if(p==='/api/app/profile-update'&&method==='POST'){profileUpdates++;const d=JSON.parse(r.request().postData());assert.equal(d.city,'Düzce');assert.equal(d.bio,'I clean beaches');profile={...profile,display_name:d.display_name,city:d.city,bio:d.bio};return r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});}
  if(p==='/api/app/avatar'&&method==='POST'){photoUploads++;profile={...profile,has_avatar:true,avatar_updated_at:new Date().toISOString()};return r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});}
  if(p==='/api/app/avatar-remove'&&method==='POST'){profile={...profile,has_avatar:false};return r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});}
  const data={'/api/app/me':{profile,email:'worker@example.com',balance_halfpoints:11},'/api/app/my-reports':{reports:[{id:id(10),city:'Gaziantep',claimed_count:2,status:'approved'}]},'/api/app/review-queue':{reports:[]},'/api/app/offers':{offers:[]},'/api/app/my-partner':{partner:null},'/api/app/my-offers':{offers:[]},'/api/app/my-vouchers':{vouchers:[]},'/api/app/invite':{code:id(7),invited:0,rewarded:0},'/api/app/group':{group:null},'/api/app/notifications':{notifications:[]}};
  return r.fulfill({status:p in data?200:404,contentType:'application/json',body:JSON.stringify(data[p]||{})});
 });
 await page.goto('http://127.0.0.1:5174/live/',{waitUntil:'domcontentloaded'});
 await page.getByRole('heading',{name:/Merhaba, Test/}).waitFor();
 assert.equal(await page.getByText('PİLOT',{exact:true}).count(),0);
 assert.equal(await page.getByText('PILOT',{exact:true}).count(),0);
 const profileButton=page.locator('.mobile-nav button').filter({hasText:'Profilim'});
 if(viewport.width<791){await profileButton.click();}else{await page.locator('.side-nav button').filter({hasText:'Profilim'}).click();}
 await page.getByRole('heading',{name:'Test Worker'}).waitFor();
 await page.locator('.profile-section .profile-link').first().click();
 assert.equal(await page.locator('.profile-edit-form select option').count(),81);
 await page.locator('.profile-edit-form select').first().selectOption('Düzce');
 await page.locator('.profile-edit-form textarea').fill('I clean beaches');
 await page.getByRole('button',{name:'Değişiklikleri kaydet'}).click();
 await page.getByText('Bilgilerin kaydedildi.').waitFor();
 assert.equal(profileUpdates,1);assert.equal(await page.getByText('Düzce',{exact:true}).count()>0,true);
 await page.getByRole('button',{name:'Şifre değiştir'}).click();
 await page.locator('input[autocomplete="current-password"]').fill('old-password');
 await page.locator('input[autocomplete="new-password"]').fill('new-secure-password-123');
 await page.getByRole('button',{name:'Şifreyi güncelle'}).click();
 await page.getByText('Şifre değiştirildi.').waitFor();assert.equal(passwordChanges,1);
 const sample=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=96;c.height=96;const ctx=c.getContext('2d');ctx.fillStyle='#44aa55';ctx.fillRect(0,0,96,96);return c.toDataURL('image/png').split(',')[1];});
 await page.locator('.profile-photo-wrap input[type=file]').setInputFiles({name:'avatar.png',mimeType:'image/png',buffer:Buffer.from(sample,'base64')});
 await page.getByText('Profil fotoğrafın güncellendi.').waitFor();assert.equal(photoUploads,1);
 await page.getByRole('button',{name:'Ayarlar',exact:true}).first().click().catch(async()=>{await page.getByRole('button',{name:'Uygulama ayarları'}).click();});
 await page.getByRole('heading',{name:'Ayarlar',level:1}).waitFor();
 await page.screenshot({path:'live-dist/profile-'+viewport.width+'.png',fullPage:true});
 await context.close();console.log('Profile and 81 provinces UI passed',viewport.width);
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined,args:['--no-sandbox']});for(const viewport of [{width:1280,height:800},{width:390,height:780}])await run(browser,viewport);await browser.close();})().catch(e=>{console.error(e);process.exit(1);});
