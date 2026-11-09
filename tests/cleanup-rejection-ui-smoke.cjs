const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(path.join(process.env.RUNNER_TEMP,'market-qa/node_modules/playwright'));
const U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const tiny=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAIAAADZF8uwAAAAF0lEQVR4nGO0mRbAQAgwEVQxqmgAFAEAC0oBOge4cGoAAAAASUVORK5CYII=','base64');

async function scenario(browser,destination,viewport){
 const reportId=destination==='personal'?U(81):U(82),memberId=U(2),adminId=U(1),groupId=U(5);
 const state={status:'pending',moderations:0,notifications:[],personalBalance:0,groupBalance:0};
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
    assert.equal(actor,'admin');assert.equal(data.report_id,reportId);assert.equal(data.verdict,'rejected');assert.equal(data.count,0);
    assert.equal(state.status,'pending','only pending reports can be moderated');
    state.status='rejected';state.moderations++;
    return r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});
   }
   const report={id:reportId,city:'Adana',claimed_count:2,approved_count:state.status==='rejected'?0:null,status:state.status,ai_status:'unavailable',votes:[]};
   const history=[
    report,
    {id:U(83),city:'Mersin',claimed_count:4,approved_count:null,status:'pending',ai_status:'unavailable'},
    {id:U(84),city:'İzmir',claimed_count:3,approved_count:3,status:'approved',ai_status:'unavailable'}
   ];
   const data={
    '/api/app/me':{profile:{user_id:actor==='admin'?adminId:memberId,display_name:actor==='admin'?'Moderator':'Cleanup member',city:'Adana',is_admin:actor==='admin'},balance_halfpoints:0},
    '/api/app/my-reports':{reports:actor==='member'?history:[]},'/api/app/review-queue':{reports:[]},'/api/app/offers':{offers:[]},
    '/api/app/my-partner':{partner:null},'/api/app/my-offers':{offers:[]},'/api/app/my-vouchers':{vouchers:[]},
    '/api/app/group':{group:destination==='group'?{id:groupId,name:'Factory shift A',is_owner:false,balance_halfpoints:state.groupBalance,members:[]}:null},
    '/api/app/invite':{code:U(8),invited:0,rewarded:0},'/api/app/notifications':{notifications:[]},
    '/api/app/admin/reports':{reports:actor==='admin'&&state.status==='pending'?[report]:[]},
    '/api/app/admin/partners':{partners:[]},'/api/app/admin/spots':{spots:[]}
   };
   return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data[p]||{})});
  });
  await page.goto('http://127.0.0.1:5174/live/',{waitUntil:'domcontentloaded'});
  return page;
 };
 const admin=await makePage('admin');
 if(viewport.width<=790){await admin.locator('.mobile-menu-toggle').click();await admin.locator('#temiz-mobile-menu').getByRole('button',{name:'Управление',exact:true}).click();}
 else await admin.locator('.side-nav').getByRole('button',{name:'Управление',exact:true}).click();
 await admin.getByRole('heading',{name:'Управление'}).waitFor();
 await admin.locator('.review-card').waitFor();
 await admin.locator('.review-card .moderation').getByRole('button',{name:'Отклонить',exact:true}).click();
 await admin.getByText('Действие сохранено.').waitFor();
 assert.equal(state.moderations,1);assert.equal(state.status,'rejected');
 await admin.close();
 const member=await makePage('member');
 await member.getByText('Отклонено',{exact:true}).first().waitFor();
 await member.locator('.redesign-stat-grid').waitFor();
 const stats=member.locator('.redesign-stat-grid .redesign-stat');
 assert.equal(await stats.nth(1).locator('strong').innerText(),'3','total records includes all submitted reports, including rejected ones');
 assert.equal(await stats.nth(2).locator('strong').innerText(),'1','approved cleanup count excludes pending and rejected reports');
 const activity=member.locator('.redesign-activity-row');
 assert.equal(await activity.count(),3,'history retains approved, pending and rejected records');
 const activityText=await activity.allInnerTexts();
 assert.ok(activityText.some(x=>x.includes('Отклонено')),'history clearly labels rejected reports');
 assert.ok(activityText.some(x=>x.includes('На проверке')),'history clearly labels pending reports');
 assert.ok(activityText.some(x=>x.includes('Одобрено')),'history clearly labels approved reports');
 assert.equal(await member.locator('.earned-dialog').count(),0,'rejected cleanup must never show an earned-points dialog');
 assert.equal(state.notifications.length,0,'rejection creates no reward notification');
 assert.equal(state.personalBalance,0);assert.equal(state.groupBalance,0);
 assert.equal(state.moderations,1);
 await context.close();
 console.log('Rejected moderation status/no-reward UI passed',destination,viewport.width);
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined,args:['--no-sandbox']});
 await scenario(browser,'personal',{width:1280,height:800});
 await scenario(browser,'group',{width:390,height:780});
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
