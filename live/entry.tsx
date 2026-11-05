import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {createRoot} from 'react-dom/client';
import {Leaf,Home,Camera,ScanLine,Gift,Store,ShieldCheck,LogOut,X,Maximize2,MapPin,UsersRound} from 'lucide-react';
import '../app/globals.css';
import './live.css';
import {type CameraText} from './camera';
import logo from './temiz-logo.webp';
import brandIcon from './favicon.png';
import {LitterMap,AdminSpots} from './LitterMap';
import {CleanupForm} from './CleanupForm';
import {Community,type GroupInfo} from './Community';
import {Marketplace,type MarketOffer,type MarketVoucher} from './Marketplace';
import {geoText,type WasteType} from './LocationPicker';

type Lang='tr'|'ru'|'en';
type View='home'|'cleanup'|'map'|'community'|'review'|'rewards'|'partner'|'admin';
type Profile={user_id:string;display_name:string;city:string;is_admin:boolean};
type Report={id:string;city:string;claimed_count:number;approved_count?:number;status:string;ai_status:string;ai_suggestions?:{name:string;score:number}[];votes?:{choice:string}[];waste_type?:WasteType|null;latitude?:number|null;longitude?:number|null};
type Offer=MarketOffer;
type Partner={id:string;name:string;city:string;status:string};
type Voucher=MarketVoucher;
const cities=['Adana','Aydın','İzmir'];
type AwardEvent={id:string;event_type:'cleanup'|'review'|'referral';halfpoints:number;group_id?:string|null;created_at:string};
const awardCopy={
 tr:{personal:'Tebrikler! Puan kazandın!',group:'Tebrikler! Grubun puan kazandı!',referral:'Davet ettiğin arkadaş sana puan kazandırdı!'},
 ru:{personal:'Поздравляем! Вы заработали баллы!',group:'Поздравляем! Ваша группа заработала баллы!',referral:'Поздравляем! Вы получили бонус за друга!'},
 en:{personal:'Congratulations! You earned points!',group:'Congratulations! Your group earned points!',referral:'Congratulations! You earned a referral bonus!'}
} as const;
const copy={
 tr:{login:'Giriş yap',signup:'Hesap oluştur',email:'E-posta',password:'Şifre',name:'Adın',city:'Şehir',save:'Kaydet',logout:'Çıkış',confirm:'Onay bağlantısı için e-postanı kontrol et.',authHelp:'Kayıt için en az 12 karakterli bir şifre kullan.',home:'Ana sayfa',cleanup:'Temizlik',review:'İncele',rewards:'Pazar Yeri',partner:'İşletmeler',admin:'Yönetim',welcome:'Birlikte daha temiz',balance:'Puan bakiyen',myReports:'Kayıtların',none:'Henüz kayıt yok.',before:'Önce',after:'Sonra',disposal:'Atığı bırakırken',count:'Parça sayısı',consent:'Fotoğrafların inceleyen kişilerce görüleceğini anlıyorum; yüzleri ve plakaları çekmemeye çalıştım.',submit:'İncelemeye gönder',aiNote:'Yapay zekâ cihazındaki nesneleri önerir. Bu öneriler değiştirilebilir; temizliği kanıtlamaz ve insanlar tarafından kontrol edilir.',aiUnavailable:'Yapay zekâ kullanılamadı; insan kontrolü gerekli.',aiResult:'Cihazdan gelen doğrulanmamış yapay zekâ önerisi',reviewTitle:'Topluluk incelemesi',yes:'Evet',no:'Hayır',unsure:'Emin değilim',pending:'Bekliyor',approved:'Onaylandı',rejected:'Reddedildi',offer:'Ödül',points:'puan',remaining:'adet kaldı',get:'Puanla al',myVouchers:'Kuponların',showCode:'Kodu göster',businessName:'İşletme adı',registerPartner:'İşletmeyi kaydet',partnerPending:'İşletme başvurun inceleniyor.',offerName:'Kupon adı',value:'Değer (₺)',cost:'Gerekli puan',quantity:'Adet',terms:'Koşullar',addOffer:'Ödül ekle',myOffers:'İşletmenin ödülleri',redeem:'Kuponu kullan',code:'Kupon kodu',approve:'Onayla',reject:'Reddet',reports:'Temizlik kayıtları',partners:'İşletme başvuruları',processing:'İşleniyor…',error:'İşlem tamamlanamadı. Lütfen tekrar dene.',done:'İşlem kaydedildi.',needProfile:'Profilini tamamla',pilot:'PİLOT HAZIRLIĞI',pilotText:'Hesap, fotoğraf ve ödül özellikleri kullanıma alınmadan önce son bağlantılar ve testler tamamlanmalıdır.'},
 ru:{login:'Войти',signup:'Создать аккаунт',email:'Электронная почта',password:'Пароль',name:'Ваше имя',city:'Город',save:'Сохранить',logout:'Выйти',confirm:'Проверьте почту и подтвердите регистрацию.',authHelp:'Для регистрации используйте пароль не короче 12 символов.',home:'Главная',cleanup:'Уборка',review:'Проверка',rewards:'Маркетплейс',partner:'Партнёрам',admin:'Управление',welcome:'Вместе чище',balance:'Ваш баланс',myReports:'Ваши заявки',none:'Пока нет записей.',before:'До уборки',after:'После уборки',disposal:'При выбрасывании',count:'Количество предметов',consent:'Я понимаю, что фотографии увидят проверяющие; я постарался не снимать лица и номера машин.',submit:'Отправить на проверку',aiNote:'ИИ на устройстве предлагает найденные объекты. Эти данные можно изменить; они не доказывают уборку и требуют проверки человеком.',aiUnavailable:'ИИ недоступен; нужна проверка человеком.',aiResult:'Непроверенные подсказки ИИ с устройства',reviewTitle:'Проверка сообществом',yes:'Да',no:'Нет',unsure:'Не уверен',pending:'Ожидает',approved:'Одобрено',rejected:'Отклонено',offer:'Награда',points:'баллов',remaining:'осталось',get:'Обменять',myVouchers:'Ваши ваучеры',showCode:'Показать код',businessName:'Название компании',registerPartner:'Зарегистрировать компанию',partnerPending:'Заявка компании рассматривается.',offerName:'Название ваучера',value:'Номинал (₺)',cost:'Необходимо баллов',quantity:'Количество',terms:'Условия',addOffer:'Добавить награду',myOffers:'Награды компании',redeem:'Погасить ваучер',code:'Код ваучера',approve:'Одобрить',reject:'Отклонить',reports:'Заявки на уборку',partners:'Заявки партнёров',processing:'Обработка…',error:'Не удалось выполнить действие. Попробуйте ещё раз.',done:'Действие сохранено.',needProfile:'Заполните профиль',pilot:'ПОДГОТОВКА ПИЛОТА',pilotText:'Перед использованием аккаунтов, фотографий и наград необходимо завершить подключение и проверку.'},
 en:{login:'Sign in',signup:'Create account',email:'Email',password:'Password',name:'Your name',city:'City',save:'Save',logout:'Sign out',confirm:'Check your email and confirm your account.',authHelp:'Use at least 12 characters for registration.',home:'Home',cleanup:'Cleanup',review:'Review',rewards:'Marketplace',partner:'Businesses',admin:'Admin',welcome:'Cleaner together',balance:'Your points',myReports:'Your reports',none:'No records yet.',before:'Before',after:'After',disposal:'Disposal',count:'Number of items',consent:'I understand reviewers will see these photos and have avoided faces and number plates.',submit:'Send for review',aiNote:'AI on your device suggests objects. These suggestions can be altered, do not prove cleanup and require human review.',aiUnavailable:'AI unavailable; human review required.',aiResult:'Unverified AI suggestions from the device',reviewTitle:'Community review',yes:'Yes',no:'No',unsure:'Unsure',pending:'Pending',approved:'Approved',rejected:'Rejected',offer:'Reward',points:'points',remaining:'remaining',get:'Redeem points',myVouchers:'Your vouchers',showCode:'Show code',businessName:'Business name',registerPartner:'Register business',partnerPending:'Your application is being reviewed.',offerName:'Voucher title',value:'Value (₺)',cost:'Points required',quantity:'Quantity',terms:'Terms',addOffer:'Add reward',myOffers:'Business rewards',redeem:'Redeem voucher',code:'Voucher code',approve:'Approve',reject:'Reject',reports:'Cleanup reports',partners:'Business applications',processing:'Working…',error:'Could not complete the action. Please try again.',done:'Saved.',needProfile:'Complete your profile',pilot:'PILOT PREPARATION',pilotText:'Account, photo and reward integrations require final setup and testing before use.'}
} as const;

const pilotCopy:Record<Lang,{title:string;text:string;emailUnavailable:string;rateLimited:string;duplicatePhoto:string}>={
 tr:{title:'PİLOT',text:'Temizlik kayıtları insanlar tarafından incelenir. Puanlar onaydan sonra hesabına eklenir.',emailUnavailable:'Kayıt e-postası şu anda gönderilemiyor. Lütfen daha sonra tekrar dene.',rateLimited:'Çok fazla kayıt denemesi yapıldı. Lütfen daha sonra tekrar dene.',duplicatePhoto:'Bu fotoğraf daha önce gönderilmiş veya birden fazla kez seçilmiş. Lütfen farklı fotoğraflar kullan.'},
 ru:{title:'ПИЛОТ',text:'Заявки на уборку проверяют люди. Баллы появятся на вашем счёте после одобрения.',emailUnavailable:'Сейчас не удаётся отправить письмо для регистрации. Попробуйте позже.',rateLimited:'Слишком много попыток регистрации. Попробуйте позже.',duplicatePhoto:'Эта фотография уже отправлялась или выбрана несколько раз. Пожалуйста, выберите другие снимки.'},
 en:{title:'PILOT',text:'Cleanup reports are reviewed by people. Points are added after approval.',emailUnavailable:'We cannot send a registration email right now. Please try again later.',rateLimited:'Too many registration attempts. Please try again later.',duplicatePhoto:'This photo was already submitted or selected more than once. Please choose different photos.'}
};
const googleCopy:Record<Lang,{signIn:string;unavailable:string;error:string}>={
 tr:{signIn:'Google ile devam et',unavailable:'Google ile giriş şu anda kullanılamıyor.',error:'Giriş tamamlanamadı. Lütfen tekrar dene.'},
 ru:{signIn:'Войти через Google',unavailable:'Вход через Google пока недоступен.',error:'Не удалось завершить вход. Попробуйте ещё раз.'},
 en:{signIn:'Continue with Google',unavailable:'Google sign-in is not available right now.',error:'Sign-in could not be completed. Please try again.'}
};

const photoCopy:Record<Lang,{take:string;change:string;view:string;close:string}>={
 tr:{take:'Fotoğraf çek',change:'Yeniden çek',view:'Fotoğrafı büyüt',close:'Kapat'},
 ru:{take:'Сделать фото',change:'Переснять',view:'Открыть фото полностью',close:'Закрыть'},
 en:{take:'Take photo',change:'Retake photo',view:'View full photo',close:'Close'}
};

const cameraCopy:Record<Lang,CameraText>={
 tr:{title:'Kamera',hint:'Atığı net göster; yüzleri ve plakaları kadraja alma.',capture:'Fotoğraf çek',close:'Kapat',starting:'Kamera açılıyor…',denied:'Kamera izni verilmedi. Tarayıcı ayarlarından kamera iznini aç ve tekrar dene.',unavailable:'Kamera bulunamadı veya bu tarayıcıda kullanılamıyor.',failed:'Kamera kullanılamadı. Kapatıp tekrar dene.'},
 ru:{title:'Камера',hint:'Снимите мусор крупно; не включайте в кадр лица и номера машин.',capture:'Сделать снимок',close:'Закрыть',starting:'Включаем камеру…',denied:'Доступ к камере запрещён. Разрешите его в настройках браузера и попробуйте снова.',unavailable:'Камера не найдена или недоступна в этом браузере.',failed:'Не удалось использовать камеру. Закройте окно и попробуйте снова.'},
 en:{title:'Camera',hint:'Show the litter clearly; keep faces and licence plates out of frame.',capture:'Take photo',close:'Close',starting:'Opening camera…',denied:'Camera access was denied. Allow it in your browser settings and try again.',unavailable:'No camera was found or it is unavailable in this browser.',failed:'The camera could not be used. Close this window and try again.'}
};

function Brand(){return <div className="live-brand"><img src={logo} alt="Temiz İz"/></div>;}

async function refreshSession(){return (await fetch('/api/auth/refresh',{method:'POST',credentials:'same-origin'})).ok;}
async function appRequest(path:string,options:RequestInit={}) {
 const method=(options.method||'GET').toUpperCase();
 if(method!=='GET') {
  const session=await fetch('/api/auth/session',{credentials:'same-origin',cache:'no-store'});
  if(session.status===401 && !await refreshSession())throw new Error('session_expired');
 }
 const execute=()=>fetch('/api/app'+path,{...options,credentials:'same-origin',cache:'no-store'});
 let response=await execute();
 if(response.status===401 && method==='GET' && await refreshSession())response=await execute();
 let body:unknown;try{body=await response.json();}catch{body={};}
 if(!response.ok)throw new Error(typeof body==='object'&&body&&'error' in body?String(body.error):'request_failed');
 return body as Record<string,unknown>;
}
const post=(path:string,body:unknown)=>appRequest(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});

function App(){
 const [lang,setLang]=useState<Lang>('tr'),t=copy[lang];
 const [stage,setStage]=useState<'loading'|'auth'|'profile'|'ready'>('loading'),[signup,setSignup]=useState(()=>new URLSearchParams(window.location.search).has('ref'));
 const [profile,setProfile]=useState<Profile|null>(null),[balance,setBalance]=useState(0),[view,setView]=useState<View>('home');
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[name,setName]=useState(''),[city,setCity]=useState('Adana');
 const [reports,setReports]=useState<Report[]>([]),[queue,setQueue]=useState<Report[]>([]),[adminReports,setAdminReports]=useState<Report[]>([]),[partners,setPartners]=useState<Partner[]>([]);
 const [offers,setOffers]=useState<Offer[]>([]),[myOffers,setMyOffers]=useState<Offer[]>([]),[partner,setPartner]=useState<Partner|null>(null),[vouchers,setVouchers]=useState<Voucher[]>([]),[group,setGroup]=useState<GroupInfo|null>(null);
 const [cleanupOpened,setCleanupOpened]=useState(false);
 const [business,setBusiness]=useState(''),[offerTitle,setOfferTitle]=useState('100 TL alışveriş kuponu'),[value,setValue]=useState(100),[price,setPrice]=useState(1000),[quantity,setQuantity]=useState(10),[terms,setTerms]=useState(''),[description,setDescription]=useState(''),[imageUrl,setImageUrl]=useState(''),[productType,setProductType]=useState<'product'|'voucher'>('voucher');
 const [voucherCode,setVoucherCode]=useState(''),[displayedCodes,setDisplayedCodes]=useState<Record<string,string>>({}),[approvedCounts,setApprovedCounts]=useState<Record<string,number>>({});
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[awardAlerts,setAwardAlerts]=useState<AwardEvent[]>([]);
 const [googleAvailable,setGoogleAvailable]=useState<boolean|null>(null);
 const [authError,setAuthError]=useState(()=>new URLSearchParams(window.location.search).get('auth_error')==='1');
 const [openPhoto,setOpenPhoto]=useState<{src:string;label:string}|null>(null);
 const photoDialog=useRef<HTMLDialogElement>(null);
 const mounted=useRef(true);
 const load=useCallback(async()=>{
  const me=await appRequest('/me');const p=me.profile as Profile|null;
  if(!p){setProfile(null);setStage('profile');return;}
  setProfile(p);setCity(p.city);setName(p.display_name);setBalance(Number(me.balance_halfpoints||0)/2);
  const [own,review,allOffers,company,ownOffers,ownedVouchers,team]=await Promise.all([
   appRequest('/my-reports'),appRequest('/review-queue'),appRequest('/offers'),appRequest('/my-partner'),appRequest('/my-offers'),appRequest('/my-vouchers'),appRequest('/group').catch(()=>({group:null}))
  ]);
  setReports(own.reports as Report[]);setQueue(review.reports as Report[]);setOffers(allOffers.offers as Offer[]);setPartner(company.partner as Partner|null);setMyOffers(ownOffers.offers as Offer[]);setVouchers(ownedVouchers.vouchers as Voucher[]);setGroup(team.group as GroupInfo|null);
  if(p.is_admin){const [ar,ap]=await Promise.all([appRequest('/admin/reports'),appRequest('/admin/partners')]);setAdminReports(ar.reports as Report[]);setPartners(ap.partners as Partner[]);}
  setStage('ready');
 },[]);
 useEffect(()=>{mounted.current=true;load().catch(()=>{if(mounted.current)setStage('auth');});return()=>{mounted.current=false;};},[load]);
 useEffect(()=>{if(view==='cleanup'&&stage==='ready')setCleanupOpened(true);},[view,stage]);
 useEffect(()=>{
  if(stage!=='ready'||!profile)return;
  let active=true;
  const check=async()=>{
   try{
    const data=await appRequest('/awards');if(!active)return;
    const awards=(Array.isArray(data.awards)?data.awards:[]) as AwardEvent[];
    const key='temiz-awards-seen-'+profile.user_id;
    let stored:string[]=[];
    try{const parsed=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(parsed))stored=parsed.filter(x=>typeof x==='string');}catch{}
    const known=new Set(stored);
    const fresh=awards.filter(a=>!known.has(a.id)&&(stored.length>0||Date.now()-new Date(a.created_at).getTime()<300000));
    localStorage.setItem(key,JSON.stringify([...new Set([...awards.map(a=>a.id),...stored])].slice(0,100)));
    if(fresh.length){
     setAwardAlerts(old=>[...fresh.slice(0,4).reverse(),...old].slice(0,4));
     const me=await appRequest('/me');if(active)setBalance(Number(me.balance_halfpoints||0)/2);
    }
   }catch{/* New endpoints may be unavailable until the migration is deployed. */}
  };
  void check();
  const timer=window.setInterval(()=>void check(),20000);
  window.addEventListener('focus',check);
  return()=>{active=false;window.clearInterval(timer);window.removeEventListener('focus',check);};
 },[stage,profile?.user_id]);

 useEffect(()=>{
  if(stage!=='auth')return;
  let current=true;
  const check=async()=>{
   try {const r=await fetch('/api/auth/providers',{credentials:'same-origin',cache:'no-store'});const data=await r.json() as {google?:boolean};if(current)setGoogleAvailable(r.ok&&data.google===true);}
   catch {if(current)setGoogleAvailable(false);}
  };
  void check();window.addEventListener('focus',check);
  return()=>{current=false;window.removeEventListener('focus',check);};
 },[stage]);
 useEffect(()=>{if(authError)window.history.replaceState(null,'',window.location.pathname);},[authError]);
 useEffect(()=>{
  const dialog=photoDialog.current;
  if(openPhoto&&dialog&&!dialog.open)dialog.showModal();
 },[openPhoto,stage]);
 async function act(task:()=>Promise<void>){setBusy(true);setMessage('');try{await task();setMessage(t.done);}catch(error){setMessage(error instanceof Error&&error.message==='duplicate_photo'?pilotCopy[lang].duplicatePhoto:t.error);}finally{setBusy(false);}}
 async function authenticate(e:FormEvent){e.preventDefault();setBusy(true);setMessage('');setAuthError(false);try{
  const r=await fetch('/api/auth/'+(signup?'signup':'login'),{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});
  const d=await r.json() as {confirmation_required?:boolean;error?:string};if(!r.ok)throw new Error(d.error||'auth');setPassword('');if(d.confirmation_required)setMessage(t.confirm);else await load();
 }catch(error){setMessage(error instanceof Error&&error.message==='signup_email_unavailable'?pilotCopy[lang].emailUnavailable:error instanceof Error&&error.message==='signup_rate_limited'?pilotCopy[lang].rateLimited:t.error);}finally{setBusy(false);}}
 async function googleSignIn(){
  setBusy(true);setMessage('');setAuthError(false);
  try{
   const response=await fetch('/api/auth/google',{method:'POST',credentials:'same-origin'});
   if(!response.ok)throw new Error('google_unavailable');
   const data=await response.json() as {url?:string};const destination=new URL(data.url||'');
   if(destination.origin!=='https://uqgeyeqoyoopikhjtgxi.supabase.co'||destination.pathname!=='/auth/v1/authorize'||destination.searchParams.get('provider')!=='google')throw new Error('invalid_destination');
   window.location.assign(destination.toString());
  }catch{setBusy(false);setAuthError(true);}
 }
 async function logout(){await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin'});setProfile(null);setStage('auth');setPassword('');setCleanupOpened(false);setView('home');}
 const language=<label className="language"><span className="sr-only">Language</span><select value={lang} onChange={e=>setLang(e.target.value as Lang)}><option value="tr">TR</option><option value="ru">RU</option><option value="en">EN</option></select></label>;
 const cityInput=<select value={city} onChange={e=>setCity(e.target.value)}>{cities.map(c=><option key={c}>{c}</option>)}</select>;
 if(stage==='loading')return <main className="live-center">{t.processing}</main>;
 if(stage==='auth')return <main className="live-center"><div className="live-auth"><div className="live-auth-head"><Brand/>{language}</div><div className="demo-bar"><span>{pilotCopy[lang].title}</span><p>{pilotCopy[lang].text}</p></div><h1>{signup?t.signup:t.login}</h1><p className="field-hint">{t.authHelp}</p><form onSubmit={authenticate}><label className="field"><span>{t.email}</span><input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="field"><span>{t.password}</span><input type="password" autoComplete={signup?'new-password':'current-password'} minLength={signup?12:1} required value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="primary-button" disabled={busy}>{busy?t.processing:signup?t.signup:t.login}</button></form><div className="google-auth"><button type="button" className="google-button" disabled={busy||googleAvailable!==true} onClick={()=>void googleSignIn()}><span className="google-mark" aria-hidden="true">G</span>{googleCopy[lang].signIn}</button>{googleAvailable===false&&<p className="google-unavailable">{googleCopy[lang].unavailable}</p>}</div><button className="example-button" onClick={()=>{setSignup(!signup);setMessage('');setAuthError(false);}}>{signup?t.login:t.signup}</button>{(message||authError)&&<p className="live-message" role="status">{message||googleCopy[lang].error}</p>}</div></main>;
 if(stage==='profile')return <main className="live-center"><div className="live-auth"><div className="live-auth-head"><Brand/>{language}</div><h1>{t.needProfile}</h1><form onSubmit={e=>{e.preventDefault();void act(async()=>{await post('/profile',{display_name:name,city});await load();});}}><label className="field"><span>{t.name}</span><input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label><label className="field"><span>{t.city}</span>{cityInput}</label><button className="primary-button" disabled={busy}>{t.save}</button></form>{message&&<p className="live-message" role="status">{message}</p>}<button className="example-button" onClick={()=>void logout()}>{t.logout}</button></div></main>;
 if(!profile)return null;
 const tabs:{id:View;label:string;Icon:typeof Home}[]=[{id:'home',label:t.home,Icon:Home},{id:'cleanup',label:t.cleanup,Icon:Camera},{id:'map',label:({tr:'Harita',ru:'Карта',en:'Map'} as const)[lang],Icon:MapPin},{id:'community',label:({tr:'Gruplar',ru:'Группы',en:'Groups'} as const)[lang],Icon:UsersRound},{id:'review',label:t.review,Icon:ScanLine},{id:'rewards',label:t.rewards,Icon:Gift},{id:'partner',label:t.partner,Icon:Store},...(profile.is_admin?[{id:'admin' as const,label:t.admin,Icon:ShieldCheck}]:[])];
 const status=(s:string)=>s==='approved'?t.approved:s==='rejected'?t.rejected:t.pending;
 const reportInfo=(r:Report)=>r.waste_type&&r.latitude!=null&&r.longitude!=null?<p className="field-hint">{geoText[lang].wasteType}: {geoText[lang][r.waste_type]} · {geoText[lang].mapLocation}: {Number(r.latitude).toFixed(6)}, {Number(r.longitude).toFixed(6)} · {geoText[lang].clientSignal}</p>:null;
 const aiResult=(r:Report)=>r.ai_status==='complete'?`${t.aiResult}: ${(r.ai_suggestions||[]).map(p=>`${p.name} ${Math.round(p.score*100)}%`).join(', ')||'—'}`:t.aiUnavailable;
 const photos=(r:Report)=><div className="photo-row">{(['before','after','disposal'] as const).map(kind=>{
  const src='/api/app/photo/'+r.id+'?kind='+kind;
  return <div className="evidence" key={kind}><button className="photo-open" type="button" aria-label={photoCopy[lang].view+': '+t[kind]} onClick={()=>setOpenPhoto({src,label:t[kind]})}><img src={src} alt=""/><span className="photo-expand" aria-hidden="true"><Maximize2 size={16}/></span></button><span>{t[kind]}</span></div>;
 })}</div>;
 const decide=(report:Report,verdict:'approved'|'rejected')=>act(async()=>{await post('/moderate-report',{report_id:report.id,verdict,count:verdict==='rejected'?0:(approvedCounts[report.id]??report.claimed_count)});await load();});
 return <div className="app-shell"><aside className="sidebar"><Brand/><div className="sidebar-label">TEMİZ İZ</div><nav className="side-nav">{tabs.map(({id,label,Icon})=><button className={'nav-item '+(view===id?'active':'')} key={id} onClick={()=>setView(id)}><Icon size={19}/><span>{label}</span></button>)}</nav><button className="nav-item live-logout" onClick={()=>void logout()}><LogOut size={18}/>{t.logout}</button></aside><div className="page-area"><header className="topbar"><div className="top-title"><span className="top-logo"><img src={brandIcon} alt="Temiz İz"/></span><span>{tabs.find(x=>x.id===view)?.label}</span></div><div className="top-actions">{language}<button className="live-mobile-logout" aria-label={t.logout} title={t.logout} onClick={()=>void logout()}><LogOut size={18}/></button><span className="avatar">{profile.display_name.slice(0,1).toUpperCase()}</span></div></header><main className="page-content"><div className="demo-bar"><span>{pilotCopy[lang].title}</span><p>{pilotCopy[lang].text}</p></div>{message&&<div className="toast" role="status"><span>{message}</span><button onClick={()=>setMessage('')}>×</button></div>}
 {awardAlerts.length>0&&<div className="award-notifications" aria-live="polite">{awardAlerts.map(a=><div className="award-toast" key={a.id}><span className="award-emoji">🎉</span><div><strong>{awardCopy[lang][a.event_type==='referral'?'referral':a.group_id?'group':'personal']}</strong><p>+{new Intl.NumberFormat(lang==='tr'?'tr-TR':lang==='ru'?'ru-RU':'en-US',{maximumFractionDigits:1}).format(a.halfpoints/2)} TEMİZ</p></div><button type="button" aria-label="Close" onClick={()=>setAwardAlerts(old=>old.filter(x=>x.id!==a.id))}>×</button></div>)}</div>
 {view==='home'&&<><div className="greeting"><div><p>{profile.display_name}</p><h1>{t.welcome}</h1></div></div><div className="dashboard-grid"><div className="main-column"><section className="hero"><div className="hero-copy"><h2>{t.welcome}</h2><button className="hero-button" onClick={()=>setView('cleanup')}>{t.cleanup} →</button></div><div className="hero-art"><div className="art-earth"/></div></section><h2 className="subheading">{t.myReports}</h2>{reports.length?reports.map(r=><div className="history-row" key={r.id}><div><strong>{r.city} · {r.claimed_count}</strong><small>{status(r.status)}</small></div></div>):<div className="empty-history">{t.none}</div>}</div><aside><div className="balance-card"><div className="balance-head">{t.balance}</div><strong>{balance}</strong><p>{t.points}</p></div></aside></div></>}
 {cleanupOpened&&<div hidden={view!=='cleanup'}><CleanupForm lang={lang} text={t} photoText={photoCopy[lang]} cameraText={cameraCopy[lang]} defaultCity={profile.city} userId={profile.user_id} request={appRequest} onDone={()=>{setCleanupOpened(false);setView('home');setMessage(t.done);void load().catch(()=>{});}}/></div>}
 {view==='map'&&<LitterMap lang={lang} defaultCity={profile.city} userId={profile.user_id} request={appRequest} cameraText={cameraCopy[lang]} onOpenPhoto={(src,label)=>setOpenPhoto({src,label})}/>}
 {view==='review'&&<div className="content-narrow"><div className="page-heading"><h1>{t.reviewTitle}</h1></div>{queue.length?queue.map(r=><article className="review-card" key={r.id}><div className="card-header"><h3>{r.city} · {r.claimed_count}</h3><span className="status pending">{t.pending}</span></div>{reportInfo(r)}{photos(r)}<p className="field-hint">{aiResult(r)}</p><div className="vote-actions">{(['yes','no','unsure'] as const).map(choice=><button key={choice} disabled={busy} onClick={()=>void act(async()=>{await post('/vote',{report_id:r.id,choice});await load();})}>{t[choice]}</button>)}</div></article>):<div className="empty-large">{t.none}</div>}</div>}
 {view==='rewards'&&<Marketplace lang={lang} balance={balance} offers={offers} vouchers={vouchers} group={group} request={appRequest} onRefresh={load}/>}
 {view==='community'&&<Community lang={lang} city={profile.city} request={appRequest} onGroupChange={setGroup}/>}

 {view==='partner'&&<div className="content-narrow"><div className="page-heading"><h1>{t.partner}</h1></div>{!partner?<form className="form-panel" onSubmit={e=>{e.preventDefault();void act(async()=>{await post('/partner',{name:business,city});await load();});}}><label className="field"><span>{t.businessName}</span><input required maxLength={100} value={business} onChange={e=>setBusiness(e.target.value)}/></label><label className="field"><span>{t.city}</span>{cityInput}</label><button className="primary-button" disabled={busy}>{t.registerPartner}</button></form>:partner.status!=='approved'?<div className="info-note">{t.partnerPending}</div>:<><form className="form-panel" onSubmit={e=>{e.preventDefault();void act(async()=>{await post('/offer',{title:offerTitle,value_kurus:Math.round(value*100),price_halfpoints:Math.round(price*2),available:quantity,terms,description,image_url:imageUrl||null,product_type:productType});await load();});}}><label className="field"><span>{t.offerName}</span><input required value={offerTitle} onChange={e=>setOfferTitle(e.target.value)}/></label><div className="three-fields"><label className="field"><span>{t.value}</span><input type="number" min="1" required value={value} onChange={e=>setValue(Number(e.target.value))}/></label><label className="field"><span>{t.cost}</span><input type="number" min="0.5" step="0.5" required value={price} onChange={e=>setPrice(Number(e.target.value))}/></label><label className="field"><span>{t.quantity}</span><input type="number" min="1" required value={quantity} onChange={e=>setQuantity(Number(e.target.value))}/></label></div><label className="field"><span>{lang==='tr'?'Ürün türü':lang==='ru'?'Тип предложения':'Offer type'}</span><select value={productType} onChange={e=>setProductType(e.target.value as 'product'|'voucher')}><option value="product">{lang==='tr'?'Ürün':lang==='ru'?'Товар':'Product'}</option><option value="voucher">{lang==='tr'?'Kupon':lang==='ru'?'Купон':'Voucher'}</option></select></label><label className="field"><span>{lang==='tr'?'Açıklama':lang==='ru'?'Описание товара':'Description'}</span><textarea maxLength={2000} rows={3} value={description} onChange={e=>setDescription(e.target.value)}/></label><label className="field"><span>{lang==='tr'?'Ürün görseli (HTTPS)':lang==='ru'?'Ссылка на фото (HTTPS)':'Product image URL (HTTPS)'}</span><input type="url" placeholder="https://..." maxLength={500} value={imageUrl} onChange={e=>setImageUrl(e.target.value)}/></label><label className="field"><span>{t.terms}</span><input maxLength={4000} value={terms} onChange={e=>setTerms(e.target.value)}/></label><button className="primary-button" disabled={busy}>{t.addOffer}</button></form><h2 className="subheading">{t.myOffers}</h2>{myOffers.map(o=><div className="history-row" key={o.id}><div><strong>{o.title}</strong><small>{o.value_kurus/100} ₺ · {o.price_halfpoints/2} {t.points}</small></div></div>)}<form className="form-panel live-section" onSubmit={e=>{e.preventDefault();void act(async()=>{await post('/redeem-voucher',{code:voucherCode.trim().toLowerCase()});setVoucherCode('');await load();});}}><label className="field"><span>{t.code}</span><input required value={voucherCode} onChange={e=>setVoucherCode(e.target.value)}/></label><button className="primary-button" disabled={busy}>{t.redeem}</button></form></>}</div>}
 {view==='admin'&&profile.is_admin&&<div className="content-narrow"><div className="page-heading"><h1>{t.admin}</h1></div><AdminSpots lang={lang} request={appRequest} onOpenPhoto={(src,label)=>setOpenPhoto({src,label})}/><h2 className="subheading">{t.partners}</h2>{partners.length?partners.map(p=><div className="history-row" key={p.id}><div><strong>{p.name}</strong><small>{p.city}</small></div><button className="small-primary" disabled={busy} onClick={()=>void act(async()=>{await post('/partner-status',{partner_id:p.id,status:'approved'});await load();})}>{t.approve}</button><button className="small-secondary" disabled={busy} onClick={()=>void act(async()=>{await post('/partner-status',{partner_id:p.id,status:'rejected'});await load();})}>{t.reject}</button></div>):<div className="empty-history">{t.none}</div>}<h2 className="subheading">{t.reports}</h2>{adminReports.length?adminReports.map(r=><article className="review-card" key={r.id}><div className="card-header"><h3>{r.city} · {r.claimed_count}</h3><span className="status pending">{t.pending}</span></div>{reportInfo(r)}{photos(r)}<p className="field-hint">{r.votes?.length||0} · {aiResult(r)}</p><div className="moderation"><label className="field"><span>{t.count}</span><input type="number" min="0" max={r.claimed_count} value={approvedCounts[r.id]??r.claimed_count} onChange={e=>setApprovedCounts(old=>({...old,[r.id]:Number(e.target.value)}))}/></label><button className="small-primary" disabled={busy} onClick={()=>void decide(r,'approved')}>{t.approve}</button><button className="small-secondary" disabled={busy} onClick={()=>void decide(r,'rejected')}>{t.reject}</button></div></article>):<div className="empty-history">{t.none}</div>}</div>}
 <footer className="footer"><Leaf size={15}/> Temiz İz · Adana · Aydın · İzmir</footer></main></div><nav className="mobile-nav">{tabs.map(({id,label,Icon})=><button key={id} className={view===id?'selected':''} onClick={()=>setView(id)}><Icon size={20}/><span>{label}</span></button>)}</nav><dialog ref={photoDialog} className="photo-dialog" onClose={()=>setOpenPhoto(null)} aria-label={openPhoto?.label}>
  {openPhoto&&<><div className="photo-dialog-header"><strong>{openPhoto.label}</strong><button type="button" autoFocus aria-label={photoCopy[lang].close} title={photoCopy[lang].close} onClick={()=>photoDialog.current?.close()}><X size={22}/></button></div><div className="photo-dialog-image"><img src={openPhoto.src} alt={openPhoto.label}/></div></>}
 </dialog></div>;
}

const root=document.getElementById('root');if(!root)throw Error('Missing root');createRoot(root).render(<App/>);
