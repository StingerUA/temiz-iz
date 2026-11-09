const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(path.join(process.env.RUNNER_TEMP,'market-qa/node_modules/playwright'));
const tiny=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAIAAADZF8uwAAAAF0lEQVR4nGO0mRbAQAgwEVQxqmgAFAEAC0oBOge4cGoAAAAASUVORK5CYII=','base64');
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const json=(r,d,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(d)});
async function run(browser,width){
 const context=await browser.newContext({viewport:{width,height:850}}),page=await context.newPage();
 await page.route('**/desktop-art/**',r=>r.fulfill({status:200,contentType:'image/png',body:tiny}));
 await page.route('**/mobile-art/account-mobile.png',r=>r.fulfill({status:200,contentType:'image/png',body:tiny}));
 await page.route('**/mobile-art/friends-mobile.png',r=>r.fulfill({status:200,contentType:'image/png',body:tiny}));
 await page.route('**/mobile-art/friends-mobile.png',r=>r.fulfill({status:200,contentType:'image/png',body:tiny}));
 await page.route('**/api/auth/session',r=>json(r,{authenticated:true}));
 await page.route('**/api/assistant-status',r=>json(r,{available:false}));
 await page.route('**/api/app/**',r=>{
  const p=new URL(r.request().url()).pathname;
  const data={
   '/api/app/me':{profile:{user_id:id(1),display_name:'Banner Test',city:'Adana',is_admin:false},email:'test@example.invalid',balance_halfpoints:20},
   '/api/app/my-reports':{reports:[]},'/api/app/review-queue':{reports:[]},'/api/app/offers':{offers:[]},
   '/api/app/my-partner':{partner:null},'/api/app/my-offers':{offers:[]},'/api/app/my-vouchers':{vouchers:[]},
   '/api/app/invite':{code:id(7),invited:1,rewarded:0},'/api/app/group':{group:null},'/api/app/notifications':{notifications:[]},
   '/api/app/insights':{insights:{opted_in:false,country:'TR',streak_days:0,approved_reports:0,approved_items:0,review_count:0,periods:{day:{items:0,reports:0,earned_halfpoints:0,reviews:0},week:{items:0,reports:0,earned_halfpoints:0,reviews:0},month:{items:0,reports:0,earned_halfpoints:0,reviews:0}}}}
  };
  return json(r,data[p]||{},p in data?200:404);
 });
 await page.goto('http://127.0.0.1:5174/live/',{waitUntil:'domcontentloaded'});
 await page.locator(width>790?'.invite-panel.has-desktop-art':'.invite-panel').waitFor();
 const invite=page.locator('.invite-panel .desktop-banner-art');
 assert.equal(await invite.evaluate(e=>getComputedStyle(e).objectFit),width>790?'contain':'fill');
 if(width>790){assert.equal(await invite.isVisible(),true);assert.equal(await page.locator('.invite-panel .copy-link input').count(),1,'invitation link must remain available');}
 else{
  const panel=page.locator('.invite-panel');
  await page.waitForFunction(()=>document.querySelector('.invite-panel')?.classList.contains('has-mobile-art'));
  const art=panel.locator('.mobile-banner-art'),avatar=panel.locator('.invite-icon .user-avatar'),heading=panel.locator('.invite-content h2');
  assert.equal(await art.isVisible(),true,'mobile invite artwork is visible');
  assert.equal(await art.evaluate(e=>getComputedStyle(e).position),'absolute','artwork stays behind the overlay');
  assert.equal(await avatar.isVisible(),true,'the current member avatar is overlaid on the banner');
  assert.equal(await heading.isVisible(),true,'invite text is overlaid on the banner');
  assert.equal(await panel.locator('.invite-content .copy-link input').isVisible(),true,'invite link remains available');
  const pb=await panel.boundingBox(),ab=await avatar.boundingBox(),hb=await heading.boundingBox(),cb=await panel.locator('.copy-link').boundingBox();
  assert.ok(pb&&ab&&hb&&cb&&ab.y>=pb.y&&ab.y+ab.height<pb.y+pb.height/2,'avatar sits in the upper half of the banner');
  assert.ok(hb.y>=pb.y&&hb.y+hb.height<pb.y+pb.height/2,'invite text sits in the upper half of the banner');
  assert.ok(cb.y>=pb.y&&cb.y+cb.height<pb.y+pb.height/2,'invite action stays in the reserved upper half');
 }
 if(width<=790)await page.locator('.mobile-menu-toggle').click();
 if(width<=790)await page.locator('#temiz-mobile-menu .mobile-menu-profile').click();
 else await page.locator('.side-nav').getByRole('button',{name:'Profilim',exact:true}).click();
 await page.locator(width>790?'.profile-hero.has-desktop-art':'.profile-hero').waitFor();
 const profile=page.locator('.profile-hero .desktop-banner-art');
 assert.equal(await profile.isVisible(),width>790);
 assert.equal(await page.locator('.profile-photo-note').isVisible(),width<=790,'remove photo-format note on desktop only');
 if(width>790)assert.equal(await profile.evaluate(e=>getComputedStyle(e).objectFit),'contain');
 if(width<=790){
  const hero=page.locator('.profile-hero'),art=hero.locator('.mobile-banner-art');
  await page.waitForFunction(()=>document.querySelector('.profile-hero')?.classList.contains('has-mobile-art'));
  const main=hero.locator('.profile-hero-main'),avatar=main.locator('.user-avatar-xl'),name=main.locator('h1'),city=main.locator('p').first();
  assert.equal(await art.isVisible(),true,'account page uses its dedicated mobile artwork');
  assert.equal(await art.evaluate(e=>getComputedStyle(e).position),'absolute','account artwork sits behind the profile content');
  assert.equal(await main.evaluate(e=>getComputedStyle(e).position),'absolute','profile content overlays the account artwork');
  assert.equal(await avatar.isVisible(),true,'profile avatar overlays the account artwork');
  assert.equal(await name.isVisible(),true,'profile name overlays the account artwork');
  assert.equal(await city.isVisible(),true,'profile city overlays the account artwork');
  assert.equal(await page.locator('.profile-photo-note').isVisible(),false,'photo-format helper is not placed over the artwork');
  const hb=await hero.boundingBox(),ab=await avatar.boundingBox(),nb=await name.boundingBox(),cb=await city.boundingBox();
  assert.ok(hb&&ab&&nb&&cb&&ab.y+ab.height<hb.y+hb.height/2,'profile avatar is in the upper half of the account banner');
  assert.ok(nb.y+nb.height<hb.y+hb.height/2,'profile name is in the upper half of the account banner');
  assert.ok(cb.y+cb.height<hb.y+hb.height/2,'profile city is in the upper half of the account banner');
  const inviteArt=page.locator('.invite-panel .mobile-banner-art');
  assert.equal(await inviteArt.evaluate(e=>getComputedStyle(e).position),'relative','friends banner remains in its original stacked layout');
 }
 if(width<=790)await page.locator('.mobile-nav').getByRole('button',{name:'Market',exact:true}).click();
 else await page.locator('.side-nav').getByRole('button',{name:'Market',exact:true}).click();
 await page.locator(width>790?'.market-hero.has-desktop-art':'.market-hero').waitFor();
 const market=page.locator('.market-hero .desktop-banner-art');
 assert.equal(await market.isVisible(),width>790);
 if(width>790){
  assert.equal(await market.evaluate(e=>getComputedStyle(e).objectFit),'contain');
  assert.equal(await page.locator('.market-wallet').isVisible(),true,'live points balance stays visible below the art');
  const bounds=await market.boundingBox(),hero=await page.locator('.market-hero').boundingBox();
  assert.ok(bounds&&hero&&bounds.height<=hero.height+1,'artwork fits inside its banner');
 }else{
  const hero=page.locator('.market-hero'),wallet=page.locator('.market-wallet');
  assert.match(await hero.evaluate(e=>getComputedStyle(e).backgroundImage),/market-mobile/,'mobile uses clean text-free Market artwork');
  assert.equal(await hero.evaluate(e=>getComputedStyle(e).backgroundSize),'auto 200%','mobile Market uses the centered artwork crop');
  assert.equal(await page.locator('.market-eyebrow').isVisible(),false,'mobile Market hides the decorative eyebrow');
  assert.equal(await hero.locator('h1').isVisible(),false,'mobile Market hides the banner title');
  assert.equal(await hero.locator('p').isVisible(),false,'mobile Market hides the banner subtitle');
  assert.equal(await wallet.isVisible(),true,'mobile Market keeps the live points counter');
  assert.equal(await wallet.locator('span').isVisible(),false,'mobile Market hides the extra balance caption');
  assert.equal(await wallet.locator('strong').innerText(),'10','mobile counter shows the current account balance');
  assert.equal(await wallet.locator('small').innerText(),'TEMİZ puan','mobile counter keeps only the TEMİZ puan label');
  const hb=await hero.boundingBox(),wb=await wallet.boundingBox(),nb=await wallet.locator('strong').boundingBox(),lb=await wallet.locator('small').boundingBox();
  assert.ok(hb&&wb&&wb.y+wb.height/2>hb.y+hb.height/2,'mobile points counter sits slightly below banner center');
  assert.ok(nb&&lb&&nb.x+nb.width<=lb.x+1,'mobile points number sits to the left of TEMİZ puan');
 }
 await context.close();console.log('Desktop art and mobile fallback checked',width);
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined,args:['--no-sandbox']});try{for(const width of [1280,390])await run(browser,width);}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
