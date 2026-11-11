import {ArrowRight,Camera,CheckCircle2,ChevronLeft,ChevronRight,Gift,Leaf,Recycle,ShieldCheck} from 'lucide-react';
import {useEffect,useState} from 'react';
import type {ReactNode} from 'react';
import type {UserProfile} from './ProfilePanel';
type Lang='tr'|'ru'|'en';
type Report={id:string;city:string;claimed_count:number;status:string;approved_count?:number};
type Announcement={id:string;title:string;description:string;link_url:string|null;media_type:string;media_url:string};
const i18n={
 tr:{greeting:'Merhaba',headline:'Bugün dünyada iyi bir iz bırak.',intro:'Her küçük adım doğayı değiştirebilir. Temizliğini kaydet, katkını gör ve puanlarını anlamlı ödüllere dönüştür.',start:'Temizliğe başla',market:'Ödüllere göz at',balance:'TEMİZ puanın',reports:'Toplam kayıt',approved:'Onaylanan',tasks:'Günlük görevler',map:'Atık haritası',mapDesc:'Çevrendeki yerleri keşfet',group:'Takımım',groupDesc:'Birlikte daha çok başar',profile:'Profilim',profileDesc:'Katkılarını görüntüle',activity:'Son faaliyetlerin',none:'Henüz temizlik kaydı yok. İlk adımı sen at!',approvedState:'Onaylandı',pending:'İnceleniyor',rejected:'Reddedildi',more:'Tüm katkıların için teşekkürler'},
 ru:{greeting:'Привет',headline:'Оставь после себя чистый мир.',intro:'Даже небольшая уборка имеет значение. Фиксируйте свой вклад, получайте баллы и обменивайте их на полезные награды.',start:'Начать уборку',market:'Выбрать награду',balance:'Баланс TEMİZ',reports:'Всего заявок',approved:'Одобрено',tasks:'Задания на сегодня',map:'Карта мусора',mapDesc:'Изучить ближайшие отметки',group:'Моя команда',groupDesc:'Убирать вместе эффективнее',profile:'Мой профиль',profileDesc:'Ваш вклад и информация',activity:'Последние действия',none:'У вас пока нет заявок. Начните с первой уборки!',approvedState:'Одобрено',pending:'На проверке',rejected:'Отклонено',more:'Спасибо за ваш вклад в чистоту'},
 en:{greeting:'Hello',headline:'Leave a cleaner world behind.',intro:'Every small cleanup makes a difference. Record your impact, earn TEMİZ points and turn them into meaningful rewards.',start:'Start cleaning',market:'Browse rewards',balance:'TEMİZ balance',reports:'Total reports',approved:'Approved',tasks:'Daily tasks',map:'Litter map',mapDesc:'Explore nearby locations',group:'My team',groupDesc:'Make a bigger impact together',profile:'My profile',profileDesc:'Your impact and details',activity:'Recent activity',none:'No cleanup reports yet. Start your first cleanup!',approvedState:'Approved',pending:'Under review',rejected:'Rejected',more:'Thanks for doing your part'}
} as const;
export function HomeDashboard({lang,profile,balance,reports,onCleanup,onMarket,tasks,children,announcements=[]}:{lang:Lang;profile:UserProfile;balance:number;reports:Report[];onCleanup:()=>void;onMarket:()=>void;tasks?:ReactNode;children?:ReactNode;announcements?:Announcement[]}){
 const t=i18n[lang],approved=reports.filter(x=>x.status==='approved').length;
 const [activeAnnouncement,setActiveAnnouncement]=useState(0);
 useEffect(()=>{if(announcements.length<2)return;const timer=window.setInterval(()=>setActiveAnnouncement(current=>(current+1)%announcements.length),15000);return()=>window.clearInterval(timer);},[announcements.length]);
 const showAnnouncement=(index:number)=>setActiveAnnouncement((index+announcements.length)%announcements.length);
 const formatted=new Intl.NumberFormat(lang==='tr'?'tr-TR':lang==='ru'?'ru-RU':'en-US',{maximumFractionDigits:1}).format(balance);
 return <div className="redesign-dashboard">
  <header className="redesign-welcome"><h1>{t.greeting}, {profile.display_name.split(' ')[0]} <span>👋</span></h1><p>{t.more}</p></header>
  {announcements.length>0&&<section className="home-announcements" aria-label={lang==='tr'?'Duyurular':lang==='ru'?'Объявления':'Announcements'}><div className="home-announcements-heading"><h2>{lang==='tr'?'Duyurular':lang==='ru'?'Объявления':'Announcements'}</h2><span>{lang==='tr'?'Güncel haberler ve fırsatlar':lang==='ru'?'Новости и специальные предложения':'News and special offers'}</span></div><div className="home-announcements-carousel" aria-roledescription="carousel">
   {(()=>{const item=announcements[activeAnnouncement%announcements.length];return <article className="home-announcement-card" key={item.id} aria-live="polite"><div className="home-announcement-media">{item.media_type.startsWith('video/')?<video src={item.media_url} controls playsInline preload="metadata" aria-label={item.title}/>:<img src={item.media_url} alt={item.title}/>}</div><div className="home-announcement-copy"><h3>{item.title}</h3>{item.description&&<p>{item.description}</p>}{item.link_url&&<a href={item.link_url} target="_blank" rel="noopener noreferrer">{lang==='tr'?'Daha fazla bilgi':lang==='ru'?'Подробнее':'Learn more'} <span aria-hidden="true">→</span></a>}</div></article>})()}
   {announcements.length>1&&<div className="home-announcements-controls"><button type="button" className="home-announcement-arrow" onClick={()=>showAnnouncement(activeAnnouncement-1)} aria-label={lang==='tr'?'Önceki duyuru':lang==='ru'?'Предыдущее объявление':'Previous announcement'}><ChevronLeft size={18}/></button><div className="home-announcement-dots" role="group" aria-label={lang==='tr'?'Duyuru seçimi':lang==='ru'?'Выбор объявления':'Choose announcement'}>{announcements.map((item,index)=><button key={item.id} type="button" className={'home-announcement-dot '+(index===activeAnnouncement?'active':'')} aria-label={(lang==='tr'?'Duyuru ':lang==='ru'?'Объявление ':'Announcement ')+(index+1)} aria-current={index===activeAnnouncement?'true':undefined} onClick={()=>showAnnouncement(index)}/>)}</div><button type="button" className="home-announcement-arrow" onClick={()=>showAnnouncement(activeAnnouncement+1)} aria-label={lang==='tr'?'Sonraki duyuru':lang==='ru'?'Следующее объявление':'Next announcement'}><ChevronRight size={18}/></button></div>}
  </div></section>}
  <section className="redesign-hero"><div className="redesign-hero-content"><h2>{t.headline}</h2><p>{t.intro}</p><div className="redesign-hero-actions"><button type="button" className="redesign-cta" onClick={onCleanup}><Camera size={19}/>{t.start}<ArrowRight size={16}/></button><button type="button" className="redesign-secondary-cta" onClick={onMarket}><Gift size={17}/>{t.market}</button></div></div>
   <div className="redesign-hero-illustration" aria-hidden="true"><div className="redesign-orbit orbit-one"/><div className="redesign-orbit orbit-two"/><div className="redesign-planet">
    <svg className="redesign-earth-svg" viewBox="0 0 200 200" role="presentation" aria-hidden="true">
     <defs><clipPath id="temiz-earth-clip"><circle cx="100" cy="100" r="91"/></clipPath></defs>
     <circle cx="100" cy="100" r="91" fill="#0784de"/>
     <g clipPath="url(#temiz-earth-clip)" fill="#20cf33">
      <path d="M30 43 45 34 61 29 77 37 83 49 94 47 102 56 117 49 125 56 119 67 108 69 104 81 90 78 77 90 65 84 57 72 42 71 34 59Z"/>
      <path d="M78 87 92 81 109 85 122 79 136 92 138 107 129 123 131 135 119 151 116 166 104 181 95 165 92 151 83 141 79 125 68 114 68 100Z"/>
      <path d="M132 80 143 79 158 90 169 108 163 124 151 118 146 105 135 99Z"/>
      <path d="M143 145 149 151 146 164 139 172 136 163Z"/>
      <path d="M35 90 46 97 53 109 48 119 39 115 32 104Z"/>
      <path d="M58 27 67 20 76 28 72 38Z"/>
     </g>
     <circle className="redesign-earth-outline" cx="100" cy="100" r="91" fill="none" stroke="#fff" strokeWidth="2.5"/>
    </svg>
   </div><span className="redesign-float float-leaf">🍃</span><span className="redesign-float float-recycle">♻️</span><span className="redesign-float float-spark">✨</span></div>
  </section>
  <div className="redesign-stat-grid"><div className="redesign-stat"><span className="stat-icon points"><Gift size={23}/></span><span>{t.balance}</span><strong>{formatted}</strong><small>TEMİZ</small></div><div className="redesign-stat"><span className="stat-icon report"><Recycle size={23}/></span><span>{t.reports}</span><strong>{reports.length}</strong><small>{t.activity}</small></div><div className="redesign-stat"><span className="stat-icon approved"><CheckCircle2 size={23}/></span><span>{t.approved}</span><strong>{approved}</strong><small><ShieldCheck size={12}/> {t.approved}</small></div></div>
  <h2 className="redesign-section-title">{t.tasks}</h2><div className="redesign-tasks">{tasks}</div>
  <div className="redesign-activity-grid"><section className="redesign-activity"><h2 className="redesign-section-title">{t.activity}</h2>{reports.length?reports.slice(0,6).map(r=><div className="redesign-activity-row" key={r.id}><span className="activity-leaf"><Leaf size={17}/></span><div><strong>{r.city} · {r.claimed_count}</strong><small>{r.status==='approved'?t.approvedState:r.status==='rejected'?t.rejected:t.pending}</small></div><span className={'redesign-status '+r.status}>{r.status==='approved'?t.approvedState:r.status==='rejected'?t.rejected:t.pending}</span></div>):<p className="redesign-empty">{t.none}</p>}</section><aside className="redesign-side-box">{children}</aside></div>
 </div>;
}
