const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(path.join(process.env.RUNNER_TEMP,'market-qa/node_modules/playwright'));
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const json=(route,body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});

async function run(browser){
 const context=await browser.newContext({viewport:{width:1280,height:800}}),page=await context.newPage();
 await page.addInitScript(()=>localStorage.setItem('temiz-onboarding-complete','true'));
 let releasePrevious,seenPrevious;
 const held=new Promise(resolve=>{releasePrevious=resolve;}),seen=new Promise(resolve=>{seenPrevious=resolve;});
 let visible=true,releaseVisibility,seenVisibility;
 const visibilityHeld=new Promise(resolve=>{releaseVisibility=resolve;}),visibilityStarted=new Promise(resolve=>{seenVisibility=resolve;});
 const period={items:12,reports:3,earned_halfpoints:60,reviews:5};
 await page.route('**/api/auth/session',r=>json(r,{authenticated:true}));
 await page.route('**/api/assistant-status',r=>json(r,{available:false}));
 await page.route('**/api/app/**',async r=>{
  const p=new URL(r.request().url()).pathname;
  if(p==='/api/app/ranking-visibility'&&r.request().method()==='POST'){
   seenVisibility();await visibilityHeld;
   visible=JSON.parse(r.request().postData()).visible;
   return json(r,{ok:true});
  }
  if(p==='/api/app/ranking-month-world')return json(r,{ranking:[{place:4,display_name:visible?'Before visibility':'After visibility',city:'Adana',score_halfpoints:30,is_me:visible}]});
  if(p==='/api/app/ranking-week-world')return json(r,{ranking:[{place:1,display_name:'Old global',city:'Adana',score_halfpoints:60,is_me:true}]});
  if(p==='/api/app/ranking-week-tr'){seenPrevious();await held;return json(r,{ranking:[{place:2,display_name:'Stale weekly',city:'Adana',score_halfpoints:50,is_me:true}]});}
  if(p==='/api/app/ranking-month-tr')return json(r,{ranking:[{place:3,display_name:'Current monthly',city:'Adana',score_halfpoints:40,is_me:true}]});
  const data={
   '/api/app/me':{profile:{user_id:id(1),display_name:'Test',city:'Adana',is_admin:false},balance_halfpoints:20},
   '/api/app/my-reports':{reports:[]},'/api/app/review-queue':{reports:[]},'/api/app/offers':{offers:[]},
   '/api/app/my-partner':{partner:null},'/api/app/my-offers':{offers:[]},'/api/app/my-vouchers':{vouchers:[]},
   '/api/app/invite':{code:id(7),invited:0,rewarded:0},'/api/app/group':{group:null},'/api/app/notifications':{notifications:[]},
   '/api/app/insights':{insights:{opted_in:visible,country:'TR',streak_days:2,best_streak_days:3,approved_reports:3,approved_items:12,review_count:5,periods:{day:period,week:period,month:period}}}
  };
  return json(r,data[p]||{},p in data?200:404);
 });
 await page.goto('http://127.0.0.1:5174/live/',{waitUntil:'domcontentloaded'});
 await page.locator('.side-nav').getByRole('button',{name:'İstatistik',exact:true}).click();
 await page.getByText('Old global',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Türkiye',exact:true}).click();
 await seen;
 assert.equal(await page.getByText('Old global',{exact:true}).count(),0,'old data must disappear immediately after a filter changes');
 await page.getByRole('button',{name:'Bu ay',exact:true}).click();
 await page.getByText('Current monthly',{exact:true}).waitFor();
 const previousResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/app/ranking-week-tr');
 releasePrevious();await previousResponse;
 assert.equal(await page.getByText('Stale weekly',{exact:true}).count(),0,'a delayed response must not overwrite the selected result');
 assert.equal(await page.getByText('Current monthly',{exact:true}).count(),1);
 assert.match(await page.locator('.share-selector select').innerText(),/Sıralama: #3/,'shared rank must use the selected result');
 // Switching filters during a pending visibility POST must reload the active ranking
 // after consent changes; a captured closure for the old filter must not win.
 await page.locator('.rank-consent input[type="checkbox"]').uncheck();
 await visibilityStarted;
 await page.getByRole('button',{name:'Dünya',exact:true}).click();
 await page.getByText('Before visibility',{exact:true}).waitFor();
 releaseVisibility();
 await page.getByText('After visibility',{exact:true}).waitFor();
 assert.equal(await page.getByText('Before visibility',{exact:true}).count(),0,'rankings must refresh after visibility changes');
 assert.equal(await page.locator('.rank-consent input[type="checkbox"]').isChecked(),false);
 await context.close();console.log('Leaderboard filter and consent races passed');
}

(async()=>{
 // With no session cookie this remains local; it must pass the same-origin
 // check rather than mistaking the development server's HTTP URL for HTTPS.
 const response=await fetch('http://127.0.0.1:5174/api/auth/logout',{method:'POST',headers:{Origin:'http://127.0.0.1:5174'}});
 assert.equal(response.status,200,'same-origin requests should work on the HTTP dev server');
 const browser=await chromium.launch({headless:true,executablePath:fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined,args:['--no-sandbox']});
 try{await run(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
