import {useState} from 'react';
import {Camera,Gift,Globe,Leaf} from 'lucide-react';
import brandSymbol from './yula-symbol.webp';
import brandWordmark from './yula-wordmark.webp';

type OnboardingLang='tr'|'ru';
const screens={
 tr:[
  {title:'Daha Temiz Bir Dünya Seninle Başlar!',description:'Attığın her küçük adım büyük bir değişim yaratır. Çevreni temizle, doğaya katkı sağla ve daha sürdürülebilir bir gelecek için harekete geç.',Icon:Globe},
  {title:'Her Temizlik Gerçek Bir Fark Yaratır!',description:'Çevrendeki atıkları fotoğraflayarak kaydet, temizlik sürecini tamamla ve yapay zekâ destekli doğrulama sistemiyle YULA puanları kazan!',Icon:Camera},
  {title:'Etkini Gör, Ödüllerini Keşfet!',description:'Kazandığın YULA puanlarıyla Ödül Pazarı’nı keşfet, başarılarını takip et, topluluklara katıl ve doğa için yarattığın olumlu etkiyi gör!',Icon:Gift}
 ],
 ru:[
  {title:'Чистый мир начинается с тебя!',description:'Даже небольшой шаг может многое изменить. Убирай мусор вокруг себя, помогай природе и участвуй в создании более устойчивого будущего.',Icon:Globe},
  {title:'Каждая уборка имеет значение!',description:'Фотографируй мусор вокруг себя, завершай уборку и получай баллы YULA после проверки с помощью искусственного интеллекта.',Icon:Camera},
  {title:'Следи за своим вкладом и получай награды!',description:'Используй заработанные баллы YULA на Маркете наград, отслеживай достижения, вступай в сообщества и смотри, как меняется мир благодаря тебе.',Icon:Gift}
 ]
} as const;

export function Onboarding({onComplete,lang,onLanguageChange}:{onComplete:()=>void;lang:OnboardingLang;onLanguageChange:(lang:OnboardingLang)=>void}){
 const [step,setStep]=useState(0);
 const active=screens[lang][step];
 const Icon=active.Icon;
 const nextLanguage=lang==='tr'?'ru':'tr';
 return <div className="onboarding-overlay" role="dialog" aria-modal="true" aria-label={lang==='tr'?'YULA tanıtımı':'Знакомство с YULA'}>
  <section className="onboarding-card">
   <button type="button" className="onboarding-language" onClick={()=>onLanguageChange(nextLanguage)} aria-label={lang==='tr'?'Русский diline geç':'Переключить на турецкий'}><Globe size={15}/>{lang==='tr'?'Русский':'Türkçe'}</button>
   <div className="onboarding-brand"><img src={brandSymbol} alt=""/><img src={brandWordmark} alt="YULA"/></div>
   <div className="onboarding-art" aria-hidden="true"><div className="onboarding-orbit orbit-one"/><div className="onboarding-orbit orbit-two"/><div className="onboarding-icon"><Icon size={58} strokeWidth={1.55}/></div><span className="onboarding-leaf leaf-one"><Leaf size={20}/></span><span className="onboarding-leaf leaf-two"><Leaf size={15}/></span></div>
   <div className="onboarding-count">0{step+1} <span>/ 03</span></div>
   <h1>{active.title}</h1>
   <p>{active.description}</p>
   <div className="onboarding-progress" aria-label={lang==='tr'?(`Ekran ${step+1} / 3`):(`Экран ${step+1} из 3`)}>{screens[lang].map((_,i)=><span key={i} className={i===step?'active':''}/>)}</div>
   <button autoFocus type="button" className="onboarding-next" onClick={()=>step===2?onComplete():setStep(current=>current+1)}>{step===2?(lang==='tr'?'Başlayalım →':'Начать →'):(lang==='tr'?'Devam et →':'Продолжить →')}</button>
  </section>
 </div>;
}
