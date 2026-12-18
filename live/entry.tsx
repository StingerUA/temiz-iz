import {newRequestId} from './request-id.mjs';
import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {createRoot} from 'react-dom/client';
import {Leaf,Home,Camera,ScanLine,Gift,Store,ShieldCheck,LogOut,X,Maximize2,MapPin,Users,Sparkles,Settings,LogIn,UserRound,Trophy,GraduationCap} from 'lucide-react';
import '../app/globals.css';
import './live.css';
import {type CameraText} from './camera';
import brandSymbol from './yula-symbol.webp';
import brandWordmark from './yula-wordmark.webp';
import brandWordmarkWhite from './yula-wordmark-white.webp';
import {LitterMap,AdminSpots} from './LitterMap';
import {CleanupForm} from './CleanupForm';
import {geoText,type WasteType} from './LocationPicker';
import {Marketplace,ProductEditor,GroupPanel,InviteFriends,type Offer,type Voucher,type Group,type Invitation} from './Marketplace';
import {GuestMap,SiteSettings} from './GuestExperience';
import {DemoBanner,DemoSection} from './DemoExperience';
import {createDemoData,createDemoRequest} from './demo-data.mjs';
import {PROVINCE_NAMES} from './provinces';
import {ProfilePanel,UserAvatar,type UserProfile} from './ProfilePanel';
import {HomeDashboard} from './HomeDashboard';
import {CommunityView,TasksOverview} from './Community';
import {AiChatPage} from './AiChat';
import {AnnouncementManager} from './Announcements';
import {Onboarding} from './Onboarding';
const Education=lazy(()=>import('./education/Education'));
const EducationAdmin=lazy(()=>import('./education/Admin'));
const EducationTeaser=lazy(()=>import('./education/Education').then(m=>({default:m.EducationTeaser})));

type Lang='tr'|'ru'|'en';
type View='home'|'cleanup'|'map'|'review'|'rewards'|'groups'|'partner'|'admin'|'settings'|'profile'|'community'|'assistant'|'education';
type Profile=UserProfile;
type Report={id:string;city:string;claimed_count:number;approved_count?:number;status:string;ai_status:string;ai_suggestions?:{name:string;score:number}[];votes?:{choice:string}[];waste_type?:WasteType|null;latitude?:number|null;longitude?:number|null};
type Partner={id:string;name:string;city:string;status:string};
type Earned={id:string;kind:'cleanup'|'referral'|'group_cleanup'|'group_referral';halfpoints:number};
type Announcement={id:string;title:string;description:string;link_url:string|null;media_type:string;media_url:string};
const cities=PROVINCE_NAMES;
const copy={
 tr:{login:'Giriş yap',signup:'Hesap oluştur',email:'E-posta',password:'Şifre',name:'Adın',city:'Şehir',save:'Kaydet',logout:'Çıkış',confirm:'Onay bağlantısı için e-postanı kontrol et.',authHelp:'Kayıt için en az 12 karakterli bir şifre kullan.',home:'Ana sayfa',cleanup:'Temizlik',review:'İncele',rewards:'Ödüller',partner:'İşletmeler',admin:'Yönetim',welcome:'Birlikte daha temiz',balance:'Puan bakiyen',myReports:'Kayıtların',none:'Henüz kayıt yok.',before:'Önce',after:'Sonra',disposal:'Atığı bırakırken',count:'Parça sayısı',consent:'Fotoğrafların inceleyen kişilerce görüleceğini anlıyorum; yüzleri ve plakaları çekmemeye çalıştım.',submit:'İncelemeye gönder',pointsDestination:'Puanların nereye aktarılsın?',personalPoints:'Kişisel hesabıma',groupPoints:'Grup hesabına',aiNote:'Yapay zekâ cihazındaki nesneleri önerir. Bu öneriler değiştirilebilir; temizliği kanıtlamaz ve insanlar tarafından kontrol edilir.',aiUnavailable:'Yapay zekâ kullanılamadı; insan kontrolü gerekli.',aiResult:'Cihazdan gelen doğrulanmamış yapay zekâ önerisi',reviewTitle:'Topluluk incelemesi',yes:'Evet',no:'Hayır',unsure:'Emin değilim',pending:'Bekliyor',approved:'Onaylandı',rejected:'Reddedildi',offer:'Ödül',points:'puan',remaining:'adet kaldı',get:'Puanla al',myVouchers:'Kuponların',showCode:'Kodu göster',businessName:'İşletme adı',registerPartner:'İşletmeyi kaydet',partnerPending:'İşletme başvurun inceleniyor.',offerName:'Kupon adı',value:'Değer (₺)',cost:'Gerekli puan',quantity:'Adet',terms:'Koşullar',addOffer:'Ödül ekle',myOffers:'İşletmenin ödülleri',redeem:'Kuponu kullan',code:'Kupon kodu',approve:'Onayla',reject:'Reddet',reports:'Temizlik kayıtları',partners:'İşletme başvuruları',processing:'İşleniyor…',error:'İşlem tamamlanamadı. Lütfen tekrar dene.',done:'İşlem kaydedildi.',needProfile:'Profilini tamamla'},
 ru:{login:'Войти',signup:'Создать аккаунт',email:'Электронная почта',password:'Пароль',name:'Ваше имя',city:'Город',save:'Сохранить',logout:'Выйти',confirm:'Проверьте почту и подтвердите регистрацию.',authHelp:'Для регистрации используйте пароль не короче 12 символов.',home:'Главная',cleanup:'Уборка',review:'Проверка',rewards:'Награды',partner:'Партнёрам',admin:'Управление',welcome:'Вместе чище',balance:'Ваш баланс',myReports:'Ваши заявки',none:'Пока нет записей.',before:'До уборки',after:'После уборки',disposal:'При выбрасывании',count:'Количество предметов',consent:'Я понимаю, что фотографии увидят проверяющие; я постарался не снимать лица и номера машин.',submit:'Отправить на проверку',pointsDestination:'Куда зачислить баллы?',personalPoints:'На мой личный счёт',groupPoints:'На счёт группы',aiNote:'ИИ на устройстве предлагает найденные объекты. Эти данные можно изменить; они не доказывают уборку и требуют проверки человеком.',aiUnavailable:'ИИ недоступен; нужна проверка человеком.',aiResult:'Непроверенные подсказки ИИ с устройства',reviewTitle:'Проверка сообществом',yes:'Да',no:'Нет',unsure:'Не уверен',pending:'Ожидает',approved:'Одобрено',rejected:'Отклонено',offer:'Награда',points:'баллов',remaining:'осталось',get:'Обменять',myVouchers:'Ваши ваучеры',showCode:'Показать код',businessName:'Название компании',registerPartner:'Зарегистрировать компанию',partnerPending:'Заявка компании рассматривается.',offerName:'Название ваучера',value:'Номинал (₺)',cost:'Необходимо баллов',quantity:'Количество',terms:'Условия',addOffer:'Добавить награду',myOffers:'Награды компании',redeem:'Погасить ваучер',code:'Код ваучера',approve:'Одобрить',reject:'Отклонить',reports:'Заявки на уборку',partners:'Заявки партнёров',processing:'Обработка…',error:'Не удалось выполнить действие. Попробуйте ещё раз.',done:'Действие сохранено.',needProfile:'Заполните профиль'},
 en:{login:'Sign in',signup:'Create account',email:'Email',password:'Password',name:'Your name',city:'City',save:'Save',logout:'Sign out',confirm:'Check your email and confirm your account.',authHelp:'Use at least 12 characters for registration.',home:'Home',cleanup:'Cleanup',review:'Review',rewards:'Rewards',partner:'Businesses',admin:'Admin',welcome:'Cleaner together',balance:'Your points',myReports:'Your reports',none:'No records yet.',before:'Before',after:'After',disposal:'Disposal',count:'Number of items',consent:'I understand reviewers will see these photos and have avoided faces and number plates.',submit:'Send for review',pointsDestination:'Where should the points go?',personalPoints:'My personal account',groupPoints:'Group account',aiNote:'AI on your device suggests objects. These suggestions can be altered, do not prove cleanup and require human review.',aiUnavailable:'AI unavailable; human review required.',aiResult:'Unverified AI suggestions from the device',reviewTitle:'Community review',yes:'Yes',no:'No',unsure:'Unsure',pending:'Pending',approved:'Approved',rejected:'Rejected',offer:'Reward',points:'points',remaining:'remaining',get:'Redeem points',myVouchers:'Your vouchers',showCode:'Show code',businessName:'Business name',registerPartner:'Register business',partnerPending:'Your application is being reviewed.',offerName:'Voucher title',value:'Value (₺)',cost:'Points required',quantity:'Quantity',terms:'Terms',addOffer:'Add reward',myOffers:'Business rewards',redeem:'Redeem voucher',code:'Voucher code',approve:'Approve',reject:'Reject',reports:'Cleanup reports',partners:'Business applications',processing:'Working…',error:'Could not complete the action. Please try again.',done:'Saved.',needProfile:'Complete your profile'}
} as const;

const supportCopy:Record<Lang,{emailUnavailable:string;rateLimited:string;duplicatePhoto:string}>={
 tr:{emailUnavailable:'Kayıt e-postası şu anda gönderilemiyor. Lütfen daha sonra tekrar dene.',rateLimited:'Çok fazla kayıt denemesi yapıldı. Lütfen daha sonra tekrar dene.',duplicatePhoto:'Bu fotoğraf daha önce gönderilmiş veya birden fazla kez seçilmiş. Lütfen farklı fotoğraflar kullan.'},
 ru:{emailUnavailable:'Сейчас не удаётся отправить письмо для регистрации. Попробуйте позже.',rateLimited:'Слишком много попыток регистрации. Попробуйте позже.',duplicatePhoto:'Эта фотография уже отправлялась или выбрана несколько раз. Пожалуйста, выберите другие снимки.'},
 en:{emailUnavailable:'We cannot send a registration email right now. Try again later.',rateLimited:'Too many registration attempts. Try again later.',duplicatePhoto:'This photo was already submitted or selected more than once. Please choose different photos.'}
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
const extraCopy={
 tr:{groups:'Gruplar',market:'Market',congrats:'Tebrikler!',earned:'Kazandın:',groupEarned:'grubuna eklendi',close:'Harika!',groupError:'Grup işlemi tamamlanamadı. Kodu ve mevcut üyeliğini kontrol et.'},
 ru:{groups:'Группы',market:'Маркет',congrats:'Поздравляем!',earned:'Вы заработали',groupEarned:'начислено вашей группе',close:'Отлично!',groupError:'Не удалось выполнить действие с группой. Проверьте код и своё членство.'},
 en:{groups:'Groups',market:'Market',congrats:'Congratulations!',earned:'You earned',groupEarned:'added to your group',close:'Great!',groupError:'The group action could not be completed. Check the code and your membership.'}
} as const;
const linkCode=(key:'ref'|'group')=>{try{const value=new URLSearchParams(window.location.search).get(key);if(value&&/^[0-9a-f-]{36}$/i.test(value))localStorage.setItem('temiz-pending-'+key,value);return localStorage.getItem('temiz-pending-'+key)||'';}catch{return '';}};
function earnedUnit(lang:Lang,n:number){if(lang==='tr')return 'YULA puan';if(lang==='en')return 'YULA points';if(n%1!==0)return 'балла YULA';const x=n%100;if(x>=11&&x<=14)return 'баллов YULA';const y=n%10;return (y===1?'балл':y>=2&&y<=4?'балла':'баллов')+' YULA';}

const cameraCopy:Record<Lang,CameraText>={
 tr:{title:'Kamera',hint:'Atığı net göster; yüzleri ve plakaları kadraja alma.',capture:'Fotoğraf çek',close:'Kapat',starting:'Kamera açılıyor…',denied:'Kamera izni verilmedi. Tarayıcı ayarlarından kamera iznini aç ve tekrar dene.',unavailable:'Kamera bulunamadı veya bu tarayıcıda kullanılamıyor.',failed:'Kamera kullanılamadı. Kapatıp tekrar dene.'},
 ru:{title:'Камера',hint:'Снимите мусор крупно; не включайте в кадр лица и номера машин.',capture:'Сделать снимок',close:'Закрыть',starting:'Включаем камеру…',denied:'Доступ к камере запрещён. Разрешите его в настройках браузера и попробуйте снова.',unavailable:'Камера не найдена или недоступна в этом браузере.',failed:'Не удалось использовать камеру. Закройте окно и попробуйте снова.'},
 en:{title:'Camera',hint:'Show the litter clearly; keep faces and licence plates out of frame.',capture:'Take photo',close:'Close',starting:'Opening camera…',denied:'Camera access was denied. Allow it in your browser settings and try again.',unavailable:'No camera was found or it is unavailable in this browser.',failed:'The camera could not be used. Close this window and try again.'}
};

function Brand(){return <div className="live-brand"><img className="brand-symbol" src={brandSymbol} alt="YULA"/><img className="brand-wordmark-dark" src={brandWordmarkWhite} alt=""/><img className="brand-wordmark-light" src={brandWordmark} alt=""/></div>;}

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
 const pref=(key:string,fallback:string)=>{try{return localStorage.getItem(key)||fallback;}catch{return fallback;}};
 const [lang,setLang]=useState<Lang>(()=>['tr','ru','en'].includes(pref('temiz-ui-language','tr'))?pref('temiz-ui-language','tr') as Lang:'tr'),t=copy[lang];
 const [preferredCity,setPreferredCity]=useState(()=>cities.includes(pref('temiz-ui-city','Adana'))?pref('temiz-ui-city','Adana'):'Adana');
 const [celebrations,setCelebrations]=useState(()=>pref('temiz-ui-celebrations','on')!=='off');
 const [reduceMotion,setReduceMotion]=useState(()=>pref('temiz-ui-reduce-motion','off')==='on');
 const [demo]=useState(()=>createDemoData());
 const [stage,setStage]=useState<'loading'|'guest'|'auth'|'profile'|'ready'>('loading'),[signup,setSignup]=useState(false);
 const [profile,setProfile]=useState<Profile|null>(null),[balance,setBalance]=useState(0),[view,setView]=useState<View>('home'),[accountEmail,setAccountEmail]=useState('');
 const [mobileMenuOpen,setMobileMenuOpen]=useState(false);
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[name,setName]=useState(''),[city,setCity]=useState('Adana');
 const [reports,setReports]=useState<Report[]>([]),[queue,setQueue]=useState<Report[]>([]),[adminReports,setAdminReports]=useState<Report[]>([]),[partners,setPartners]=useState<Partner[]>([]);
 const [offers,setOffers]=useState<Offer[]>([]),[myOffers,setMyOffers]=useState<Offer[]>([]),[partner,setPartner]=useState<Partner|null>(null),[vouchers,setVouchers]=useState<Voucher[]>([]);
 const [group,setGroup]=useState<Group|null>(null),[invitation,setInvitation]=useState<Invitation|null>(null),[notifications,setNotifications]=useState<Earned[]>([]);
 const [pendingReferral,setPendingReferral]=useState(()=>linkCode('ref')),[pendingGroup,setPendingGroup]=useState(()=>linkCode('group'));
 const [cleanupOpened,setCleanupOpened]=useState(false);
 const [business,setBusiness]=useState('');
 const [voucherCode,setVoucherCode]=useState(''),[displayedCodes,setDisplayedCodes]=useState<Record<string,string>>({}),[approvedCounts,setApprovedCounts]=useState<Record<string,number>>({});
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [googleAvailable,setGoogleAvailable]=useState<boolean|null>(null);
  const [announcements,setAnnouncements]=useState<Announcement[]>([]),[publicOffers,setPublicOffers]=useState<Offer[]>([]);
 const [showOnboarding,setShowOnboarding]=useState(()=>{try{if(localStorage.getItem('temiz-onboarding-complete')==='true')return false;const returningVisitor=!!(localStorage.getItem('temiz-ui-language')||localStorage.getItem('temiz-ui-city'));if(returningVisitor){localStorage.setItem('temiz-onboarding-complete','true');return false;}return true;}catch{return false;}});
 const [authError,setAuthError]=useState(()=>new URLSearchParams(window.location.search).get('auth_error')==='1');
 const [openPhoto,setOpenPhoto]=useState<{src:string;label:string}|null>(null);
 const photoDialog=useRef<HTMLDialogElement>(null);
 const mounted=useRef(true);
 const load=useCallback(async()=>{
  const me=await appRequest('/me');const p=me.profile as Profile|null;
  if(!p){setProfile(null);setStage('profile');return;}
  setProfile(p);setCity(p.city);setName(p.display_name);setAccountEmail(typeof me.email==='string'?me.email:'');setBalance(Number(me.balance_halfpoints||0)/2);
  const [own,review,allOffers,company,ownOffers,ownedVouchers,team,invite]=await Promise.all([
   appRequest('/my-reports'),appRequest('/review-queue'),appRequest('/offers'),appRequest('/my-partner'),appRequest('/my-offers'),appRequest('/my-vouchers'),appRequest('/group'),post('/invite',{})
  ]);
  setReports(own.reports as Report[]);setQueue(review.reports as Report[]);setOffers(allOffers.offers as Offer[]);setPartner(company.partner as Partner|null);setMyOffers(ownOffers.offers as Offer[]);setVouchers(ownedVouchers.vouchers as Voucher[]);
  setGroup(team.group as Group|null);setInvitation(invite as Invitation);try{localStorage.removeItem('temiz-pending-ref');}catch{}setPendingReferral('');
  if(p.is_admin){const [ar,ap]=await Promise.all([appRequest('/admin/reports'),appRequest('/admin/partners')]);setAdminReports(ar.reports as Report[]);setPartners(ap.partners as Partner[]);}
  setStage('ready');
 },[]);
 useEffect(()=>{let live=true;fetch('/api/public/announcements',{cache:'no-store'}).then(async r=>{if(!r.ok)throw Error('announcements');return r.json() as Promise<{announcements?:Announcement[]}>;}).then(data=>{if(live)setAnnouncements(Array.isArray(data.announcements)?data.announcements:[]);}).catch(()=>{if(live)setAnnouncements([]);});return()=>{live=false;};},[]);
 useEffect(()=>{if(stage!=='guest')return;let live=true;fetch('/api/public/offers',{cache:'no-store'}).then(async r=>{if(!r.ok)throw Error('offers');return r.json() as Promise<{offers?:Offer[]}>;}).then(data=>{if(live)setPublicOffers(Array.isArray(data.offers)?data.offers:[]);}).catch(()=>{if(live)setPublicOffers([]);});return()=>{live=false;};},[stage]);
 useEffect(()=>{try{
  localStorage.setItem('temiz-ui-language',lang);
  localStorage.setItem('temiz-ui-city',preferredCity);
  localStorage.setItem('temiz-ui-celebrations',celebrations?'on':'off');
  localStorage.setItem('temiz-ui-reduce-motion',reduceMotion?'on':'off');
 }catch{}document.documentElement.dataset.reduceMotion=reduceMotion?'on':'off';},[lang,preferredCity,celebrations,reduceMotion]);
 const openAuth=(register=false)=>{setSignup(register);setMessage('');setAuthError(false);setStage('auth');};
 const requireAuth=useCallback(()=>openAuth(false),[]);
 const refreshBalance=useCallback(()=>{void appRequest('/me').then(me=>setBalance(Number(me.balance_halfpoints||0)/2)).catch(()=>{});},[]);
 const demoRequest=useMemo(()=>createDemoRequest(demo,()=>openAuth(false)),[demo]);

 useEffect(()=>{
  mounted.current=true;
  const begin=async()=>{
   try{
    const session=await fetch('/api/auth/session',{credentials:'same-origin',cache:'no-store'});
    if(session.ok || (session.status===401&&await refreshSession())){await load();return;}
   }catch{}
   if(mounted.current)setStage(authError?'auth':'guest');
  };
  void begin();
  return()=>{mounted.current=false;};
 },[load]);
 useEffect(()=>{if(view==='cleanup'&&stage==='ready')setCleanupOpened(true);},[view,stage]);
 useEffect(()=>{if(stage==='ready'&&pendingGroup&&!group)setView('groups');},[stage,pendingGroup,group]);
 useEffect(()=>{
  if(stage!=='ready')return;let alive=true,checking=false;
  const check=async()=>{if(checking)return;checking=true;try{const [result,me,team]=await Promise.all([appRequest('/notifications'),appRequest('/me'),appRequest('/group')]);if(alive){setNotifications(result.notifications as Earned[]);setBalance(Number(me.balance_halfpoints||0)/2);setGroup(team.group as Group|null);}}catch{}finally{checking=false;}};
  void check();const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void check();},45000);window.addEventListener('focus',check);
  return()=>{alive=false;window.clearInterval(timer);window.removeEventListener('focus',check);};
 },[stage]);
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
 useEffect(()=>{if(stage!=='auth')return;const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){setStage('guest');setMessage('');}};window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);},[stage]);
 useEffect(()=>{
  const dialog=photoDialog.current;
  if(openPhoto&&dialog&&!dialog.open)dialog.showModal();
 },[openPhoto,stage]);
 async function act(task:()=>Promise<void>){setBusy(true);setMessage('');try{await task();setMessage(t.done);return true;}catch(error){setMessage(error instanceof Error&&error.message==='duplicate_photo'?supportCopy[lang].duplicatePhoto:error instanceof Error&&['already_in_group','group_not_found','owner_cannot_leave'].includes(error.message)?extraCopy[lang].groupError:error instanceof Error&&error.message==='insufficient_points'?({tr:'Puan bakiyen yetersiz. Güncel bakiyeni kontrol et.',ru:'Недостаточно баллов. Проверьте текущий баланс.',en:'Not enough points. Check your current balance.'} as const)[lang]:error instanceof Error&&error.message==='offer_unavailable'?({tr:'Bu ürün artık mevcut değil.',ru:'Этот товар больше недоступен.',en:'This product is no longer available.'} as const)[lang]:t.error);return false;}finally{setBusy(false);}}
 async function authenticate(e:FormEvent){e.preventDefault();setBusy(true);setMessage('');setAuthError(false);try{
  const r=await fetch('/api/auth/'+(signup?'signup':'login'),{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});
  const d=await r.json() as {confirmation_required?:boolean;error?:string};if(!r.ok)throw new Error(d.error||'auth');setPassword('');if(d.confirmation_required)setMessage(t.confirm);else await load();
 }catch(error){setMessage(error instanceof Error&&error.message==='signup_email_unavailable'?supportCopy[lang].emailUnavailable:error instanceof Error&&error.message==='signup_rate_limited'?supportCopy[lang].rateLimited:t.error);}finally{setBusy(false);}}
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
 async function dismissEarned(){const item=notifications[0];if(!item)return;try{await post('/notification-read',{id:item.id});setNotifications(old=>old.filter(n=>n.id!==item.id));}catch{setMessage(t.error);}}
 async function logout(){await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin',headers:{Origin:window.location.origin}});setProfile(null);setAccountEmail('');setGroup(null);setInvitation(null);setNotifications([]);setBalance(0);setReports([]);setVouchers([]);setStage('guest');setPassword('');setCleanupOpened(false);setView('home');}
 const language=<label className="language"><span className="sr-only">Language</span><select value={lang} onChange={e=>setLang(e.target.value as Lang)}><option value="tr">TR</option><option value="ru">RU</option><option value="en">EN</option></select></label>;
 const cityInput=<select value={city} onChange={e=>setCity(e.target.value)}>{cities.map(c=><option key={c}>{c}</option>)}</select>;
 const navigate=(next:View)=>{setView(next);setMobileMenuOpen(false);};
 useEffect(()=>{if(!mobileMenuOpen)return;const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')setMobileMenuOpen(false)};window.addEventListener('keydown',esc);return()=>window.removeEventListener('keydown',esc);},[mobileMenuOpen]);
 const onboardingDialog=showOnboarding?<Onboarding lang={lang==='ru'?'ru':'tr'} onLanguageChange={setLang} onComplete={()=>{try{localStorage.setItem('temiz-onboarding-complete','true');}catch{}setShowOnboarding(false);}}/>:null;
 if(stage==='loading')return <main className="live-center">{t.processing}</main>;
 const authDialog=stage==='auth'?<div className="guest-auth-overlay" role="dialog" aria-modal="true" aria-label={signup?t.signup:t.login}><div className="guest-auth-panel"><button type="button" className="guest-auth-close" aria-label="Close" onClick={()=>{setStage('guest');setMessage('');}}><X size={20}/></button><main className="live-center"><div className="live-auth"><div className="live-auth-head"><Brand/>{language}</div><h1>{signup?t.signup:t.login}</h1><p className="field-hint">{t.authHelp}</p><form onSubmit={authenticate}><label className="field"><span>{t.email}</span><input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="field"><span>{t.password}</span><input type="password" autoComplete={signup?'new-password':'current-password'} minLength={signup?12:1} required value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="primary-button" disabled={busy}>{busy?t.processing:signup?t.signup:t.login}</button></form><div className="google-auth"><button type="button" className="google-button" disabled={busy||googleAvailable!==true} onClick={()=>void googleSignIn()}><span className="google-mark" aria-hidden="true">G</span>{googleCopy[lang].signIn}</button>{googleAvailable===false&&<p className="google-unavailable">{googleCopy[lang].unavailable}</p>}</div><button className="example-button" onClick={()=>{setSignup(!signup);setMessage('');setAuthError(false);}}>{signup?t.login:t.signup}</button>{(message||authError)&&<p className="live-message" role="status">{message||googleCopy[lang].error}</p>}<button className="guest-auth-back" type="button" onClick={()=>{setStage('guest');setMessage('');}}>{({tr:'Hesap oluşturmadan gez',ru:'Продолжить без регистрации',en:'Keep browsing without an account'} as const)[lang]}</button></div></main></div></div>:null;
 if(stage==='profile')return <><main className="live-center"><div className="live-auth"><div className="live-auth-head"><Brand/>{language}</div><h1>{t.needProfile}</h1><form onSubmit={e=>{e.preventDefault();void act(async()=>{await post('/profile',{display_name:name,city,referral_code:pendingReferral});await load();});}}><label className="field"><span>{t.name}</span><input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label><label className="field"><span>{t.city}</span>{cityInput}</label><button className="primary-button" disabled={busy}>{t.save}</button></form>{message&&<p className="live-message" role="status">{message}</p>}<button className="example-button" onClick={()=>void logout()}>{t.logout}</button></div></main>{onboardingDialog}</>;
 const guest=stage!=='ready'||!profile;
 const tabs:{id:View;label:string;Icon:typeof Home}[]=[
  {id:'home',label:t.home,Icon:Home},
  {id:'education',label:({tr:'Eğitim',ru:'Обучение',en:'Learn'} as const)[lang],Icon:GraduationCap},
  {id:'map',label:({tr:'Harita',ru:'Карта',en:'Map'} as const)[lang],Icon:MapPin},
  {id:'cleanup',label:t.cleanup,Icon:Camera},
  {id:'rewards',label:({tr:'Market',ru:'Маркет',en:'Market'} as const)[lang],Icon:Gift},
  {id:'profile',label:({tr:'Profilim',ru:'Профиль',en:'Profile'} as const)[lang],Icon:UserRound},
  {id:'community',label:({tr:'İstatistik',ru:'Статистика',en:'Statistics'} as const)[lang],Icon:Trophy},
  {id:'groups',label:extraCopy[lang].groups,Icon:Users},
  {id:'review',label:t.review,Icon:ScanLine},
  {id:'partner',label:t.partner,Icon:Store},
  ...(profile?.is_admin?[{id:'admin' as const,label:t.admin,Icon:ShieldCheck}]:[]),
  {id:'assistant',label:'YULA AI',Icon:Sparkles},
  {id:'settings',label:({tr:'Ayarlar',ru:'Настройки',en:'Settings'} as const)[lang],Icon:Settings}
 ];
 const mobileBottomOrder:View[]=['home','community','cleanup','rewards','assistant'];
 const mobileBottomTabs=mobileBottomOrder.flatMap(id=>tabs.filter(tab=>tab.id===id));
 const mobileOrder:View[]=['education','map','groups','review','partner','settings','admin'];
 const mobileTabs=mobileOrder.flatMap(id=>tabs.filter(tab=>tab.id===id));
 const mobileLabels=({tr:{menu:'Menüyü aç',close:'Menüyü kapat',nav:'Mobil gezinme',account:'Hesabım'},ru:{menu:'Открыть меню',close:'Закрыть меню',nav:'Мобильная навигация',account:'Мой профиль'},en:{menu:'Open menu',close:'Close menu',nav:'Mobile navigation',account:'My profile'}} as const)[lang];
 const status=(s:string)=>s==='approved'?t.approved:s==='rejected'?t.rejected:t.pending;
 const reportInfo=(r:Report)=>r.waste_type&&r.latitude!=null&&r.longitude!=null?<p className="field-hint">{geoText[lang].wasteType}: {geoText[lang][r.waste_type]} · {geoText[lang].mapLocation}: {Number(r.latitude).toFixed(6)}, {Number(r.longitude).toFixed(6)} · {geoText[lang].clientSignal}</p>:null;
 const aiResult=(r:Report)=>r.ai_status==='complete'?`${t.aiResult}: ${(r.ai_suggestions||[]).map(p=>`${p.name} ${Math.round(p.score*100)}%`).join(', ')||'—'}`:t.aiUnavailable;
 const photos=(r:Report)=><div className="photo-row">{(['before','after','disposal'] as const).map(kind=>{
  const src='/api/app/photo/'+r.id+'?kind='+kind;
  return <div className="evidence" key={kind}><button className="photo-open" type="button" aria-label={photoCopy[lang].view+': '+t[kind]} onClick={()=>setOpenPhoto({src,label:t[kind]})}><img src={src} alt=""/><span className="photo-expand" aria-hidden="true"><Maximize2 size={16}/></span></button><span>{t[kind]}</span></div>;
 })}</div>;
 const decide=(report:Report,verdict:'approved'|'rejected')=>act(async()=>{await post('/moderate-report',{report_id:report.id,verdict,count:verdict==='rejected'?0:(approvedCounts[report.id]??report.claimed_count)});await load();});
 return <div className="app-shell"><aside className="sidebar"><Brand/><div className="sidebar-label">YULA</div><nav className="side-nav">{tabs.map(({id,label,Icon})=><button className={'nav-item '+(view===id?'active':'')} key={id} onClick={()=>setView(id)}><Icon size={19}/><span>{label}</span></button>)}</nav>{guest?<button className="nav-item live-logout" onClick={()=>openAuth(false)}><LogIn size={18}/>{t.login}</button>:<button className="nav-item live-logout" onClick={()=>void logout()}><LogOut size={18}/>{t.logout}</button>}</aside><div className="page-area"><header className="topbar"><div className="top-title"><span className="top-logo"><img src={brandSymbol} alt="YULA"/></span><span className="top-mobile-wordmark"><img src={brandWordmark} alt="YULA"/></span><span className="top-page-label">{tabs.find(x=>x.id===view)?.label}</span></div><div className="top-center-wordmark"><img src={brandWordmark} alt="YULA"/></div><div className="top-actions">{guest?<><button type="button" className="guest-top-login" onClick={()=>openAuth(false)}><LogIn size={16}/>{t.login}</button><button type="button" className="avatar-link mobile-guest-avatar" aria-label={mobileLabels.account} onClick={()=>navigate('profile')}><UserAvatar profile={demo.profile}/></button></>:<><button className="live-mobile-logout" aria-label={t.logout} title={t.logout} onClick={()=>void logout()}><LogOut size={18}/></button><button type="button" className="avatar-link" aria-label={mobileLabels.account} onClick={()=>navigate('profile')}><UserAvatar profile={profile!}/></button></>}<button type="button" className={'mobile-menu-toggle '+(mobileMenuOpen?'is-open':'')} aria-label={mobileMenuOpen?mobileLabels.close:mobileLabels.menu} aria-controls="temiz-mobile-menu" aria-expanded={mobileMenuOpen} onClick={()=>setMobileMenuOpen(o=>!o)}><span className="mobile-menu-lines" aria-hidden="true"><i/><i/><i/></span></button></div>{mobileMenuOpen&&<><button type="button" className="mobile-menu-scrim" tabIndex={-1} aria-label={mobileLabels.close} onClick={()=>setMobileMenuOpen(false)}/><nav id="temiz-mobile-menu" className="mobile-menu-panel" aria-label={mobileLabels.nav}><button type="button" className={'mobile-menu-profile '+(view==='profile'?'selected':'')} onClick={()=>navigate('profile')}><UserAvatar profile={guest?demo.profile:profile!}/><span><strong>{guest?mobileLabels.account:profile!.display_name}</strong><small>{guest?t.login:mobileLabels.account}</small></span><UserRound size={19}/></button><div className="mobile-menu-links">{mobileTabs.map(({id,label,Icon})=><button type="button" key={id} className={'mobile-menu-link '+(view===id?'selected':'')} onClick={()=>navigate(id)} aria-current={view===id?'page':undefined}><Icon size={20}/><span>{label}</span></button>)}</div><div className="mobile-menu-footer">{guest?<button type="button" onClick={()=>{setMobileMenuOpen(false);openAuth(false)}}><LogIn size={19}/>{t.login}</button>:<button type="button" onClick={()=>{setMobileMenuOpen(false);void logout()}}><LogOut size={19}/>{t.logout}</button>}</div></nav></>}</header><main className="page-content">{guest&&<DemoBanner lang={lang} onLogin={()=>openAuth(false)}/>} {message&&<div className="toast" role="status"><span>{message}</span><button onClick={()=>setMessage('')}>×</button></div>}
 {view==='home'&&(guest?
   <><HomeDashboard lang={lang} profile={demo.profile} balance={demo.balance} reports={demo.reports} onCleanup={()=>navigate('cleanup')} onMarket={()=>navigate('rewards')} tasks={<><TasksOverview lang={lang} request={demoRequest}/><Suspense fallback={null}><EducationTeaser lang={lang} onOpen={()=>navigate('education')}/></Suspense></>} announcements={announcements}>
     <InviteFriends lang={lang} invitation={null} profile={demo.profile}/>
   </HomeDashboard></>:
   <><HomeDashboard lang={lang} profile={profile!} balance={balance} reports={reports} onCleanup={()=>navigate('cleanup')} onMarket={()=>navigate('rewards')} tasks={<><TasksOverview lang={lang} request={appRequest}/><Suspense fallback={null}><EducationTeaser lang={lang} onOpen={()=>navigate('education')}/></Suspense></>} announcements={announcements}>
     <InviteFriends lang={lang} invitation={invitation} profile={profile!}/>
   </HomeDashboard></>)}
 {guest&&(view==='cleanup'||view==='review'||view==='partner')&&<DemoSection lang={lang} kind={view} onLogin={()=>openAuth(false)}/>}
 {!guest&&cleanupOpened&&<div hidden={view!=='cleanup'}><CleanupForm lang={lang} text={t} photoText={photoCopy[lang]} cameraText={cameraCopy[lang]} defaultCity={profile.city} userId={profile.user_id} group={group?{id:group.id,name:group.name}:null} request={appRequest} onDone={()=>{setCleanupOpened(false);setView('home');setMessage(t.done);void load().catch(()=>{});}}/></div>}
 {view==='map'&&(guest?<GuestMap lang={lang} city={preferredCity} onAdd={()=>openAuth(false)}/>:<LitterMap lang={lang} defaultCity={profile!.city} userId={profile!.user_id} request={appRequest} cameraText={cameraCopy[lang]} onOpenPhoto={(src,label)=>setOpenPhoto({src,label})}/>)}
 {!guest&&view==='review'&&<div className="content-narrow"><div className="page-heading"><h1>{t.reviewTitle}</h1></div>{queue.length?queue.map(r=><article className="review-card" key={r.id}><div className="card-header"><h3>{r.city} · {r.claimed_count}</h3><span className="status pending">{t.pending}</span></div>{reportInfo(r)}{photos(r)}<p className="field-hint">{aiResult(r)}</p><div className="vote-actions">{(['yes','no','unsure'] as const).map(choice=><button key={choice} disabled={busy} onClick={()=>void act(async()=>{await post('/vote',{report_id:r.id,choice});await load();})}>{t[choice]}</button>)}</div></article>):<div className="empty-large">{t.none}</div>}</div>}
 {view==='rewards'&&<><Marketplace lang={lang} offers={guest?publicOffers:offers} balance={guest?0:balance} group={guest?null:group} demo={false} vouchers={vouchers} codes={displayedCodes} busy={busy} guest={guest} onRequireAuth={()=>openAuth(false)} onPurchase={(o,useGroup)=>void act(async()=>{const key='temiz-voucher-'+profile!.user_id+'-'+o.id+(useGroup?'-group-'+group?.id:'');const requestId=localStorage.getItem(key)||newRequestId();localStorage.setItem(key,requestId);const issued=await post(useGroup?'/issue-group-voucher':'/issue-voucher',useGroup?{group_id:group?.id,offer_id:o.id,request_id:requestId}:{offer_id:o.id,request_id:requestId});setDisplayedCodes(old=>({...old,[String(issued.voucher_id)]:String(issued.code)}));await load();localStorage.removeItem(key);})} onCode={id=>void act(async()=>{const r=await appRequest('/voucher-code/'+id);setDisplayedCodes(old=>({...old,[id]:String(r.code)}));})}/></>}
 {view==='education'&&<Suspense fallback={<p className="live-center" role="status">{t.processing}</p>}><Education lang={lang} request={appRequest} guest={guest} onRequireAuth={requireAuth} onPoints={refreshBalance}/></Suspense>}
 {view==='community'&&<CommunityView lang={lang} request={guest?demoRequest:appRequest} name={guest?demo.profile.display_name:profile!.display_name} demo={guest} onRequireAuth={()=>openAuth(false)}/>}
 {view==='assistant'&&<AiChatPage lang={lang} demo={guest} onRequireAuth={()=>openAuth(false)}/>}
 {guest&&view==='groups'&&<><GroupPanel lang={lang} group={demo.group} pendingCode="" invitation={null} profile={demo.profile} busy={false} onCreate={()=>openAuth(false)} onJoin={()=>openAuth(false)} onLeave={()=>openAuth(false)}/><button className="small-secondary" type="button" onClick={()=>openAuth(false)}>{({tr:'Kendi grubunu oluştur',ru:'Создать свою группу',en:'Create your own group'} as const)[lang]}</button></>}
 {!guest&&view==='groups'&&<GroupPanel lang={lang} group={group} pendingCode={pendingGroup} invitation={invitation} profile={profile!} busy={busy} onCreate={name=>void act(async()=>{await post('/group-create',{name});await load();})} onJoin={code=>void act(async()=>{await post('/group-join',{code});try{localStorage.removeItem('temiz-pending-group');}catch{}setPendingGroup('');await load();})} onLeave={()=>void act(async()=>{await post('/group-leave',{});await load();})}/>}
 {!guest&&view==='partner'&&<div className="content-narrow"><div className="page-heading"><h1>{t.partner}</h1></div>{!partner?<div className="info-note">{({tr:'İşletme kayıt başvuruları mobil uygulamadan alınmıyor. Kayıt işlemi işletmelere özel web sitesi üzerinden yapılır.',ru:'Заявки на регистрацию компаний через мобильное приложение не принимаются. Регистрация проходит на отдельном сайте для бизнеса.',en:'Business registration applications are not accepted in the mobile app. Businesses register through the dedicated business website.'} as const)[lang]}</div>:partner.status!=='approved'?<div className="info-note">{t.partnerPending}</div>:<><ProductEditor lang={lang} offers={myOffers} busy={busy} onSave={(form,editing)=>act(async()=>{await appRequest(editing?'/offer-update':'/offer',{method:'POST',body:form});await load();})}/><form className="form-panel live-section" onSubmit={e=>{e.preventDefault();void act(async()=>{await post('/redeem-voucher',{code:voucherCode.trim().toLowerCase()});setVoucherCode('');await load();});}}><label className="field"><span>{t.code}</span><input required value={voucherCode} onChange={e=>setVoucherCode(e.target.value)}/></label><button className="primary-button" disabled={busy}>{t.redeem}</button></form></>}</div>}
 {!guest&&view==='admin'&&profile!.is_admin&&<div className="content-narrow"><div className="page-heading"><h1>{t.admin}</h1></div><Suspense fallback={null}><EducationAdmin request={appRequest}/></Suspense><AnnouncementManager lang={lang} request={appRequest} busy={busy}/><AdminSpots lang={lang} request={appRequest} onOpenPhoto={(src,label)=>setOpenPhoto({src,label})}/><h2 className="subheading">{t.partners}</h2>{partners.length?partners.map(p=><div className="history-row" key={p.id}><div><strong>{p.name}</strong><small>{p.city}</small></div><button className="small-primary" disabled={busy} onClick={()=>void act(async()=>{await post('/partner-status',{partner_id:p.id,status:'approved'});await load();})}>{t.approve}</button><button className="small-secondary" disabled={busy} onClick={()=>void act(async()=>{await post('/partner-status',{partner_id:p.id,status:'rejected'});await load();})}>{t.reject}</button></div>):<div className="empty-history">{t.none}</div>}<h2 className="subheading">{t.reports}</h2>{adminReports.length?adminReports.map(r=><article className="review-card" key={r.id}><div className="card-header"><h3>{r.city} · {r.claimed_count}</h3><span className="status pending">{t.pending}</span></div>{reportInfo(r)}{photos(r)}<p className="field-hint">{r.votes?.length||0} · {aiResult(r)}</p><div className="moderation"><label className="field"><span>{t.count}</span><input type="number" min="0" max={r.claimed_count} value={approvedCounts[r.id]??r.claimed_count} onChange={e=>setApprovedCounts(old=>({...old,[r.id]:Number(e.target.value)}))}/></label><button className="small-primary" disabled={busy} onClick={()=>void decide(r,'approved')}>{t.approve}</button><button className="small-secondary" disabled={busy} onClick={()=>void decide(r,'rejected')}>{t.reject}</button></div></article>):<div className="empty-history">{t.none}</div>}</div>}
 {guest&&view==='profile'&&<ProfilePanel lang={lang} profile={demo.profile} email="" balance={0} reportCount={demo.reports.length} approvedCount={demo.reports.filter((r:Report)=>r.status==='approved').length} request={demoRequest} onSaved={async()=>{}} onSettings={()=>navigate('settings')} demo onRequireAuth={()=>openAuth(false)}/>}
 {!guest&&view==='profile'&&<ProfilePanel lang={lang} profile={profile!} email={accountEmail} balance={balance} reportCount={reports.length} approvedCount={reports.filter(r=>r.status==='approved').length} request={appRequest} onSaved={load} onSettings={()=>navigate('settings')}/>}
 {view==='settings'&&<SiteSettings lang={lang} setLang={setLang} city={preferredCity} setCity={setPreferredCity} showCelebrations={celebrations} setShowCelebrations={setCelebrations} reduceMotion={reduceMotion} setReduceMotion={setReduceMotion} profile={profile} onSignIn={()=>openAuth(false)} onLogout={()=>void logout()}/>}
 <footer className="footer"><Leaf size={15}/> YULA · Türkiye · 81 il</footer></main></div><nav className="mobile-nav" aria-label={({tr:'Hızlı gezinme',ru:'Быстрая навигация',en:'Quick navigation'} as const)[lang]}>{mobileBottomTabs.map(({id,label,Icon})=><button type="button" key={id} className={(view===id?'selected ':'')+(id==='cleanup'?'cleaning-action':id==='assistant'?'ai-bottom-action':'')} aria-label={id==='cleanup'?label:undefined} aria-current={view===id?'page':undefined} onClick={()=>navigate(id)}>{<Icon size={id==='cleanup'?30:22}/>}<span className={id==='cleanup'?'sr-only':undefined}>{label}</span></button>)}</nav><button type="button" className={'ai-fab '+(view==='assistant'?'active':'')} onClick={()=>navigate('assistant')} aria-label={tabs.find(tab=>tab.id==='assistant')?.label} title={tabs.find(tab=>tab.id==='assistant')?.label}><Sparkles size={25}/><span className="sr-only">YULA AI</span></button>{celebrations&&notifications[0]&&<div className="earned-dialog" role="dialog" aria-modal="true" aria-labelledby="earned-title"><div className="earned-card"><div className="earned-icon"><Sparkles size={30}/></div><h2 id="earned-title">{extraCopy[lang].congrats}</h2><p>{extraCopy[lang].earned} <strong>{new Intl.NumberFormat(lang==='tr'?'tr-TR':lang==='ru'?'ru-RU':'en-US',{maximumFractionDigits:1}).format(notifications[0].halfpoints/2)} {earnedUnit(lang,notifications[0].halfpoints/2)}</strong>{notifications[0].kind.startsWith('group_')?' · '+extraCopy[lang].groupEarned:''}</p><button autoFocus className="primary-button" type="button" onClick={()=>void dismissEarned()}>{extraCopy[lang].close}</button></div></div>}<dialog ref={photoDialog} className="photo-dialog" onClose={()=>setOpenPhoto(null)} aria-label={openPhoto?.label}>
  {openPhoto&&<><div className="photo-dialog-header"><strong>{openPhoto.label}</strong><button type="button" autoFocus aria-label={photoCopy[lang].close} title={photoCopy[lang].close} onClick={()=>photoDialog.current?.close()}><X size={22}/></button></div><div className="photo-dialog-image"><img src={openPhoto.src} alt={openPhoto.label}/></div></>}
 </dialog>{authDialog}{onboardingDialog}</div>;
}

const root=document.getElementById('root');if(!root)throw Error('Missing root');createRoot(root).render(<App/>);
