import {useCallback,useEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import {ArrowLeft,ArrowRight,BookOpen,Check,ClipboardCheck,Clock,Flame,Lock,PlayCircle,Star,Target,X} from 'lucide-react';
import './education.css';
import {Art,badgeName,plate} from './Art';
import {copy,type Copy} from './copy';
import {Player} from './Player';
import {Quiz} from './Quiz';
import {createPreview} from './preview.mjs';
import {media,send,type Block,type Lang,type Lesson,type Module,type Question,type Request,type Stats} from './types';

type Overview={modules:Module[];stats:Stats};
type Win={points:number;first:boolean;module?:Module;next?:{id:string;title:string;icon:string}|null};
const calm=()=>document.documentElement.dataset.reduceMotion==='on'||window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const words=(l:Lesson)=>(l.intro+' '+l.blocks.map(b=>'x' in b?b.x:(b as {items?:string[]}).items?.join(' ')).join(' ')).split(/\s+/).length;

function Ring({percent,children}:{percent:number;children:React.ReactNode}){const c=2*Math.PI*47;return <span className="edu-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47"/><circle className="fill" cx="50" cy="50" r="47" strokeDasharray={c} strokeDashoffset={c*(1-percent/100)}/></svg>{children}</span>;}
function Confetti(){const bits=useMemo(()=>calm()?[]:Array.from({length:36},(_,i)=>({left:(i*37)%100,delay:(i%9)*.09,spin:(i*53)%360,color:['#26a269','#a9e34b','#ffc93c','#2d9cdb','#f2994a'][i%5]})),[]);return <div className="edu-confetti" aria-hidden="true">{bits.map((b,i)=><i key={i} style={{left:b.left+'%',animationDelay:b.delay+'s',background:b.color,'--spin':b.spin+'deg'} as CSSProperties}/>)}</div>;}
function CountUp({to}:{to:number}){const [n,set]=useState(calm()?to:0);useEffect(()=>{if(calm())return;const start=performance.now();let id=0;const step=(now:number)=>{const k=Math.min(1,(now-start)/800);set(Math.round(to*k));if(k<1)id=requestAnimationFrame(step);};id=requestAnimationFrame(step);return()=>cancelAnimationFrame(id);},[to]);return <>{n}</>;}

function Blocks({blocks,t}:{blocks:Block[];t:Copy}){return <>{blocks.map((b,i)=>{
 if(b.t==='h')return <h3 key={i}>{b.x}</h3>;
 if(b.t==='p')return <p key={i}>{b.x}</p>;
 if(b.t==='list')return <ul key={i}>{b.items.map((x,j)=><li key={j}>{x}</li>)}</ul>;
 if(b.t==='img')return <figure key={i}><img src={media(b.media)} alt={b.x} loading="lazy"/>{b.x&&<figcaption>{b.x}</figcaption>}</figure>;
 if(b.t==='chart'){const max=Math.max(...b.items.map(r=>r[1]),1);return <figure key={i} className="edu-chart"><figcaption>{b.x}</figcaption>{b.items.map(([label,n])=><div key={label}><span>{label}</span><b><i style={{width:Math.max(2,100*n/max)+'%'}}/></b><strong>{new Intl.NumberFormat('tr-TR').format(n)}</strong></div>)}</figure>;}
 if(b.t==='source')return <p key={i} className="edu-source"><strong>{t.source}:</strong> {b.x}</p>;
 return <aside key={i} className={'edu-note '+b.t}><strong>{t[b.t]}</strong><p>{b.x}</p></aside>;
})}</>;}

function Success({win,t,guest,onClose,onNext,onSignIn}:{win:Win;t:Copy;guest:boolean;onClose:()=>void;onNext:(id:string)=>void;onSignIn:()=>void}){
 const m=win.module;
 return <div className="edu-success"><Confetti/><div className="edu-success-art">{m?<Art icon={m.icon} cover={m.cover_id} size={150}/>:<span className="edu-star"><Star size={78}/></span>}</div>
  <h2>{m?t.moduleDone:t.bravo}</h2><p>{m&&win.next===null?t.pathDone:t.closer}</p>
  {m&&win.first&&<p className="edu-badge-line">{t.badge}: <strong>{badgeName(m.icon)}</strong></p>}
  {win.points>0?<p className="edu-points"><span className="sr-only">{t.won(win.points)}</span><span aria-hidden="true">+<CountUp to={win.points}/> TEMİZ {t.points}</span></p>:guest?<p className="edu-hint">{t.signIn}</p>:<p className="edu-hint">{t.again}</p>}
  {m&&win.first&&win.next&&<button type="button" className="edu-unlocked" onClick={()=>onNext(win.next!.id)}><Art icon={win.next.icon} size={54}/><span><small>{t.unlocked}</small><strong>{win.next.title}</strong></span><ArrowRight size={20}/></button>}
  {guest&&<button type="button" className="edu-button alt" onClick={onSignIn}>{t.signBtn}</button>}
  <button type="button" autoFocus className="edu-button" onClick={onClose}>{t.next}</button>
 </div>;
}

/** Full-screen lesson or module test. */
function Session({module,lessonId,request,t,guest,onSignIn,onClose,onNext}:{module:Module;lessonId:string|null;request:Request;t:Copy;guest:boolean;onSignIn:()=>void;onClose:(changed:boolean)=>void;onNext:(id:string)=>void}){
 const [lesson,setLesson]=useState<Lesson|null>(null),[questions,setQuestions]=useState<Question[]|null>(null),[phase,setPhase]=useState<'read'|'quiz'|'saving'|'win'>(lessonId?'read':'quiz');
 const [share,setShare]=useState(0),[win,setWin]=useState<Win|null>(null),[error,setError]=useState(''),[watched,setWatched]=useState(false),body=useRef<HTMLDivElement>(null),panel=useRef<HTMLDivElement>(null);
 const load=useCallback(async()=>{setError('');try{
  if(lessonId){const l=(await request('/edu/lesson/'+lessonId)).lesson as Lesson;setLesson(l);setQuestions(l.questions);setWatched(l.kind==='article'||l.done);}
  else setQuestions((await request('/edu/test/'+module.id)).questions as Question[]);
 }catch{setError(t.error);}},[lessonId,module.id,request,t]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{panel.current?.focus();const overflow=document.body.style.overflow;document.body.style.overflow='hidden';const id=window.setInterval(()=>{if(document.visibilityState==='visible')void send(request,'/ping',{seconds:30}).catch(()=>{});},30000);return()=>{document.body.style.overflow=overflow;window.clearInterval(id);};},[request]);
 useEffect(()=>{const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose(phase==='win');};window.addEventListener('keydown',esc);return()=>window.removeEventListener('keydown',esc);},[onClose,phase]);
 const finish=useCallback(async()=>{setPhase('saving');setError('');
  try{const r=await send(request,lessonId?'/finish-lesson':'/finish-module',lessonId?{lesson_id:lessonId}:{module_id:module.id}) as unknown as Win;setWin(lessonId?r:{...r,module});setPhase('win');}
  catch(e){setError(e instanceof Error&&e.message==='too_fast'?t.fast:t.error);}
 },[lessonId,module,request,t]);
 const done=useCallback(()=>setWatched(true),[]);
 const onScroll=()=>{const el=body.current;if(el&&phase==='read')setShare(Math.min(1,(el.scrollTop+el.clientHeight)/el.scrollHeight));};
 const width=phase==='win'?100:phase==='read'?share*(questions?.length?50:100):lessonId?50+share*50:share*100;
 return <div className="edu edu-session" role="dialog" aria-modal="true" aria-label={lesson?.title||t.test} tabIndex={-1} ref={panel}>
  <header><button type="button" className="edu-icon-button" aria-label={t.exit} onClick={()=>onClose(phase==='win')}><X size={24}/></button><div className="edu-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(width)}><i style={{width:width+'%'}}/></div></header>
  <div className="edu-session-body" ref={body} onScroll={onScroll}>
   {phase==='win'&&win?<Success win={win} t={t} guest={guest} onClose={()=>onClose(true)} onNext={onNext} onSignIn={onSignIn}/>
   :error&&(phase==='saving'||!questions)?<div className="edu-empty"><p>{error}</p><button type="button" className="edu-button" onClick={()=>void(phase==='saving'?finish():load())}>{t.retry}</button></div>
   :!questions||phase==='saving'?<div className="edu-empty" role="status">{t.loading}</div>
   :phase==='read'&&lesson?<article className="edu-article">
     {lesson.kind==='video'?<Player lesson={lesson} onWatched={done}/>:<div className="edu-cover" style={{background:plate(module.icon)}}>{lesson.cover_id?<img src={media(lesson.cover_id)} alt=""/>:<Art icon={module.icon} size={150}/>}</div>}
     <span className="edu-tag">{t[lesson.kind]}{lesson.kind==='article'&&` · ${Math.max(1,Math.round(words(lesson)/170))} ${t.min}`}</span><h2>{lesson.title}</h2>{lesson.intro&&<p className="edu-lead">{lesson.intro}</p>}
     <Blocks blocks={lesson.blocks} t={t}/>
     {lesson.kind==='video'&&<p className="edu-hint" role="status">{watched?t.watched:t.watch}</p>}
     <button type="button" className="edu-button" disabled={!watched} onClick={()=>{setShare(0);if(questions.length){setPhase('quiz');body.current?.scrollTo(0,0);}else void finish();}}>{questions.length?t.activity:t.finish}</button>
    </article>
   :<Quiz questions={questions} request={request} t={t} onProgress={setShare} onDone={()=>void finish()}/>}
  </div>
 </div>;
}

function StatsPanel({data,t,lang,guest,request,onGoal}:{data:Overview;t:Copy;lang:Lang;guest:boolean;request:Request;onGoal:()=>void}){
 const s=data.stats,minutes=Math.round(s.seconds/60),locale=lang==='tr'?'tr-TR':lang==='ru'?'ru-RU':'en-GB';
 const rows:[string,string|number][]=[[t.modules,`${s.modules_done}/${s.modules_total}`],[t.articles,s.articles],[t.videos,s.videos],[t.tests,s.tests],[t.earned,new Intl.NumberFormat(locale).format(Number(s.points))],[t.time,`${minutes} ${t.min}`]];
 return <aside className="edu-side"><section className="edu-panel"><h2><Flame size={20}/>{s.streak.current} {t.streak}</h2>
   {s.week.length>0&&<div className="edu-week">{s.week.map(d=><span key={d.day} className={d.lessons?'on':''}><i>{d.lessons?<Check size={14}/>:null}</i>{new Date(d.day+'T12:00:00').toLocaleDateString(locale,{weekday:'short'})}</span>)}</div>}
   <small>{t.best}: {s.streak.best}</small></section>
  <section className="edu-panel"><h2><Target size={20}/>{t.goal}</h2><div className="edu-bar"><i style={{width:Math.min(100,100*s.today/s.goal)+'%'}}/></div><p>{s.today>=s.goal?t.goalDone:`${s.today}/${s.goal} ${t.lessons}`}</p>
   {!guest&&<div className="edu-goals" role="group" aria-label={t.goal}>{[1,2,3,5].map(n=><button type="button" key={n} aria-pressed={s.goal===n} onClick={()=>void send(request,'/goal',{goal:n}).then(onGoal).catch(()=>{})}>{n}</button>)}</div>}</section>
  <section className="edu-panel"><h2>{t.stats}</h2><dl>{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><p className="edu-overall"><span>{t.overall}</span><strong>%{s.percent}</strong></p><div className="edu-bar"><i style={{width:s.percent+'%'}}/></div></section>
  <section className="edu-panel"><h2>{t.badges}</h2><div className="edu-badges">{data.modules.map(m=><span key={m.id} className={m.state==='done'?'on':''} title={badgeName(m.icon)}><Art icon={m.icon} size={46}/><small>{badgeName(m.icon)}</small></span>)}</div></section></aside>;
}

export default function Education({lang,request,guest,onRequireAuth,onPoints}:{lang:Lang;request:Request;guest:boolean;onRequireAuth:()=>void;onPoints:()=>void}){
 const t=copy[lang],[data,setData]=useState<Overview|null>(null),[offline,setOffline]=useState(false),[moduleId,setModuleId]=useState<string|null>(null),[session,setSession]=useState<{module:string;lesson:string|null}|null>(null);
 const engine=useRef<Request|null>(null);
 const local=useCallback(async()=>{engine.current=createPreview((await import('./content.json')).default) as Request;setData(await engine.current('/edu') as unknown as Overview);},[]);
 const load=useCallback(async()=>{
  if(guest){setOffline(false);await local();return;}
  try{engine.current=request;const o=await request('/edu') as unknown as Overview;if(!o.modules.length)throw Error('empty');setData(o);setOffline(false);}catch{setOffline(true);await local();}
 },[guest,request,local]);
 useEffect(()=>{setSession(null);void load();},[load]);
 const call=useCallback<Request>((path,options)=>engine.current!(path,options),[]);
 const refresh=useCallback(async()=>{try{setData(await call('/edu') as unknown as Overview);}catch{}},[call]);
 const close=useCallback((changed:boolean)=>{setSession(null);void refresh();if(changed&&engine.current===request)onPoints();},[refresh,request,onPoints]);
 if(!data)return <div className="edu edu-empty" role="status">{t.loading}</div>;
 const module=data.modules.find(m=>m.id===moduleId),playing=session&&data.modules.find(m=>m.id===session.module),current=data.modules.find(m=>m.state==='open');
 const articleDone=module?.lessons.some(l=>l.kind==='article'&&l.done),videosDone=module?.lessons.every(l=>l.kind!=='video'||l.done);
 const status=(m:Module)=>m.state==='locked'?t.locked:m.state==='done'?t.done:m.percent?t.open:t.fresh;
 return <div className="edu">
  {(guest||offline)&&<p className="edu-notice">{offline?t.offline:t.signIn} <button type="button" onClick={()=>guest?onRequireAuth():void load()}>{guest?t.signBtn:t.retry}</button></p>}
  {module?<section className="edu-module">
    <button type="button" className="edu-back" onClick={()=>setModuleId(null)}><ArrowLeft size={18}/>{t.back}</button>
    <header style={{background:plate(module.icon)}}><Art icon={module.icon} cover={module.cover_id} size={120}/><div><span className="edu-tag">{t.module} {data.modules.indexOf(module)+1}</span><h1>{module.title}</h1><p>{module.summary}</p><div className="edu-bar"><i style={{width:module.percent+'%'}}/></div><small>%{module.percent} · {Number(module.earned)} {t.points}</small></div></header>
    <ol className="edu-steps">{module.lessons.map(l=><li key={l.id}><button type="button" className={l.done?'done':''} onClick={()=>setSession({module:module.id,lesson:l.id})}><span className="edu-step-icon">{l.done?<Check size={24}/>:l.kind==='video'?<PlayCircle size={24}/>:<BookOpen size={24}/>}</span><span><small>{t[l.kind]}</small><strong>{l.title}</strong><em>{l.intro}</em></span><b>{l.done?t.review:`+${l.points}`}</b></button></li>)}
     {module.questions>0&&<li><button type="button" className={'test '+(module.state==='done'?'done':'')} disabled={!articleDone||!videosDone} onClick={()=>setSession({module:module.id,lesson:null})}><span className="edu-step-icon">{module.state==='done'?<Check size={24}/>:articleDone&&videosDone?<ClipboardCheck size={24}/>:<Lock size={22}/>}</span><span><small>{module.questions} {t.questions}</small><strong>{t.test}</strong><em>{articleDone&&videosDone?t.testHelp:t.testLocked}</em></span><b>{module.state==='done'?t.review:`+${module.points}`}</b></button></li>}</ol>
   </section>
  :<><header className="edu-head"><div><h1>{t.heading}</h1><p>{t.intro} {t.turkish}</p></div><div className="edu-chips"><span><Flame size={18}/>{data.stats.streak.current}</span><span><Star size={18}/>{Number(data.stats.points)}</span><span><Clock size={18}/>{Math.round(data.stats.seconds/60)} {t.min}</span></div></header>
   <div className="edu-layout"><ol className="edu-path">{data.modules.map((m,i)=><li key={m.id} className={m.state+(m===current?' current':'')}>
     <Ring percent={m.percent}><Art icon={m.icon} cover={m.cover_id} size={84}/>{m.state!=='open'&&<span className="edu-state-icon">{m.state==='done'?<Check size={16}/>:<Lock size={14}/>}</span>}</Ring>
     <button type="button" disabled={m.state==='locked'} onClick={()=>{setModuleId(m.id);window.scrollTo(0,0);}} title={m.state==='locked'?t.unlock:undefined}><span className="edu-path-top"><small>{t.module} {i+1}</small><em>{status(m)}</em></span><strong>{m.title}</strong><span className="edu-path-text">{m.summary}</span><span className="edu-path-foot"><span>%{m.percent}</span><span>{Number(m.earned)}/{m.points+m.lessons.reduce((n,l)=>n+l.points,0)} {t.points}</span></span>{m===current&&<span className="edu-button">{m.percent?t.resume:t.start}<ArrowRight size={18}/></span>}</button></li>)}</ol>
    <StatsPanel data={data} t={t} lang={lang} guest={guest||offline} request={call} onGoal={()=>void refresh()}/></div></>}
  {playing&&session&&<Session key={session.module+session.lesson} module={playing} lessonId={session.lesson} request={call} t={t} guest={guest} onSignIn={onRequireAuth} onClose={close} onNext={id=>{close(true);setModuleId(id);window.scrollTo(0,0);}}/>}
 </div>;
}
export function EducationTeaser({lang,onOpen}:{lang:Lang;onOpen:()=>void}){const t=copy[lang];return <button type="button" className="edu-teaser" onClick={onOpen}><Art icon="awareness" size={64}/><span><strong>{t.title}</strong><small>{t.home}</small></span><ArrowRight size={22}/></button>;}
