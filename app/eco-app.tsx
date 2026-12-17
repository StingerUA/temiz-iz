'use client';

import { useMemo, useReducer, useState } from 'react';
import {
  ArrowDownLeft, ArrowRight, BadgeCheck, Camera, Check, CheckCircle2, ChevronRight,
  CircleAlert, ClipboardCheck, Gift, HandHeart, Home, Leaf, MapPin, Plus,
  Recycle, ScanLine, ShieldCheck, Sparkles, Store, Upload, Users, Wallet, X
} from 'lucide-react';
import { demoReducer, initialDemoState, examplePhotos, SELF, type City, type Decision, type Report } from '@/lib/demo-domain';

type Lang = 'tr' | 'ru' | 'en';
type View = 'home' | 'cleanup' | 'review' | 'rewards' | 'partner' | 'admin';
const copy = {
 tr: {
  navHome:'Ana sayfa',navCleanup:'Temizlik',navReview:'İncele',navRewards:'Ödüller',navPartner:'İşletmeler',navAdmin:'Yönetim',
  demo:'DEMO',demoText:'Bu bir tanıtım sürümüdür. Bilgiler yalnızca bu sayfada tutulur; gerçek puan, kayıt veya kupon oluşturulmaz.',
  city:'Şehir',welcome:'Merhaba,',welcomeName:'değişimin parçası ol.',heroEyebrow:'DAHA YULA BİR GELECEK İÇİN',heroTitle:'Küçük bir hareket.\nBüyük bir etki.',heroText:'Yaşadığın yeri birlikte güzelleştirelim. Bir temizlik başlat, topluluğa katıl.',heroButton:'Temizlik ekle',
  points:'Puan bakiyen',pointsHint:'Onaylanan katkılardan',impact:'Birlikte daha temiz',impactText:'Adana, Aydın ve İzmir’de küçük adımlar birikir.',step:'NASIL ÇALIŞIR?',step1:'Fotoğrafla',step1d:'Önce, sonra ve atık kutusunda.',step2:'Birlikte inceleyelim',step2d:'Yapay zekâ destekler, insanlar kontrol eder.',step3:'Puan biriktir',step3d:'Onaylanan katkıların değer kazanır.',
  ctaReview:'Topluluğa yardım et',ctaReviewText:'Fotoğrafları inceleyerek projeye destek ol.',ctaRewards:'Ödülleri keşfet',ctaRewardsText:'İşletmelerin sunduğu kuponları görüntüle.',
  cleanupTitle:'Bir temizlik ekle',cleanupIntro:'Aynı alanın önce ve sonra fotoğraflarını çek; son fotoğrafta atığın kutuya bırakıldığını göster.',before:'1. Temizlikten önce',after:'2. Temizlikten sonra',disposal:'3. Atığı bırakırken',photoHint:'Fotoğraf çek veya seç',pieces:'Tahmini parça sayısı',piecesHint:'Yalnızca fotoğraflarda ayırt edilebilen parçaları belirt. Son sayıyı inceleyen kişi belirler.',consent:'Fotoğraflarımın inceleyen kişiler tarafından görüntüleneceğini anlıyorum. Kişilerin yüzlerini ve araç plakalarını kadraja almamaya dikkat ettim.',safety:'Şırınga, kimyasal madde veya keskin cam gibi tehlikeli atıklara dokunma.',send:'Yapay zekâ ile analiz et ve gönder',analysing:'Bu cihazda analiz ediliyor…',required:'Üç fotoğrafı ve onay kutusunu tamamla.',
  localAi:'Yapay zekâ bu cihazda genel nesneleri arar. Sonucu insanlar inceler; atığın toplandığını tek başına kanıtlamaz.',uploadDemo:'Bu demoda fotoğraflar sunucuya veya Google Drive’a yüklenmez.',useExample:'Örnek görsellerle dene',
  reviewTitle:'İncelemeye yardım et',reviewIntro:'Fotoğraflara bak ve temizlik kanıtının anlaşılır olup olmadığını değerlendir.',pending:'İnceleme bekliyor',approved:'Onaylandı',rejected:'Reddedildi',example:'ÖRNEK KAYIT',aiResult:'Yapay zekâ önerisi',aiUnavailable:'Yapay zekâ kullanılamadı; insan kontrolü gerekli.',aiNone:'Belirgin bir nesne bulunamadı.',humanQuestion:'Bu görüntüler temizliği açıkça destekliyor mu?',yes:'Evet',no:'Hayır',unsure:'Emin değilim',alreadyVoted:'Değerlendirmen alındı.',reviewBonus:'Yönetici sonucu ile örtüşen inceleme için demo ayarı: 1 puan. Puan karar sonrasında eklenir.',noReview:'Şu anda incelenecek başka kayıt yok.',
  rewardsTitle:'Ödüller',rewardsIntro:'İşletmelerin sunduğu ödülleri keşfet. Bu ekrandaki örnek gerçek bir teklif değildir.',exampleOffer:'ÖRNEK TEKLİF',voucher:'alışveriş kuponu',usePoints:'Puanla al',notEnough:'Yeterli puan yok',remaining:'adet kaldı',
  partnerTitle:'İşletmeler için',partnerIntro:'İşletmeni kaydet, onaydan sonra kendi ödülünü oluştur.',businessName:'İşletme adı',registerBusiness:'Kayıt isteği gönder',waitingBusiness:'İşletme kaydın yönetici onayını bekliyor.',partnerActive:'İşletmen onaylandı.',offerTitle:'Ödül oluştur',offerName:'Kupon adı',value:'Kupon değeri (₺)',cost:'Gerekli puan',quantity:'Adet',addOffer:'Ödülü ekle',myOffers:'İşletmenin ödülleri',
  adminTitle:'Yönetim alanı',adminIntro:'Bu bölüm yalnızca demo akışını göstermek içindir.',reports:'Temizlik kayıtları',businesses:'İşletme başvuruları',votes:'topluluk değerlendirmesi',verifiedCount:'Onaylanacak parça sayısı',approve:'Onayla',reject:'Reddet',noPartners:'Bekleyen işletme başvurusu yok.',
  yourReports:'Kayıtların',noReports:'Henüz bir temizlik eklemedin.',items:'parça',allCities:'İlk üç şehir',yourImpact:'Katkı geçmişin',viewAll:'Tümünü gör',
  submitted:'Kayıt demoya eklendi ve incelemeye gönderildi.',voted:'Değerlendirmen kaydedildi; karar bekleniyor.',moderated:'Demo kararı kaydedildi.',partnerRegistered:'İşletme başvurusu demo için eklendi.',partnerApproved:'Demo işletmesi onaylandı.',offerAdded:'Demo ödülü eklendi.',redeemed:'Örnek kupon oluşturuldu; gerçek bir kupon değildir.',
  footer:'Daha temiz sokaklar, birlikte.',changeLanguage:'Dil',close:'Kapat',sampleExplainer:'Örnek çizimler; gerçek kullanıcı fotoğrafı değildir.',amount:'puan',recognized:'nesne',reporter:'Demo katılımcı',signed:'DEMO HESABI',back:'Geri'
 },
 ru: {
  navHome:'Главная',navCleanup:'Уборка',navReview:'Проверка',navRewards:'Награды',navPartner:'Партнёрам',navAdmin:'Управление',
  demo:'ДЕМО',demoText:'Это демонстрационная версия. Данные хранятся только на этой странице; реальные баллы, аккаунты и купоны не создаются.',
  city:'Город',welcome:'Привет,',welcomeName:'давай менять мир вместе.',heroEyebrow:'РАДИ БОЛЕЕ ЧИСТОГО БУДУЩЕГО',heroTitle:'Маленький шаг.\nБольшие перемены.',heroText:'Сделаем наши города чище вместе. Начни уборку и присоединяйся к сообществу.',heroButton:'Добавить уборку',
  points:'Твой баланс',pointsHint:'За подтверждённый вклад',impact:'Вместе чище',impactText:'Маленькие шаги в Адане, Айдыне и Измире складываются в большое дело.',step:'КАК ЭТО РАБОТАЕТ',step1:'Сфотографируй',step1d:'До, после и при выбрасывании.',step2:'Проверим вместе',step2d:'ИИ помогает, люди проверяют.',step3:'Получи баллы',step3d:'Баллы начисляются после подтверждения.',
  ctaReview:'Помочь сообществу',ctaReviewText:'Проверяй фотографии и помогай проекту.',ctaRewards:'Посмотреть награды',ctaRewardsText:'Ваучеры от компаний-партнёров.',
  cleanupTitle:'Добавить уборку',cleanupIntro:'Сфотографируй один участок до и после уборки, а затем — как выбрасываешь мусор.',before:'1. До уборки',after:'2. После уборки',disposal:'3. При выбрасывании',photoHint:'Снять или выбрать фото',pieces:'Примерное количество предметов',piecesHint:'Укажи только предметы, которые можно различить на фото. Окончательное количество проверит человек.',consent:'Я понимаю, что проверяющие увидят фотографии. Я постарался не снимать лица людей и автомобильные номера.',safety:'Не трогай опасные отходы: шприцы, химикаты или острое стекло.',send:'Распознать с помощью ИИ и отправить',analysing:'Анализ на этом устройстве…',required:'Добавь три фотографии и поставь галочку.',
  localAi:'ИИ ищет обычные объекты на этом устройстве. Результат проверяют люди; сам по себе он не доказывает уборку.',uploadDemo:'В демо фотографии не загружаются на сервер или Google Диск.',useExample:'Попробовать на примерах',
  reviewTitle:'Помоги с проверкой',reviewIntro:'Посмотри фотографии и оцени, достаточно ли понятно показана уборка.',pending:'Ожидает проверки',approved:'Одобрено',rejected:'Отклонено',example:'ПРИМЕР ЗАЯВКИ',aiResult:'Подсказка ИИ',aiUnavailable:'ИИ недоступен; нужна проверка человеком.',aiNone:'Объекты не обнаружены.',humanQuestion:'Эти изображения достаточно понятно показывают уборку?',yes:'Да',no:'Нет',unsure:'Не уверен',alreadyVoted:'Твой ответ записан.',reviewBonus:'Демо-настройка: 1 балл за оценку, совпавшую с решением модератора. Балл начисляется после решения.',noReview:'Сейчас других заявок для проверки нет.',
  rewardsTitle:'Награды',rewardsIntro:'Посмотри предложения партнёров. Этот пример не является действительным предложением.',exampleOffer:'ПРИМЕР ПРЕДЛОЖЕНИЯ',voucher:'ваучер на покупку',usePoints:'Обменять баллы',notEnough:'Недостаточно баллов',remaining:'осталось',
  partnerTitle:'Для компаний',partnerIntro:'Зарегистрируй компанию и после проверки добавляй свои награды.',businessName:'Название компании',registerBusiness:'Отправить заявку',waitingBusiness:'Заявка компании ожидает проверки.',partnerActive:'Компания одобрена.',offerTitle:'Создать награду',offerName:'Название ваучера',value:'Стоимость ваучера (₺)',cost:'Необходимые баллы',quantity:'Количество',addOffer:'Добавить награду',myOffers:'Награды компании',
  adminTitle:'Панель управления',adminIntro:'Этот раздел показывает работу системы в демо-режиме.',reports:'Заявки на уборку',businesses:'Заявки компаний',votes:'оценок сообщества',verifiedCount:'Подтверждаемое количество',approve:'Одобрить',reject:'Отклонить',noPartners:'Нет заявок компаний на проверку.',
  yourReports:'Твои заявки',noReports:'Ты пока не добавил уборку.',items:'шт.',allCities:'Первые три города',yourImpact:'Твоя история',viewAll:'Смотреть все',
  submitted:'Заявка добавлена в демо и отправлена на проверку.',voted:'Ответ записан; ожидаем решения модератора.',moderated:'Демо-решение сохранено.',partnerRegistered:'Демо-заявка компании добавлена.',partnerApproved:'Демо-компания одобрена.',offerAdded:'Демо-награда добавлена.',redeemed:'Создан пример купона; он не является настоящим.',
  footer:'Более чистые улицы — вместе.',changeLanguage:'Язык',close:'Закрыть',sampleExplainer:'Примерные иллюстрации, не фотографии пользователей.',amount:'баллов',recognized:'объект',reporter:'Демо-участник',signed:'ДЕМО-АККАУНТ',back:'Назад'
 },
 en: {
  navHome:'Home',navCleanup:'Clean up',navReview:'Review',navRewards:'Rewards',navPartner:'Partners',navAdmin:'Admin',
  demo:'DEMO',demoText:'This is a demonstration. Data stays on this page; no real accounts, points or vouchers are created.',
  city:'City',welcome:'Hello,',welcomeName:'let’s make a difference.',heroEyebrow:'FOR A CLEANER TOMORROW',heroTitle:'Small action.\nBig impact.',heroText:'Let’s make our cities cleaner together. Start a cleanup and join the community.',heroButton:'Add a cleanup',
  points:'Your points',pointsHint:'From approved contributions',impact:'Cleaner together',impactText:'Small steps add up across Adana, Aydın and İzmir.',step:'HOW IT WORKS',step1:'Take photos',step1d:'Before, after, and at the bin.',step2:'Review together',step2d:'AI assists and people check.',step3:'Earn points',step3d:'Points are added after approval.',
  ctaReview:'Help the community',ctaReviewText:'Review photos and support the project.',ctaRewards:'Explore rewards',ctaRewardsText:'See vouchers from partner businesses.',
  cleanupTitle:'Add a cleanup',cleanupIntro:'Photograph the same area before and after; then show the litter being placed in a bin.',before:'1. Before cleanup',after:'2. After cleanup',disposal:'3. Disposing of litter',photoHint:'Take or choose a photo',pieces:'Estimated item count',piecesHint:'Only include items that can be distinguished in the photos. A reviewer decides the final number.',consent:'I understand that reviewers will see my photos. I have tried to keep faces and licence plates out of frame.',safety:'Do not touch hazardous waste such as needles, chemicals or sharp glass.',send:'Analyse with AI and submit',analysing:'Analysing on this device…',required:'Add three photos and tick the checkbox.',
  localAi:'AI looks for common objects on this device. People review the result; it cannot prove cleanup by itself.',uploadDemo:'In this demo photos are not uploaded to a server or Google Drive.',useExample:'Try example images',
  reviewTitle:'Help review',reviewIntro:'Look at the photos and decide whether they clearly support the cleanup report.',pending:'Awaiting review',approved:'Approved',rejected:'Rejected',example:'EXAMPLE REPORT',aiResult:'AI suggestion',aiUnavailable:'AI unavailable; human review needed.',aiNone:'No clear objects detected.',humanQuestion:'Do these images clearly support the cleanup?',yes:'Yes',no:'No',unsure:'Not sure',alreadyVoted:'Your review was recorded.',reviewBonus:'Demo setting: 1 point for a review matching the moderator’s decision. Points are added after the decision.',noReview:'There are no more reports to review.',
  rewardsTitle:'Rewards',rewardsIntro:'Explore partner offers. This example is not an actual offer.',exampleOffer:'EXAMPLE OFFER',voucher:'shopping voucher',usePoints:'Redeem points',notEnough:'Not enough points',remaining:'remaining',
  partnerTitle:'For businesses',partnerIntro:'Register your business and create rewards after approval.',businessName:'Business name',registerBusiness:'Submit application',waitingBusiness:'Your business application is awaiting approval.',partnerActive:'Your business is approved.',offerTitle:'Create a reward',offerName:'Voucher name',value:'Voucher value (₺)',cost:'Points required',quantity:'Quantity',addOffer:'Add reward',myOffers:'Business rewards',
  adminTitle:'Administration',adminIntro:'This area demonstrates the workflow only.',reports:'Cleanup reports',businesses:'Business applications',votes:'community reviews',verifiedCount:'Items to approve',approve:'Approve',reject:'Reject',noPartners:'No pending business applications.',
  yourReports:'Your reports',noReports:'You have not added a cleanup yet.',items:'items',allCities:'The first three cities',yourImpact:'Your activity',viewAll:'View all',
  submitted:'The report was added to the demo review queue.',voted:'Your review was recorded; awaiting moderator decision.',moderated:'The demo decision was recorded.',partnerRegistered:'The demo business application was added.',partnerApproved:'The demo business was approved.',offerAdded:'The demo reward was added.',redeemed:'An example voucher was created; it is not real.',
  footer:'Cleaner streets, together.',changeLanguage:'Language',close:'Close',sampleExplainer:'Illustrations are examples, not user photos.',amount:'points',recognized:'object',reporter:'Demo participant',signed:'DEMO ACCOUNT',back:'Back'
 }
} as const;

const cities: City[] = ['Adana', 'Aydın', 'İzmir'];
const sections: { id: View; icon: typeof Home; label: 'navHome' | 'navCleanup' | 'navReview' | 'navRewards' | 'navPartner' | 'navAdmin' }[] = [
 {id:'home',icon:Home,label:'navHome'}, {id:'cleanup',icon:Camera,label:'navCleanup'},
 {id:'review',icon:ScanLine,label:'navReview'}, {id:'rewards',icon:Gift,label:'navRewards'},
 {id:'partner',icon:Store,label:'navPartner'}, {id:'admin',icon:ShieldCheck,label:'navAdmin'},
];
const iconSize = 19;
// Demo identifiers have no security role; real identifiers are generated on the server.
const demoId = () => `demo-${Date.now()}-${Math.random().toString(36).slice(2)}`;

async function analysePhoto(url: string) {
  try {
    await import('@tensorflow/tfjs');
    const coco = await import('@tensorflow-models/coco-ssd');
    const model = await coco.load({base:'lite_mobilenet_v2'});
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const items = await model.detect(img, 12, 0.35);
      return {status:'complete' as const,predictions:items.map(x=>({name:x.class,score:x.score}))};
    } finally { model.dispose(); }
  } catch { return {status:'unavailable' as const,predictions:[]}; }
}

export default function EcoApp({ initialView = 'home' }: { initialView?: View }) {
 const [language,setLanguage]=useState<Lang>('tr');
 const [view,setView]=useState<View>(initialView);
 const [city,setCity]=useState<City>('Adana');
 const [state,dispatch]=useReducer(demoReducer,undefined,initialDemoState);
 const [photos,setPhotos]=useState<(string|null)[]>([null,null,null]);
 const [count,setCount]=useState(1);
 const [consent,setConsent]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 const [businessName,setBusinessName]=useState('');
 const [offerName,setOfferName]=useState('100 TL alışveriş kuponu');
 const [offerValue,setOfferValue]=useState(100);
 const [offerCost,setOfferCost]=useState(1000);
 const [offerQty,setOfferQty]=useState(10);
 const [counts,setCounts]=useState<Record<string,number>>({});
 const t=copy[language];
 const balance=state.pointsHalf/2;
 const myReports=state.reports.filter(r=>r.reporterId===SELF);
 const mine=state.partners.find(p=>p.ownerId===SELF);
 const pendingReviews=state.reports.filter(r=>r.status==='pending' && r.reporterId!==SELF && !r.votes.some(v=>v.userId===SELF));
 const reviewCount=pendingReviews.length;
 const labelStatus=(status:Report['status'])=>status==='approved'?t.approved:status==='rejected'?t.rejected:t.pending;
 const currentTitle=useMemo(()=>sections.find(s=>s.id===view)?.label||'navHome',[view]);
 function pickPhoto(index:number,file?:File){
  if(!file||!file.type.startsWith('image/'))return;
  const next=[...photos];next[index]=URL.createObjectURL(file);setPhotos(next);setError(false);
 }
 async function submit(){
  if(photos.some(p=>!p)||!consent){setError(true);return;}
  setBusy(true);
  const ai=await analysePhoto(photos[0]!);
  const report:Report={id:demoId(),reporterId:SELF,city,count:Math.max(1,Math.min(100,Math.floor(count)||1)),photos:photos as [string,string,string],ai,status:'pending',votes:[]};
  dispatch({type:'submit',report});setPhotos([null,null,null]);setCount(1);setConsent(false);setBusy(false);setView('home');
 }
 function registerPartner(e:React.FormEvent){e.preventDefault();if(!businessName.trim())return;dispatch({type:'register-partner',partner:{id:demoId(),ownerId:SELF,name:businessName.trim().slice(0,80),city,status:'pending'}});}
 function createOffer(e:React.FormEvent){e.preventDefault();if(!mine||!offerName.trim())return;dispatch({type:'add-offer',offer:{id:demoId(),partnerId:mine.id,name:offerName.trim().slice(0,100),lira:Math.floor(offerValue),points:Math.floor(offerCost),available:Math.floor(offerQty)}});}
 function photoRow(report:Report){return <div className="photo-row">{report.photos.map((src,i)=><div key={i} className="evidence"><img src={src} alt={[t.before,t.after,t.disposal][i]}/><span>{[t.before,t.after,t.disposal][i]}</span></div>)}</div>}
 function aiLine(report:Report){return <div className="ai-result"><Sparkles size={15}/><span><b>{t.aiResult}:</b> {report.ai.status==='unavailable'?t.aiUnavailable:report.ai.predictions.length?report.ai.predictions.map(p=>`${p.name} ${Math.round(p.score*100)}%`).join(', '):t.aiNone}</span></div>}
 return <div className="app-shell">
  <aside className="sidebar">
   <button className="brand" onClick={()=>setView('home')} aria-label="YULA"><span className="brand-mark"><img src="/yula-symbol.webp" alt=""/></span><span className="brand-name"><img src="/yula-wordmark.webp" alt="YULA"/><small>birlikte daha temiz</small></span></button>
   <div className="sidebar-label">KEŞFET</div>
   <nav className="side-nav" aria-label="Main">{sections.map(({id,icon:Icon,label})=><button key={id} className={view===id?'nav-item active':'nav-item'} onClick={()=>setView(id)}><Icon size={iconSize}/><span>{t[label]}</span>{id==='review'&&reviewCount>0&&<em>{reviewCount}</em>}</button>)}</nav>
   <div className="side-bottom"><div className="side-mini-icon"><HandHeart size={19}/></div><p><strong>{t.impact}</strong><span>{t.footer}</span></p></div>
  </aside>
  <div className="page-area">
   <header className="topbar"><div className="top-title"><span className="top-logo"><Leaf size={18}/></span><span>{t[currentTitle]}</span></div><div className="top-actions"><label className="select-wrap"><MapPin size={16}/><span className="sr-only">{t.city}</span><select aria-label={t.city} value={city} onChange={e=>setCity(e.target.value as City)}>{cities.map(c=><option key={c}>{c}</option>)}</select></label><label className="language"><span className="sr-only">{t.changeLanguage}</span><select aria-label={t.changeLanguage} value={language} onChange={e=>setLanguage(e.target.value as Lang)}><option value="tr">TR</option><option value="ru">RU</option><option value="en">EN</option></select></label><div className="avatar" title={t.signed}>N</div></div></header>
   <main className="page-content">
    <div className="demo-bar"><span><CircleAlert size={16}/> {t.demo}</span><p>{t.demoText}</p></div>
    {state.notice&&<div className="toast" role="status"><CheckCircle2 size={18}/><span>{t[state.notice as keyof typeof t] || state.notice}</span><button onClick={()=>dispatch({type:'clear-notice'})} aria-label={t.close}><X size={16}/></button></div>}
    {view==='home'&&<>
      <div className="greeting"><div><p>{t.welcome}</p><h1>{t.welcomeName}</h1></div><div className="city-chip"><MapPin size={15}/>{city}</div></div>
      <div className="dashboard-grid"><div className="main-column">
       <section className="hero"><div className="hero-copy"><span className="eyebrow"><span/> {t.heroEyebrow}</span><h2>{t.heroTitle}</h2><p>{t.heroText}</p><button className="hero-button" onClick={()=>setView('cleanup')}><Plus size={18}/>{t.heroButton}<ArrowRight size={16}/></button></div><div className="hero-art" aria-hidden="true"><div className="art-sun"/><div className="art-leaf leaf-one"/><div className="art-leaf leaf-two"/><div className="art-leaf leaf-three"/><div className="art-stem"/><div className="art-earth"><span>✦</span></div></div></section>
       <div className="section-heading"><div><span className="overline">{t.step}</span><h2>{t.impact}</h2></div><Recycle size={21}/></div>
       <div className="steps"><div className="step-card"><span className="step-icon step-lime"><Camera/></span><b>01</b><h3>{t.step1}</h3><p>{t.step1d}</p></div><div className="step-card"><span className="step-icon step-sand"><Users/></span><b>02</b><h3>{t.step2}</h3><p>{t.step2d}</p></div><div className="step-card"><span className="step-icon step-mint"><Gift/></span><b>03</b><h3>{t.step3}</h3><p>{t.step3d}</p></div></div>
       <div className="section-heading report-heading"><div><span className="overline">{t.yourImpact}</span><h2>{t.yourReports}</h2></div><button className="text-button" onClick={()=>setView('cleanup')}>{t.heroButton} <ArrowRight size={15}/></button></div>
       {myReports.length?myReports.map(r=><div key={r.id} className="history-row"><span className="history-icon"><Recycle size={18}/></span><div><strong>{r.city} · {r.count} {t.items}</strong><small>{r.ai.status==='complete'?t.aiResult:t.aiUnavailable}</small></div><span className={`status ${r.status}`}>{labelStatus(r.status)}</span></div>):<div className="empty-history"><Leaf size={19}/><span>{t.noReports}</span></div>}
      </div><aside className="right-column"><div className="balance-card"><div className="balance-head"><span><Wallet size={17}/> {t.points}</span><span className="mini-tag">DEMO</span></div><strong>{balance.toLocaleString(language==='tr'?'tr-TR':language==='ru'?'ru-RU':'en-US')}</strong><p>{t.pointsHint}</p><div className="balance-rule"/><button onClick={()=>setView('rewards')}>{t.ctaRewards} <ArrowRight size={16}/></button></div>
      <button className="action-card" onClick={()=>setView('review')}><span className="action-icon peach"><ScanLine/></span><span><strong>{t.ctaReview}</strong><small>{t.ctaReviewText}</small></span><ChevronRight size={18}/></button><button className="action-card" onClick={()=>setView('rewards')}><span className="action-icon mint"><Gift/></span><span><strong>{t.ctaRewards}</strong><small>{t.ctaRewardsText}</small></span><ChevronRight size={18}/></button>
      <div className="city-card"><div className="city-art"><MapPin size={23}/><span>01</span><span>02</span><span>03</span></div><span className="overline">{t.allCities}</span><h3>Adana · Aydın · İzmir</h3><p>{t.impactText}</p></div></aside></div>
    </>}
    {view==='cleanup'&&<div className="content-narrow"><div className="page-heading"><span className="overline">YULA İZ / {t.navCleanup.toUpperCase()}</span><h1>{t.cleanupTitle}</h1><p>{t.cleanupIntro}</p></div><div className="form-panel"><div className="upload-grid">{[t.before,t.after,t.disposal].map((label,i)=><label className={'upload-card '+(photos[i]?'has-photo':'')} key={i}><input type="file" accept="image/*" capture="environment" onChange={e=>pickPhoto(i,e.target.files?.[0])}/>{photos[i]?<img src={photos[i]!} alt={label}/>:<span className="upload-icon"><Upload size={21}/></span>}<strong>{label}</strong><small>{t.photoHint}</small></label>)}</div><button type="button" className="example-button" onClick={()=>setPhotos(examplePhotos())}>{t.useExample}</button><div className="two-fields"><label className="field"><span>{t.city}</span><select value={city} onChange={e=>setCity(e.target.value as City)}>{cities.map(c=><option key={c}>{c}</option>)}</select></label><label className="field"><span>{t.pieces}</span><input type="number" min={1} max={100} value={count} onChange={e=>setCount(Number(e.target.value))}/></label></div><p className="field-hint">{t.piecesHint}</p><div className="info-note"><Sparkles size={18}/><p>{t.localAi}</p></div><div className="safety-note"><CircleAlert size={18}/><p>{t.safety}</p></div><label className="check-line"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>{t.consent}</span></label><p className="field-hint">{t.uploadDemo}</p>{error&&<p className="form-error" role="alert">{t.required}</p>}<button className="primary-button" disabled={busy} onClick={submit}>{busy?t.analysing:t.send}<ArrowRight size={17}/></button></div></div>}
    {view==='review'&&<div className="content-narrow"><div className="page-heading"><span className="overline">YULA İZ / {t.navReview.toUpperCase()}</span><h1>{t.reviewTitle}</h1><p>{t.reviewIntro}</p></div><div className="info-note margin-bottom"><HandHeart size={18}/><p>{t.reviewBonus}</p></div>{pendingReviews.length===0?<div className="empty-large"><CheckCircle2/><p>{t.noReview}</p></div>:pendingReviews.map(r=><article className="review-card" key={r.id}><div className="card-header"><div><span className="overline">{r.illustrative?t.example:t.reporter}</span><h3><MapPin size={16}/> {r.city} · {r.count} {t.items}</h3></div><span className="status pending">{t.pending}</span></div>{r.illustrative&&<p className="sample-note">{t.sampleExplainer}</p>}{photoRow(r)}{aiLine(r)}<div className="question">{t.humanQuestion}</div><div className="vote-actions">{(['yes','no','unsure'] as Decision[]).map(v=><button key={v} onClick={()=>dispatch({type:'vote',reportId:r.id,decision:v})}>{t[v]}</button>)}</div></article>)}</div>}
    {view==='rewards'&&<div className="content-narrow"><div className="page-heading"><span className="overline">YULA İZ / {t.navRewards.toUpperCase()}</span><h1>{t.rewardsTitle}</h1><p>{t.rewardsIntro}</p></div><div className="wallet-strip"><Wallet size={21}/><span>{t.points}</span><strong>{balance}</strong><small>{t.amount}</small></div><div className="offer-grid">{state.offers.map(o=>{const partner=state.partners.find(p=>p.id===o.partnerId);if(!partner||partner.status!=='approved')return null;return <article className="offer-card" key={o.id}><div className="offer-visual"><Gift size={35}/><span>{o.lira} ₺</span><small>{t.voucher}</small></div><div className="offer-body"><span className="overline">{o.id==='sample-offer'?t.exampleOffer:partner.name}</span><h3>{o.name}</h3><p><MapPin size={14}/>{partner.city} · {o.available} {t.remaining}</p><div className="offer-bottom"><strong>{o.points} <small>{t.amount}</small></strong><button disabled={balance<o.points||o.available<1} onClick={()=>dispatch({type:'redeem',offerId:o.id})}>{balance<o.points?t.notEnough:t.usePoints}</button></div></div></article>})}</div></div>}
    {view==='partner'&&<div className="content-narrow"><div className="page-heading"><span className="overline">YULA İZ / {t.navPartner.toUpperCase()}</span><h1>{t.partnerTitle}</h1><p>{t.partnerIntro}</p></div>{!mine?<form className="form-panel" onSubmit={registerPartner}><div className="form-icon"><Store/></div><label className="field"><span>{t.businessName}</span><input required maxLength={80} value={businessName} onChange={e=>setBusinessName(e.target.value)} placeholder="Örn. Yeşil Market"/></label><label className="field"><span>{t.city}</span><select value={city} onChange={e=>setCity(e.target.value as City)}>{cities.map(c=><option key={c}>{c}</option>)}</select></label><button className="primary-button">{t.registerBusiness} <ArrowRight size={17}/></button></form>:mine.status==='pending'?<div className="info-note"><CircleAlert size={18}/><p>{t.waitingBusiness} <strong>{mine.name}</strong></p></div>:<><div className="success-note"><BadgeCheck size={18}/>{t.partnerActive} <strong>{mine.name}</strong></div><form className="form-panel" onSubmit={createOffer}><h2>{t.offerTitle}</h2><label className="field"><span>{t.offerName}</span><input required maxLength={100} value={offerName} onChange={e=>setOfferName(e.target.value)}/></label><div className="three-fields"><label className="field"><span>{t.value}</span><input type="number" min={1} required value={offerValue} onChange={e=>setOfferValue(Number(e.target.value))}/></label><label className="field"><span>{t.cost}</span><input type="number" min={1} required value={offerCost} onChange={e=>setOfferCost(Number(e.target.value))}/></label><label className="field"><span>{t.quantity}</span><input type="number" min={1} required value={offerQty} onChange={e=>setOfferQty(Number(e.target.value))}/></label></div><button className="primary-button">{t.addOffer} <Plus size={17}/></button></form><h2 className="subheading">{t.myOffers}</h2>{state.offers.filter(o=>o.partnerId===mine.id).map(o=><div className="history-row" key={o.id}><span className="history-icon"><Gift size={18}/></span><div><strong>{o.name}</strong><small>{o.lira} ₺ · {o.points} {t.amount}</small></div></div>)}</>}</div>}
    {view==='admin'&&<div className="content-narrow"><div className="page-heading"><span className="overline">YULA İZ / DEMO</span><h1>{t.adminTitle}</h1><p>{t.adminIntro}</p></div><div className="section-heading"><h2>{t.businesses}</h2><Store size={19}/></div>{state.partners.filter(p=>p.status==='pending').length?state.partners.filter(p=>p.status==='pending').map(p=><div className="history-row" key={p.id}><span className="history-icon"><Store size={18}/></span><div><strong>{p.name}</strong><small>{p.city}</small></div><button className="small-primary" onClick={()=>dispatch({type:'approve-partner',id:p.id})}>{t.approve}</button></div>):<div className="empty-history"><Check size={18}/>{t.noPartners}</div>}<div className="section-heading"><h2>{t.reports}</h2><ClipboardCheck size={19}/></div>{state.reports.map(r=><article className="review-card" key={r.id}><div className="card-header"><div><span className="overline">{r.illustrative?t.example:t.reporter}</span><h3><MapPin size={16}/> {r.city} · {r.count} {t.items}</h3></div><span className={`status ${r.status}`}>{labelStatus(r.status)}</span></div>{photoRow(r)}{aiLine(r)}<p className="field-hint">{r.votes.length} {t.votes}{r.votes.length>0?' · '+r.votes.map(v=>t[v.decision]).join(', '):''}</p>{r.status==='pending'&&<div className="moderation"><label className="field"><span>{t.verifiedCount}</span><input type="number" min={0} max={r.count} value={counts[r.id]??r.count} onChange={e=>setCounts({...counts,[r.id]:Number(e.target.value)})}/></label><button className="small-primary" onClick={()=>dispatch({type:'moderate',reportId:r.id,verdict:'approved',count:counts[r.id]??r.count})}>{t.approve}</button><button className="small-secondary" onClick={()=>dispatch({type:'moderate',reportId:r.id,verdict:'rejected',count:0})}>{t.reject}</button></div>}</article>)}</div>}
    <footer className="footer"><Leaf size={15}/> {t.footer} <span>Adana · Aydın · İzmir</span></footer>
   </main>
  </div>
  <nav className="mobile-nav" aria-label="Mobile">{sections.slice(0,5).map(({id,icon:Icon,label})=><button key={id} className={view===id?'selected':''} onClick={()=>setView(id)}><Icon size={20}/><span>{t[label]}</span></button>)}<button className={view==='admin'?'selected':''} onClick={()=>setView('admin')}><ShieldCheck size={20}/><span>{t.navAdmin}</span></button></nav>
 </div>;
}
