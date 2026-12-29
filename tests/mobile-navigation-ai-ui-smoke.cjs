const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(path.join(process.env.RUNNER_TEMP,'market-qa/node_modules/playwright'));
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const json=(r,body,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
const insight={opted_in:true,country:'TR',streak_days:3,best_streak_days:5,approved_reports:3,approved_items:14,review_count:5,periods:{day:{items:2,reports:1,earned_halfpoints:5,reviews:1},week:{items:9,reports:2,earned_halfpoints:25,reviews:3},month:{items:14,reports:3,earned_halfpoints:40,reviews:5}}};
async function run(browser,width){
 const context=await browser.newContext({viewport:{width,height:740},acceptDownloads:true}),page=await context.newPage();
 await page.addInitScript(()=>{
  localStorage.setItem('temiz-onboarding-complete','true');
  window.__shareGradientCount=0;window.__shareDrawAlphas=[];
  const gradient=CanvasRenderingContext2D.prototype.createLinearGradient;
  CanvasRenderingContext2D.prototype.createLinearGradient=function(...args){
   if(this.canvas.width===1080&&this.canvas.height===1080)window.__shareGradientCount++;
   return gradient.apply(this,args);
  };
  const draw=CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage=function(...args){
   if(this.canvas.width===1080&&this.canvas.height===1080)window.__shareDrawAlphas.push(this.globalAlpha);
   return draw.apply(this,args);
  };
  Object.defineProperty(navigator,'share',{value:undefined,configurable:true});
  Object.defineProperty(navigator,'canShare',{value:undefined,configurable:true});
 });
 insight.approved_items=14;
 await page.route('**/api/auth/session',r=>json(r,{authenticated:true}));
 await page.route('**/api/assistant-status',r=>json(r,{available:true}));
 await page.route('**/api/assistant',r=>{
  assert.equal(r.request().method(),'POST','AI endpoint should only be invoked on submit');
  const payload=JSON.parse(r.request().postData());
  assert.equal(payload.language,'tr');
  if(payload.mode==='image')return json(r,{image:'iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAIAAADZF8uwAAAAF0lEQVR4nGO0mRbAQAgwEVQxqmgAFAEAC0oBOge4cGoAAAAASUVORK5CYII='});
  return json(r,{answer:'Bu cevap canlı sohbette gösterilir.'});
 });
 await page.route('**/api/app/**',r=>{
  const p=new URL(r.request().url()).pathname;
  if(p.startsWith('/api/app/ranking-'))return json(r,{ranking:[{place:1,display_name:'QA Tester',city:'Adana',score_halfpoints:40,is_me:true}]});
  const data={
   '/api/app/me':{profile:{user_id:id(1),display_name:'QA Tester',city:'Adana',is_admin:false,has_avatar:false},email:'qa@example.invalid',balance_halfpoints:40},
   '/api/app/my-reports':{reports:[]},'/api/app/review-queue':{reports:[]},'/api/app/offers':{offers:[]},
   '/api/app/my-partner':{partner:null},'/api/app/my-offers':{offers:[]},'/api/app/my-vouchers':{vouchers:[]},
   '/api/app/invite':{code:id(7),invited:0,rewarded:0},
   '/api/app/group':{group:{id:id(8),name:'QA Group'}},'/api/app/notifications':{notifications:[]},
   '/api/app/insights':{insights:insight}
  };
  return json(r,data[p]||{},p in data?200:404);
 });
 await page.goto('http://127.0.0.1:5174/live/',{waitUntil:'domcontentloaded'});
 await page.getByRole('heading',{name:/Merhaba, QA/}).waitFor();
 await page.getByRole('heading',{name:'Günlük görevler',exact:true}).first().waitFor();
 assert.equal(await page.locator('.mobile-nav').isVisible(),true,'four shortcut bottom dock must be visible');
 assert.deepEqual(await page.locator('.mobile-nav button').evaluateAll(xs=>xs.map(x=>x.getAttribute('aria-label')||x.innerText.trim())),['Ana sayfa','İstatistik','Temizlik','Market','Temiz AI'],'bottom dock contains five items with raised Cleaning in the middle and AI on the right');
 assert.equal(await page.locator('.mobile-nav button.cleaning-action svg.lucide-camera').count(),1,'central Cleaning retains the familiar camera icon');
 const buttonBoxes=await page.locator('.mobile-nav button').evaluateAll(xs=>xs.map(el=>({top:el.getBoundingClientRect().top,x:el.getBoundingClientRect().x,width:el.getBoundingClientRect().width})));
 assert.equal(buttonBoxes.length,5,'five mobile navigation buttons');
 assert.ok(buttonBoxes[2].top<buttonBoxes[1].top-12&&buttonBoxes[2].top<buttonBoxes[3].top-12,'Cleaning icon must be raised above adjacent navigation buttons');
 const center=buttonBoxes[2].x+buttonBoxes[2].width/2;
 assert.ok(Math.abs(center-width/2)<15,'Cleaning must be horizontally centered');
 assert.equal(await page.locator('.mobile-nav button.ai-bottom-action svg.lucide-sparkles').count(),1,'Temiz AI occupies final tab');
 assert.equal(await page.locator('.mobile-nav button.ai-bottom-action').evaluate(el=>getComputedStyle(el).backgroundImage),'none','AI button background matches the other ordinary tabs');
 assert.equal(await page.locator('.mobile-nav button.ai-bottom-action').evaluate(el=>getComputedStyle(el).borderTopWidth),'0px','AI button has no special badge border');
 assert.equal(await page.locator('.mobile-nav button.ai-bottom-action span').isVisible(),true,'Temiz AI caption is visible');
 assert.equal(await page.locator('.topbar .language').count(),0,'language picker is absent from the header');
 assert.equal(await page.locator('.mobile-nav button').count(),5);
 assert.equal(await page.locator('.mobile-menu-toggle').isVisible(),true);
 assert.equal(await page.locator('.ai-fab').isVisible(),false,'the mobile floating AI shortcut must not duplicate the dock');
 await page.locator('.mobile-menu-toggle').click();
 await page.locator('#temiz-mobile-menu').waitFor();
 assert.equal(await page.locator('#temiz-mobile-menu .mobile-menu-profile').count(),1);
 assert.deepEqual((await page.locator('#temiz-mobile-menu .mobile-menu-link').allInnerTexts()).slice(0,5),['Eğitim','Harita','Gruplar','İncele','İşletmeler']);
 assert.equal(await page.locator('#temiz-mobile-menu').getByRole('button',{name:'Market',exact:true}).count(),0,'Cleaning Market should not be repeated in menu');
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('#temiz-mobile-menu').count(),0,'Escape should close drawer');
 await page.locator('.mobile-nav button.cleaning-action').click();
 await page.locator('.form-panel').waitFor();
 const destinationField=page.locator('.form-panel label.field').filter({hasText:'Puanların nereye aktarılsın?'}).locator('select');
 await destinationField.waitFor();
 assert.equal(await destinationField.inputValue(),'personal','new cleanup reports default to the personal points account');
 assert.deepEqual(await destinationField.locator('option').evaluateAll(xs=>xs.map(x=>x.value)),['personal','group'],'cleanup form exposes both personal and group destinations when membership exists');
 assert.match(await destinationField.locator('option[value="group"]').innerText(),/QA Group/,'group destination identifies the member group');
 await destinationField.selectOption('group');
 assert.equal(await destinationField.inputValue(),'group','user can direct cleanup points to the group account');
 await destinationField.selectOption('personal');
 assert.equal(await destinationField.inputValue(),'personal','user can switch cleanup points back to the personal account');
 await page.locator('.mobile-nav').getByRole('button',{name:'Ana sayfa',exact:true}).click();
 await page.getByRole('heading',{name:/Merhaba, QA/}).waitFor();
 await page.locator('.mobile-nav').getByRole('button',{name:'Market',exact:true}).click();
 await page.locator('.market-page').waitFor();
 const marketHero=page.locator('.market-hero');
 await page.waitForFunction(()=>document.querySelector('.market-hero')?.classList.contains('has-mobile-art'));
 const marketArt=marketHero.locator('.mobile-banner-art');
 assert.equal(await marketArt.isVisible(),true,'Market hero shows its dedicated clean text-free artwork');
 assert.equal(await marketArt.getAttribute('src'),'/mobile-art/market-mobile.webp','Market hero loads the supplied mobile artwork');
 assert.equal(await marketArt.evaluate(el=>getComputedStyle(el).objectFit),'contain','mobile Market artwork is not cropped');
 assert.equal(await marketHero.evaluate(el=>getComputedStyle(el).backgroundImage),'none','mobile Market has no CSS background overlay');
 await page.locator('.mobile-nav').getByRole('button',{name:'Ana sayfa',exact:true}).click();
 await page.getByRole('heading',{name:/Merhaba, QA/}).waitFor();
 await page.locator('.invite-panel').waitFor();
 const invite=page.locator('.invite-panel'),inviteArt=invite.locator('.mobile-banner-art');
 await page.waitForFunction(()=>document.querySelector('.invite-panel')?.classList.contains('has-mobile-art'));
 assert.equal(await inviteArt.isVisible(),true,'invite banner shows its dedicated mobile artwork');
 assert.equal(await inviteArt.getAttribute('src'),'/mobile-art/friends-mobile.webp','invite banner loads the supplied mobile artwork');
 assert.equal(await inviteArt.evaluate(el=>getComputedStyle(el).objectFit),'contain','invite artwork is fully visible');
 assert.equal(await invite.evaluate(el=>getComputedStyle(el).backgroundImage),'none','invite banner has no CSS background overlay');
 assert.equal(await invite.evaluate(el=>getComputedStyle(el,'::before').content),'none','invite fade overlay is removed');
 await page.locator('.top-actions .avatar-link').click();
 await page.locator('.profile-hero h1').getByText('QA Tester').waitFor();
 const profileHero=page.locator('.profile-hero');
 await page.waitForFunction(()=>document.querySelector('.profile-hero')?.classList.contains('has-mobile-art'));
 const profileArt=profileHero.locator('.mobile-banner-art');
 assert.equal(await profileArt.isVisible(),true,'profile hero shows its dedicated mobile artwork');
 assert.equal(await profileArt.getAttribute('src'),'/mobile-art/account-mobile.webp','profile hero loads the supplied account artwork');
 assert.equal(await profileArt.evaluate(el=>getComputedStyle(el).objectFit),'cover','account artwork fills the compact mobile banner');
 assert.equal(await profileHero.evaluate(el=>getComputedStyle(el).backgroundImage),'none','profile hero has no CSS background overlay');
 assert.equal(await page.locator('.profile-impact,.impact-terminal,.ranking-table').count(),0,'profile must not duplicate leaderboard');
 await page.locator('.mobile-nav button.ai-bottom-action').click();
 await page.getByRole('heading',{name:'Temiz AI'}).waitFor();
 await page.locator('#temiz-ai-message').fill('Plastik nasıl ayrılır?');
 await page.locator('.ai-chat-form button[type=submit]').click();
 await page.getByText('Bu cevap canlı sohbette gösterilir.',{exact:true}).waitFor();
 await page.locator('.mobile-nav').getByRole('button',{name:'İstatistik',exact:true}).click();
 await page.locator('.impact-terminal-table').waitFor();
 assert.match(await page.locator('.impact-terminal-table').innerText(),/14/,'verified aggregate items shown in impact tracker');
 await page.getByRole('button',{name:'AI ile tasarım üret'}).click();
 await page.locator('.share-preview').waitFor();
 const downloaded=page.waitForEvent('download',{timeout:15000});
 await page.getByRole('button',{name:'Görseli paylaş / indir'}).click();
 const achievement=await downloaded;
 assert.equal(achievement.suggestedFilename(),'temiz-impact.png');
 const composition=await page.evaluate(()=>({gradients:window.__shareGradientCount,alphas:window.__shareDrawAlphas}));
 assert.equal(composition.gradients,0,'social achievement export must not draw any darkening gradient');
 assert.ok(composition.alphas.length>0&&composition.alphas.every(a=>a===1),'achievement artwork must draw at full opacity');
 insight.approved_items=0;
 await page.locator('.mobile-nav').getByRole('button',{name:'Ana sayfa',exact:true}).click();
 await page.locator('.mobile-nav').getByRole('button',{name:'İstatistik',exact:true}).click();
 await page.getByText('Tohum',{exact:true}).waitFor();
 assert.equal(await page.locator('.eco-level-icon.seed-leaf svg').count(),1,'Tohum displays a green leaf, not the former star');
 const fixedBefore=await page.locator('.mobile-nav button.ai-bottom-action').boundingBox();
 await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
 await page.waitForTimeout(120);
 const fixedAfter=await page.locator('.mobile-nav button.ai-bottom-action').boundingBox();
 assert.ok(fixedBefore&&fixedAfter);
 assert.ok(Math.abs(fixedBefore.y-fixedAfter.y)<3,'AI dock button stays anchored while scrolling');
 const sizing=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,offenders:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return s.position!=='fixed'&&r.width>0&&(r.right>innerWidth+2||r.left<-2)}).slice(0,12).map(e=>({tag:e.tagName,className:typeof e.className==='string'?e.className:'',right:Math.round(e.getBoundingClientRect().right),left:Math.round(e.getBoundingClientRect().left)}))}));
 if(sizing.scrollWidth>sizing.width+1)console.error('Horizontal overflow diagnostics',JSON.stringify(sizing));
 assert.ok(sizing.scrollWidth<=sizing.width+1,'mobile layout must not overflow horizontally');
 await page.screenshot({path:`live-dist/menu-ai-${width}.png`,fullPage:true});
 await context.close();console.log('Mobile menu, tasks, impact tracker and AI chat passed',width);
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined,args:['--no-sandbox']});try{for(const width of [390,320])await run(browser,width)}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1);});
