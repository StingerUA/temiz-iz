// Browser journey against the real eco-edu handler and SQL (in-memory Postgres).
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(path.join(process.env.RUNNER_TEMP,'market-qa/node_modules/playwright'));
const shot=process.env.EDU_SHOTS;
(async()=>{
 const {educationServer,id}=await import('./education-server.mjs'),{content}=await import('../education/build.mjs');
 const mods=content(),byPrompt=new Map(mods.flatMap(m=>[...m.questions,...m.lessons.flatMap(l=>l.questions)]).map(q=>[q.prompt,q]));
 const browser=await chromium.launch({headless:true,...(require('node:fs').existsSync('/usr/bin/google-chrome')?{executablePath:'/usr/bin/google-chrome'}:{})});
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAIAAADZF8uwAAAAF0lEQVR4nGO0mRbAQAgwEVQxqmgAFAEAC0oBOge4cGoAAAAASUVORK5CYII=','base64');
 async function open(user,width,server,broken=false){
  const context=await browser.newContext({viewport:{width,height:820},reducedMotion:'reduce'}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.addInitScript(()=>localStorage.setItem('temiz-onboarding-complete','true'));
  const json=(r,b,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(b)});
  await page.route('**/api/**',async r=>{
   const q=r.request(),p=new URL(q.url()).pathname;
   if(!user)return json(r,p==='/api/auth/providers'?{google:false}:{error:'not_signed_in'},p==='/api/auth/providers'?200:401);
   if(p.startsWith('/api/app/edu')){
    if(broken)return json(r,{code:'NOT_FOUND'},404);
    const res=await server.handle(new Request('https://example.supabase.co/functions/v1/eco-edu'+p.slice('/api/app'.length),{method:q.method(),headers:{Authorization:'Bearer user'+user,...(q.headers()['content-type']?{'Content-Type':q.headers()['content-type']}:{})},body:q.method()==='POST'?q.postDataBuffer():undefined}));
    return r.fulfill({status:res.status,contentType:res.headers.get('Content-Type'),body:Buffer.from(await res.arrayBuffer())});
   }
   const balance=server?Number((await server.db.query(`select coalesce(sum(halfpoints),0) v from eco_ledger where user_id='${id(user)}'`)).rows[0].v):0;
   const data={'/api/auth/session':{authenticated:true},'/api/app/me':{profile:{user_id:id(user),display_name:'QA Tester',city:'Adana',is_admin:user===2,has_avatar:false},email:'qa@example.invalid',balance_halfpoints:balance},'/api/app/my-reports':{reports:[]},'/api/app/review-queue':{reports:[]},'/api/app/offers':{offers:[]},'/api/app/my-partner':{partner:null},'/api/app/my-offers':{offers:[]},'/api/app/my-vouchers':{vouchers:[]},'/api/app/invite':{code:id(7),invited:0,rewarded:0},'/api/app/group':{group:null},'/api/app/notifications':{notifications:[]},'/api/app/admin/reports':{reports:[]},'/api/app/admin/partners':{partners:[]},'/api/app/admin/announcements':{announcements:[]},'/api/app/admin/spots':{spots:[]}};
   return json(r,data[p]||{},p in data?200:404);
  });
  await page.goto('http://127.0.0.1:5174/live/',{waitUntil:'domcontentloaded'});await page.locator('.redesign-dashboard').waitFor();
  const go=async name=>{if(width>790)await page.locator('.side-nav').getByRole('button',{name,exact:true}).click();else{await page.locator('.mobile-menu-toggle').click();await page.locator('.mobile-menu-panel').getByRole('button',{name,exact:true}).click();}};
  const snap=async n=>{if(shot)await page.screenshot({path:`${shot}/${n}-${width}.png`});};
  const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no sideways scrolling');
  return {page,go,snap,fits,errors,close:()=>context.close()};
 }
 async function solve(page,wrongFirst=false,snap){
  let first=wrongFirst;
  while(await page.locator('.edu-quiz').count()){
   const q=byPrompt.get(await page.locator('.edu-quiz h2').innerText());assert.ok(q);
   const wrong=first&&q.kind!=='match';
   if(q.kind==='match'){const labels=page.locator('.edu-match label');for(let i=0;i<await labels.count();i++){const l=await labels.nth(i).locator('span').innerText();await labels.nth(i).locator('select').selectOption(q.data.pairs.find(p=>p[0]===l)[1]);}}
   else{const right=q.kind==='tf'?(q.data.correct?0:1):q.data.correct;await page.locator('.edu-option').nth(wrong?(right+1)%await page.locator('.edu-option').count():right).click();}
   await page.getByRole('button',{name:'Kontrol et'}).click();await page.locator(wrong?'.edu-feedback.bad':'.edu-feedback.good').waitFor();if(wrong&&snap)await snap('wrong');
   first=false;await page.locator('.edu-feedback .edu-button').click();await page.waitForTimeout(30);
  }
 }
 for(const width of [1280,390]){
  const blank=await educationServer({seed:false}),e=await open(2,width,blank);await e.go('Yönetim');await e.page.getByRole('button',{name:'Hazır 10 modülü yükle'}).click();await e.page.getByText('Hazır içerikler yüklendi.').waitFor();assert.equal((await blank.call(2,'/admin')).body.modules.length,10);assert.deepEqual(e.errors,[]);await e.close();
  const server=await educationServer(),u=await open(1,width,server),{page,go,snap,fits}=u;
  await page.locator('.edu-teaser').waitFor();await go('Eğitim');
  await page.getByRole('heading',{name:'Öğrenme yolculuğun'}).waitFor();assert.equal(await page.locator('.edu-path>li').count(),10);assert.equal(await page.locator('.edu-path li.locked button:disabled').count(),9);await fits();await snap('path');
  await page.locator('.edu-path li.current button').click();await page.locator('.edu-steps').waitFor();assert.equal(await page.locator('.edu-steps .test').isDisabled(),true);await fits();await snap('module');
  for(let i=0;i<2;i++){
   await page.locator('.edu-steps button').nth(i).click();await page.locator('.edu-article h2').waitFor();if(!i){await snap('article');await page.locator('.edu-session-body').evaluate(e=>e.scrollTo(0,e.scrollHeight/2));await page.waitForFunction(()=>Number(document.querySelector('.edu-session .edu-bar').ariaValueNow||document.querySelector('.edu-session .edu-bar').getAttribute('aria-valuenow'))>15);}
   if(!i&&shot){await page.locator('.edu-chart').scrollIntoViewIfNeeded();await snap('article2');}
   await page.getByRole('button',{name:'Etkinliğe geç'}).click();await server.waited();await solve(page,!i,snap);
   await page.getByText('+20 TEMİZ puan kazandın').waitFor({state:'attached'});if(!i)await snap('success');await page.getByRole('button',{name:'Devam',exact:true}).click();await page.locator('.edu-session').waitFor({state:'detached'});
  }
  await page.locator('.edu-steps .test').click();await page.locator('.edu-quiz').waitFor();await solve(page);
  await page.getByRole('heading',{name:'Modül tamamlandı!'}).waitFor();await page.getByText('Yeni modül açıldı').waitFor();await snap('module-done');
  await page.locator('.edu-unlocked').click();await page.getByRole('heading',{name:mods[1].title}).waitFor();
  await page.locator('.edu-back').click();await page.locator('.edu-path li.done').waitFor();assert.equal(await page.locator('.edu-path li.locked').count(),8);await snap('path-after');
  await page.reload();await page.locator('.redesign-dashboard').waitFor();assert.match(await page.locator('.redesign-stat').first().innerText(),/60/,'education points are in the ordinary balance');
  await go('Eğitim');assert.equal(await page.locator('.edu-path li.done').count()||(await page.locator('.edu-path li.done').waitFor(),1),1,'progress survives a reload');
  assert.deepEqual(u.errors,[]);await u.close();

  const a=await open(2,width,server);await a.go('Yönetim');
  const admin=a.page.locator('.edu-admin');await admin.getByRole('heading',{name:'Eğitim Yönetimi'}).waitFor();await admin.getByRole('button',{name:'İçerikler'}).first().waitFor();await a.snap('admin');
  await admin.getByRole('button',{name:'Yeni modül'}).click();await admin.getByLabel('Modül başlığı').fill('QA modülü');await admin.getByLabel('Yayında (kapalıysa taslak)').check();await admin.getByRole('button',{name:'Kaydet'}).click();
  const row=admin.locator(':scope>.edu-admin-row').last();await row.getByText('11. QA modülü').waitFor();
  await row.getByRole('button',{name:'İçerikler'}).click();await row.getByRole('button',{name:'Yazı ekle'}).click();await row.getByLabel('Yazı başlığı').fill('QA yazısı');await row.getByLabel('Paragraf',{exact:true}).fill('Metin');
  await row.getByRole('button',{name:'Görsel',exact:true}).click();await row.getByLabel('Görsel dosyası').setInputFiles({name:'a.png',mimeType:'image/png',buffer:png});await row.locator('.edu-block img').waitFor();
  await a.snap('admin-form');await row.getByLabel('Yayında (kapalıysa taslak)').check();await row.getByRole('button',{name:'Kaydet'}).click();await row.getByText('QA yazısı').waitFor();
  await row.getByRole('button',{name:'Soru ekle'}).first().click();await row.getByLabel('Soru',{exact:true}).fill('QA sorusu?');for(const [i,x] of ['a','b','c'].entries())await row.getByLabel(`${i+1}. seçenek`,{exact:true}).fill(x);await row.getByLabel('2. seçenek doğru').check();await row.getByRole('button',{name:'Kaydet'}).click();await row.getByText('QA sorusu?').waitFor();
  await row.getByRole('button',{name:'Video ekle'}).click();await row.getByLabel('Video başlığı').fill('QA video');await row.getByLabel('Video bağlantısı').fill('https://example.com/page');await row.getByRole('button',{name:'Kaydet'}).click();await admin.getByText('Bağlantı YouTube adresi').waitFor();
  await row.getByLabel('Video bağlantısı').fill('https://youtu.be/abcdefghijk');await row.getByRole('button',{name:'Kaydet'}).click();await row.locator('strong',{hasText:'QA video'}).waitFor();
  await row.getByRole('button',{name:'Modül: sil'}).click();await admin.getByText('Silindi.').waitFor();assert.equal((await server.call(2,'/admin')).body.modules.length,10);await a.fits();assert.deepEqual(a.errors,[]);await a.close();

  const g=await open(0,width,null);await g.go('Eğitim');await g.page.getByText('İlerlemeni kaydetmek ve puan kazanmak için giriş yap.').waitFor();await g.page.locator('.edu-path li.current button').click();await g.page.locator('.edu-steps button').first().click();await g.page.getByRole('button',{name:'Etkinliğe geç'}).click();await solve(g.page);await g.page.locator('.edu-success').waitFor();assert.equal(await g.page.locator('.edu-points').count(),0);assert.deepEqual(g.errors,[]);await g.close();
  const b=await open(1,width,server,true);await b.go('Eğitim');await b.page.getByText('İlerleme şu an kaydedilemiyor').waitFor();assert.deepEqual(b.errors,[]);await b.close();
 }
 await browser.close();console.log('education UI smoke passed');
})().catch(e=>{console.error(e);process.exit(1);});
