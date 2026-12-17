import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Bot,LockKeyhole,Send,Sparkles,UserRound} from 'lucide-react';
import brandSymbol from './yula-symbol.webp';

type Lang='tr'|'ru'|'en';
type ChatMessage={id:number;role:'user'|'assistant';text:string};
const language={
 tr:{title:'YULA AI',subtitle:'Geri dönüşüm, atık ayrıştırma ve çevreyle ilgili sorularını sor.',placeholder:'Örneğin: Plastik şişeyi nasıl geri dönüştürürüm?',send:'Gönder',hint:'Yapay zekâ yanıtları hatalı olabilir. Yerel belediye kurallarını kontrol edin.',greeting:'Merhaba! Atık ayrıştırma, çevre koruma ve YULA hakkında neler öğrenmek istersin?',busy:'Yanıt hazırlanıyor…',offline:'Asistan şu anda kullanılamıyor.',auth:'Sohbet etmek için giriş yap',limit:'Günlük mesaj sınırına ulaştın.',error:'Mesaj gönderilemedi. Lütfen yeniden dene.',suggestions:['Plastik atıklar nasıl ayrılır?','Elektronik atıkları nereye götürebilirim?','Evde atık miktarını nasıl azaltırım?']},
 ru:{title:'YULA AI',subtitle:'Задавайте вопросы о сортировке отходов, переработке и экологии.',placeholder:'Например: Как перерабатывать пластиковые бутылки?',send:'Отправить',hint:'Ответы ИИ могут содержать ошибки. Уточняйте местные правила переработки.',greeting:'Здравствуйте! Спросите меня о переработке, экологии или приложении YULA.',busy:'Готовлю ответ…',offline:'Ассистент сейчас недоступен.',auth:'Войдите, чтобы начать диалог',limit:'Достигнут дневной лимит сообщений.',error:'Не удалось отправить сообщение. Повторите попытку.',suggestions:['Как сортировать пластик?','Куда сдавать электронику?','Как уменьшить количество отходов дома?']},
 en:{title:'YULA AI',subtitle:'Ask about waste sorting, recycling and protecting the environment.',placeholder:'For example: How do I recycle plastic bottles?',send:'Send',hint:'AI responses may be inaccurate. Check your local recycling rules.',greeting:'Hello! Ask me about recycling, sustainability or YULA.',busy:'Preparing an answer…',offline:'The assistant is currently unavailable.',auth:'Sign in to start chatting',limit:'Daily message limit reached.',error:'Your message could not be sent. Please try again.',suggestions:['How should I sort plastics?','Where can I recycle electronics?','How can I reduce household waste?']}
} as const;

export function AiChatPage({lang,demo=false,onRequireAuth}:{lang:Lang;demo?:boolean;onRequireAuth:()=>void}){
 const t=language[lang];
 const [available,setAvailable]=useState(false),[loading,setLoading]=useState(true);
 const [query,setQuery]=useState(''),[messages,setMessages]=useState<ChatMessage[]>([]);
 const [sending,setSending]=useState(false),[notice,setNotice]=useState('');
 const scrollTarget=useRef<HTMLDivElement>(null),nextId=useRef(1);
 useEffect(()=>{let active=true;setLoading(true);fetch('/api/assistant-status',{credentials:'same-origin',cache:'no-store'}).then(r=>r.json()).then((x:unknown)=>{if(active)setAvailable(typeof x==='object'&&x!==null&&'available' in x&&x.available===true);}).catch(()=>{if(active)setAvailable(false)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false};},[]);
 useEffect(()=>{scrollTarget.current?.scrollIntoView({behavior:'smooth',block:'end'});},[messages.length,sending]);
 async function send(e?:FormEvent){
  e?.preventDefault();
  if(demo){onRequireAuth();return;}
  const message=query.trim();
  if(!message||sending||!available)return;
  setQuery('');setNotice('');setMessages(old=>[...old,{id:nextId.current++,role:'user',text:message}]);setSending(true);
  try{
   const response=await fetch('/api/assistant',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({message,language:lang})});
   const body=await response.json() as {answer?:string;error?:string};
   if(!response.ok||typeof body.answer!=='string')throw Error(body.error||'failed');
   setMessages(old=>[...old,{id:nextId.current++,role:'assistant',text:body.answer!}]);
  }catch(error){
   const code=error instanceof Error?error.message:'';
   setNotice(code==='daily_limit'?t.limit:code==='not_signed_in'?t.auth:t.error);
  }finally{setSending(false);}
 }
 return <div className="ai-chat-page">
  <header className="ai-chat-hero"><div className="ai-chat-hero-symbol"><img src={brandSymbol} alt=""/></div><div><span>AI · YULA</span><h1>{t.title}</h1><p>{t.subtitle}</p></div></header>
  <section className="ai-chat-shell" aria-label={t.title}>
   <div className="ai-chat-thread" aria-live="polite" aria-relevant="additions text">
    <article className="ai-chat-message assistant"><div className="ai-chat-message-icon"><Bot size={20}/></div><p>{t.greeting}</p></article>
    {messages.map(m=><article className={'ai-chat-message '+m.role} key={m.id}><div className="ai-chat-message-icon">{m.role==='user'?<UserRound size={17}/>:<Bot size={20}/>}</div><p>{m.text}</p></article>)}
    {sending&&<div className="ai-chat-working" role="status"><Sparkles size={17}/>{t.busy}</div>}
    <div ref={scrollTarget}/>
   </div>
   {!messages.length&&<div className="ai-chat-suggestions">{t.suggestions.map(s=><button type="button" key={s} onClick={()=>{if(demo)onRequireAuth();else setQuery(s)}}>{s}</button>)}</div>}
   {notice&&<p role="alert" className="ai-chat-notice">{notice}</p>}
   {!loading&&!available&&<p className="ai-chat-notice" role="status">{t.offline}</p>}
   <form className="ai-chat-form" onSubmit={e=>void send(e)}>
    <label className="sr-only" htmlFor="temiz-ai-message">{t.placeholder}</label>
    <textarea id="temiz-ai-message" rows={2} value={query} onChange={e=>setQuery(e.target.value)} maxLength={500} placeholder={t.placeholder} disabled={!available&&!demo||sending} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send();}}}/>
    <button type="submit" disabled={!query.trim()||sending||(!available&&!demo)}>{demo?<LockKeyhole size={19}/>:<Send size={19}/>}<span>{demo?t.auth:t.send}</span></button>
   </form>
   <p className="ai-chat-disclaimer">{t.hint}</p>
  </section>
 </div>;
}
