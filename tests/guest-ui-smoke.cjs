const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(path.join(process.env.RUNNER_TEMP,'market-qa/node_modules/playwright'));
async function run(browser,viewport){
 const context=await browser.newContext({viewport}),page=await context.newPage();let privateRequests=0,publicRequests=0,announcementRequests=0,writeRequests=0;
 await page.route('**/api/auth/session',r=>r.fulfill({status:401,contentType:'application/json',body:'{"authenticated":false}'}));
 await page.route('**/api/auth/refresh',r=>r.fulfill({status:401,contentType:'application/json',body:'{"error":"not_signed_in"}'}));
 await page.route('**/api/auth/providers',r=>r.fulfill({status:200,contentType:'application/json',body:'{"google":false}'}));
 await page.route('**/api/assistant-status',r=>r.fulfill({status:200,contentType:'application/json',body:'{"available":false}'}));
 await page.route('**/api/public/**',r=>{if(new URL(r.request().url()).pathname==='/api/public/announcements'){announcementRequests++;return r.fulfill({status:200,contentType:'application/json',body:'{\"announcements\":[]}'});}publicRequests++;return r.fulfill({status:200,contentType:'application/json',body:'{}'});});
 await page.route('**/api/app/**',r=>{privateRequests++;if(r.request().method()!=='GET')writeRequests++;return r.fulfill({status:401,contentType:'application/json',body:'{"error":"not_signed_in"}'});});
 const navigate=async label=>{
  if(viewport.width<=790){
   if(['Ana sayfa','İstatistik','Market','Temizlik','Главная','Статистика','Маркет','Уборка'].includes(label)){
    await page.locator('.mobile-nav').getByRole('button',{name:label,exact:true}).click();
   }else{
    await page.locator('.mobile-menu-toggle').click();
    if(label==='Profilim')await page.locator('#temiz-mobile-menu .mobile-menu-profile').click();
    else await page.locator('#temiz-mobile-menu').getByRole('button',{name:label,exact:true}).click();
   }
  }else await page.locator('.side-nav').getByRole('button',{name:label,exact:true}).click();
  await page.locator('.demo-banner').waitFor();
 };
 const checkAuth=async button=>{await button.click();await page.locator('.guest-auth-overlay').waitFor();await page.getByRole('button',{name:'Hesap oluşturmadan gez'}).click();assert.equal(await page.locator('.guest-auth-overlay').count(),0);};
 await page.goto('http://127.0.0.1:5174/live/',{waitUntil:'domcontentloaded'});
 await page.locator('.onboarding-overlay').waitFor();
 assert.equal(await page.getByRole('heading',{name:'Daha Temiz Bir Dünya Seninle Başlar!'}).count(),1,'Turkish is the first-visit default');
 assert.equal(await page.locator('.onboarding-card > p').innerText(),'Attığın her küçük adım büyük bir değişim yaratır. Çevreni temizle, doğaya katkı sağla ve daha sürdürülebilir bir gelecek için harekete geç.');
 await page.getByRole('button',{name:'Русский diline geç'}).click();
 assert.equal(await page.getByRole('heading',{name:'Чистый мир начинается с тебя!'}).count(),1,'language switch translates the current card');
 assert.equal(await page.locator('.onboarding-card > p').innerText(),'Даже небольшой шаг может многое изменить. Убирай мусор вокруг себя, помогай природе и участвуй в создании более устойчивого будущего.');
 await page.getByRole('button',{name:'Продолжить →',exact:true}).click();
 assert.equal(await page.getByRole('heading',{name:'Каждая уборка имеет значение!'}).count(),1);
 assert.equal(await page.locator('.onboarding-card > p').innerText(),'Фотографируй мусор вокруг себя, завершай уборку и получай баллы YULA после проверки с помощью искусственного интеллекта.');
 await page.getByRole('button',{name:'Продолжить →',exact:true}).click();
 assert.equal(await page.getByRole('heading',{name:'Следи за своим вкладом и получай награды!'}).count(),1);
 assert.equal(await page.locator('.onboarding-card > p').innerText(),'Используй заработанные баллы YULA на Маркете наград, отслеживай достижения, вступай в сообщества и смотри, как меняется мир благодаря тебе.');
 await page.getByRole('button',{name:'Переключить на турецкий'}).click();
 assert.equal(await page.getByRole('heading',{name:'Etkini Gör, Ödüllerini Keşfet!'}).count(),1,'switching back translates the third card');
 await page.getByRole('button',{name:'Başlayalım →',exact:true}).click();
 assert.equal(await page.locator('.onboarding-overlay').count(),0);
 await page.locator('.demo-banner').waitFor();
 assert.equal(await page.locator('.topbar .language').count(),0,'top header must not show language controls');
 assert.match(await page.locator('.demo-banner').innerText(),/0/);
 assert.deepEqual(await page.locator('.redesign-stat strong').allTextContents(),['0','0','0'],'guest dashboard personal metrics must all be zero');
 assert.equal(await page.locator('.invite-panel').count(),0,'guest dashboard must not show invented invite rewards');
 assert.equal(await page.locator('.redesign-welcome h1').innerText(),'Merhaba 👋','guest greeting must not contain a fictitious name');
 assert.equal(await page.locator('input[type=password]').count(),0);
 assert.equal(await page.locator('.impact-card').count(),0,'homepage must not show the removed environmental impact cards');
 assert.equal(await page.getByText('Günlük görevler',{exact:true}).count()>0,true,'home must show tasks');
 if(viewport.width<=790){assert.deepEqual(await page.locator('.mobile-nav button').evaluateAll(xs=>xs.map(x=>x.getAttribute('aria-label')||x.innerText.trim())),['Ana sayfa','İstatistik','Temizlik','Market','YULA AI'],'five mobile tabs with central Cleaning and final AI');assert.equal(await page.locator('.mobile-menu-toggle').isVisible(),true,'hamburger control must be visible');}
 await navigate('Profilim');
 const name=await page.locator('.profile-hero h1').innerText();
 assert.equal(name,'Profilim','guest profile must not invent a personal name');
 assert.deepEqual(await page.locator('.profile-stats strong').allTextContents(),['0','0','0'],'guest profile statistics must be zero');
 assert.equal(await page.getByText('demo@example.invalid').count(),0,'guest profile must not invent an email address');
 assert.equal(await page.locator('.impact-card').count(),0,'profile must not duplicate leaderboard impact widgets');
 await checkAuth(page.locator('.profile-section-head .profile-link').first());
 await navigate('Gruplar');
 assert.doesNotMatch(await page.locator('.group-page').innerText(),/Yeşil Gelecek Ekibi|Derya Çelik|Ali Yıldız/,'guest group page must not show invented members');
 assert.equal(await page.locator('.group-summary').count(),0,'guest must not receive a fabricated group balance');
 await checkAuth(page.getByRole('button',{name:'Kendi grubunu oluştur'}));
 await navigate('Market');
 assert.equal(await page.locator('.market-card').count(),0,'guest market must not show sample products');
 await page.getByRole('textbox',{name:'Ürün veya işletme ara'}).fill('Matara');
 assert.equal(await page.locator('.market-card').count(),0);
 await checkAuth(page.getByRole('button',{name:'Puan kazanmak için katıl'}));
 await navigate('İstatistik');
 await page.getByText('Henüz sıralamaya katılan yok.',{exact:true}).waitFor();
 assert.equal(await page.locator('.ranking-table').count(),0,'guest leaderboard must not show fictional people');
 await page.getByRole('button',{name:'Türkiye',exact:true}).click();
 await page.getByRole('button',{name:'Bu ay',exact:true}).click();
 assert.match(await page.locator('.ranking-table').innerText(),new RegExp(name));
 await checkAuth(page.getByRole('button',{name:'Görseli paylaş / indir'}));
 await navigate('Harita');
 assert.equal(await page.locator('.guest-map-canvas').count(),1);
 await page.getByText('Bu şehir için henüz onaylı konum yok.',{exact:true}).waitFor();
 await checkAuth(page.getByRole('button',{name:'Atık noktası ekle'}));
 for(const [section,action] of [['Temizlik','Temizlik kaydı oluştur'],['İncele','İncelemeye katıl'],['İşletmeler','İşletmeni kaydet']]){await navigate(section);await checkAuth(page.getByRole('button',{name:action,exact:true}));}
 await navigate('Ayarlar');
 const boxes=page.locator('.settings-card');
 await boxes.first().locator('select').first().selectOption('ru');
 await page.getByRole('heading',{name:'Настройки',level:1}).waitFor();
 await boxes.nth(1).locator('input[type=checkbox]').first().uncheck();
 await page.reload({waitUntil:'domcontentloaded'});
 assert.equal(await page.locator('.onboarding-overlay').count(),0,'completed onboarding must not show again');
 await page.evaluate(()=>localStorage.removeItem('temiz-onboarding-complete'));
 await page.reload({waitUntil:'domcontentloaded'});
 assert.equal(await page.locator('.onboarding-overlay').count(),0,'returning visitors with existing preferences must not see onboarding');
 await page.locator('.demo-banner').waitFor();
 await navigate('Настройки');
 assert.equal(await boxes.first().locator('select').first().inputValue(),'ru');
 assert.equal(await boxes.nth(1).locator('input[type=checkbox]').first().isChecked(),false);
 assert.equal(privateRequests,0,'guest browsing and actions must not call private endpoints');
 assert.equal(publicRequests,2,'guests should load only the real public offer catalogue and approved map locations');
 assert.equal(announcementRequests,3,'the public announcement feed should load once per page visit');
 assert.equal(writeRequests,0,'guest actions must not write data');
 await context.close();console.log('Guest demo journeys passed',viewport.width);
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined,args:['--no-sandbox']});for(const viewport of [{width:1280,height:800},{width:390,height:780}])await run(browser,viewport);await browser.close()})().catch(e=>{console.error(e);process.exit(1);});
