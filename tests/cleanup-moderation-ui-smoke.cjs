const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(path.join(process.env.RUNNER_TEMP,'market-qa/node_modules/playwright'));
const U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const tiny=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAIAAADZF8uwAAAAF0lEQVR4nGO0mRbAQAgwEVQxqmgAFAEAC0oBOge4cGoAAAAASUVORK5CYII=','base64');

async function scenario(browser,destination,viewport){
 const reportId=destination==='personal'?U(61):U(62),memberId=U(2),adminId=U(1),groupId=U(5);
 const state={approved:false,balance:0,notifications:[],moderations:0};
 const context=await browser.newContext({viewport});
 const makePage=async(actor)=>{
  const page=await context.newPage();
  await page.addInitScript(()=>{localStorage.setItem('temiz-onboarding-complete','true');localStorage.setItem('temiz-ui-language','ru');});
  await page.route('**/api/public/announcements',r=>r.fulfill({status:200,contentType:'application/json',body:'{"announcements":[]}'}));
  await page.route('**/api/auth/session',r=>r.fulfill({status:200,contentType:'application/json',body:'{"authenticated":true}'}));
  await page.route('**/api/app/**',async r=>{
   const url=new URL(r.request().url()),p=url.pathname,method=r.request().method();
   if(p.startsWith('/api/app/photo/'))return r.fulfill({status:200,contentType:'image/png',body:tiny});
   if(p==='/api/app/moderate-report'&&method==='POST'){
    const data=JSON.parse(r.request().postData()||'{}');
    assert.equal(actor,'admin');assert.equal(data.report_id,reportId);assert.equal(data.verdict,'approved');assert.equal(data.count,1);
    assert.equal(state.approved,false,'report must be moderated only once in this UI scenario');
    state.approved=true;state.moderations++;
    state.balance=destination==='personal'?5:0;
    state.notifications=[{id:U(destination==='personal'?71:72),kind:destination==='personal'?'cleanup':'group_cleanup',halfpoints:5,created_at:'2026-11-09T12:00:00Z'}];
    return r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});
   }
   if(p==='/api/app/notification-read'&&method==='POST'){
    state.notifications=[];return r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});
   }
   const report={id:reportId,city:'Adana',claimed_count:1,approved_count:null,status:'pending',ai_status:'unavailable',votes:[]};
   const data={
    '/api/app/me':{profile:{user_id:actor==='admin'?adminId:memberId,display_name:actor==='admin'?'Moderator':'Cleanup member',city:'Adana',is_admin:actor==='admin'},balance_halfpoints:actor==='member'?state.balance:0},
    '/api/app/my-reports':{reports:[]},'/api/app/review-queue':{reports:[]},'/api/app/offers':{offers:[]},
    '/api/app/my-partner':{partner:null},'/api/app/my-offers':{offers:[]},'/api/app/my-vouchers':{vouchers:[]},
    '/api/app/group':{group:destination==='group'?{id:groupId,name:'Factory shift A',is_owner:false,balance_halfpoints:state.approved?5:0,members:[]}:null},
    '/api/app/invite':{code:U(8),invited:0,rewarded:0},
    '/api/app/notifications':{notifications:actor==='member'?state.notifications:[]},
    '/api/app/admin/reports':{reports:actor==='admin'&&!state.approved?[report]:[]},
    '/api/app/admin/partners':{partners:[]},'/api/app/admin/spots':{spots:[]}
   };
   return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data[p]||{})});
  });
  await page.goto('http://127.0.0.1:5174/live/',{waitUntil:'domcontentloaded'});
  await page.getByRole('heading',{name:'Поздравляем!'}).waitFor({state:'detached'}).catch(()=>{});
  return page;
 };
 const admin=await makePage('admin');
 if(viewport.width<=790){await admin.locator('.mobile-menu-toggle').click();await admin.locator('#temiz-mobile-menu').getByRole('button',{name:'Управление',exact:true}).click();}
 else await admin.locator('.side-nav').getByRole('button',{name:'Управление',exact:true}).click();
 await admin.getByRole('heading',{name:'Управление'}).waitFor();
 await admin.locator('.review-card').waitFor();
 await admin.locator('.review-card .moderation').getByRole('button',{name:'Одобрить',exact:true}).click();
 await admin.getByText('Действие сохранено.').waitFor();
 assert.equal(state.moderations,1);
 await admin.close();
 const member=await makePage('member');
 await member.getByRole('heading',{name:'Поздравляем!'}).waitFor();
 const dialog=member.locator('.earned-card');
 const text=await dialog.innerText();
 assert.match(text,/2,5/,'approved report notification shows the correct 2.5 TEMİZ points');
 if(destination==='group')assert.match(text,/начислено вашей группе/,'group reward notification identifies the group destination');
 else assert.doesNotMatch(text,/начислено вашей группе/,'personal reward notification must not claim points went to a group');
 assert.equal(state.moderations,1);
 await context.close();
 console.log('Moderation and reward notification UI passed',destination,viewport.width);
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined,args:['--no-sandbox']});
 await scenario(browser,'personal',{width:1280,height:800});
 await scenario(browser,'group',{width:390,height:780});
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
