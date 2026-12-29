const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require(path.join(process.env.RUNNER_TEMP,'market-qa/node_modules/playwright'));

async function exercise(browser,width){
 const context=await browser.newContext({viewport:{width,height:820}});
 const page=await context.newPage();
 await page.addInitScript(()=>localStorage.setItem('temiz-onboarding-complete','true'));
 await page.addInitScript(()=>localStorage.setItem('temiz-onboarding-complete','true'));
 await page.route('**/api/auth/session',r=>r.fulfill({status:401,contentType:'application/json',body:'{"error":"not_signed_in"}'}));
 await page.route('**/api/auth/refresh',r=>r.fulfill({status:401,contentType:'application/json',body:'{"error":"not_signed_in"}'}));
 await page.route('**/api/auth/providers',r=>r.fulfill({status:200,contentType:'application/json',body:'{"google":false}'}));
 await page.route('**/api/public/**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(new URL(r.request().url()).pathname.endsWith('/offers')?{offers:[]}:{spots:[]})}));
 await page.goto('http://127.0.0.1:5174/live/',{waitUntil:'domcontentloaded'});
 await page.locator('.topbar').waitFor();
 const state=await page.evaluate(async()=>{
  const header=document.querySelector('.topbar');
  const icon=document.querySelector('.top-logo img');
  const side=document.querySelector('.sidebar .live-brand img');
  const mobile=document.querySelector('.top-mobile-wordmark img');
  const center=document.querySelector('.top-center-wordmark img');
  const rect=e=>{if(!e)return null;const b=e.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height,right:b.right,bottom:b.bottom};};
  const visible=e=>!!e&&getComputedStyle(e).display!=='none'&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0;
  await Promise.all([icon,side,mobile,center].filter(Boolean).map(el=>el.decode()));
  return {header:rect(header),icon:rect(icon),side:rect(side),mobile:rect(mobile),center:rect(center),
   sidebarVisible:visible(side),mobileVisible:visible(mobile)&&visible(mobile?.parentElement),
   centerVisible:visible(center)&&visible(center?.parentElement),
   iconVisible:visible(icon)&&visible(icon?.parentElement),
   imgs:[icon,side,mobile,center].map(e=>({complete:e.complete,naturalWidth:e.naturalWidth,src:e.getAttribute('src')})),
   overflow:document.documentElement.scrollWidth>innerWidth+1};
 });
 assert.equal(state.overflow,false,`header must not create page-wide overflow at ${width}: ${JSON.stringify(state)}`);
 assert.equal(state.imgs.every(i=>i.complete&&i.naturalWidth>0),true,`all images must decode at ${width}`);
 assert.ok(state.imgs.some(i=>i.src?.includes('temiz-favicon')),`brand icon must use new file ${width}`);
 assert.ok(state.imgs.some(i=>i.src?.includes('temiz-wordmark')),`wordmark must use new file ${width}`);
 if(width<=790){
  assert.ok(state.iconVisible&&state.mobileVisible,`mobile pair missing at ${width}: ${JSON.stringify(state)}`);
  assert.equal(state.centerVisible,false,'desktop-centered wordmark must be hidden on mobile');
  assert.ok(state.icon.right<state.mobile.x+1,'mobile symbol must come before TEMIZ wordmark');
  assert.ok(state.mobile.right<state.header.right-40,'mobile logo must leave space for account controls');
  assert.equal(state.sidebarVisible,false,'desktop sidebar should be hidden on mobile');
 }else{
  assert.ok(state.sidebarVisible&&state.centerVisible,'desktop requires sidebar logo and centered header wordmark');
  assert.equal(state.mobileVisible,false,'mobile-only wordmark must be hidden on desktop');
  const h=state.header,c=state.center;
  assert.ok(Math.abs((c.x+c.width/2)-(h.x+h.width/2))<3,'wordmark must be centered in desktop header');
  assert.ok(state.side.x<100&&state.side.y<100,'favicon should be at top-left of desktop');
 }
 console.log('TEMIZ header logos verified',width,state.imgs.map(x=>x.naturalWidth));
 await context.close();
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined,args:['--no-sandbox']});try{for(const w of [1280,390,320])await exercise(browser,w);}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
