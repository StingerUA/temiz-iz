import {useState} from 'react';
import {Check,X} from 'lucide-react';
import {media,send,type Answer,type Graded,type Question,type Request} from './types';
import type {Copy} from './copy';

/** One question at a time; missed questions return at the end until solved. */
export function Quiz({questions,request,t,onProgress,onDone}:{questions:Question[];request:Request;t:Copy;onProgress:(share:number)=>void;onDone:()=>void}){
 const [queue,setQueue]=useState(()=>questions.map(q=>q.id)),[answer,setAnswer]=useState<Answer|null>(null),[pairs,setPairs]=useState<Record<number,string>>({});
 const [result,setResult]=useState<Graded|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const q=questions.find(x=>x.id===queue[0]);
 if(!q)return null;
 const left=q.left||[],matched=left.map((_,i)=>pairs[i]||''),value:Answer|null=q.kind==='match'?(matched.every(Boolean)?matched:null):answer;
 async function check(){if(value===null||!q)return;setBusy(true);setError('');
  try{const r=await send(request,'/answer',{question_id:q.id,answer:value}) as unknown as Graded;setResult(r);if(r.correct)onProgress((questions.length-queue.length+1)/questions.length);}
  catch{setError(t.error);}finally{setBusy(false);}
 }
 function next(){const rest=queue.slice(1),now=result?.correct?rest:[...rest,queue[0]];setAnswer(null);setPairs({});setResult(null);if(now.length)setQueue(now);else onDone();}
 const mark=(i:Answer)=>result?(result.solution===i?' right':answer===i?' wrong':' faded'):answer===i?' picked':'';
 const solution=result&&!result.correct?(q.kind==='tf'?(result.solution?t.yes:t.no):q.kind==='match'?left.map((l,i)=>l+' → '+(result.solution as string[])[i]).join(' · '):q.options?.[result.solution as number]?.text):'';
 return <div className="edu-quiz" key={q.id+queue.length}>
  <div className="edu-quiz-body">
   <span className="edu-tag">{t[q.kind]}</span><h2>{q.prompt}</h2>
   {q.media_id&&<img className="edu-quiz-image" src={media(q.media_id)} alt=""/>}
   {q.kind==='match'?<><p className="edu-hint">{t.pick}</p><div className="edu-match">{left.map((l,i)=><label key={l} className={result?((result.solution as string[])[i]===pairs[i]?'right':'wrong'):''}><span>{l}</span><select value={pairs[i]||''} disabled={!!result} onChange={e=>setPairs(p=>({...p,[i]:e.target.value}))}><option value="" disabled>{t.choose}</option>{(q.right||[]).map(r=><option key={r} value={r}>{r}</option>)}</select></label>)}</div></>
   :<div className={'edu-options '+(q.kind==='image'?'pictures':'')} role="group" aria-label={q.prompt}>{(q.kind==='tf'?[{text:t.yes,v:true},{text:t.no,v:false}]:(q.options||[]).map((o,v)=>({...o,v}))).map(o=><button type="button" key={String(o.v)} className={'edu-option'+mark(o.v)} aria-pressed={answer===o.v} disabled={!!result} onClick={()=>setAnswer(o.v)}>{'icon' in o&&o.icon&&<span className="edu-option-icon" aria-hidden="true">{o.icon}</span>}<span>{o.text}</span></button>)}</div>}
  </div>
  <div className={'edu-feedback '+(result?(result.correct?'good':'bad'):'')} role="status">
   {result&&<div className="edu-feedback-text"><strong>{result.correct?<Check size={22}/>:<X size={22}/>}{result.correct?t.right:t.wrong+(solution?': '+solution:'')}</strong><p>{result.explanation}</p></div>}
   {error&&<p className="edu-error">{error}</p>}
   {result?<button type="button" autoFocus className="edu-button" onClick={next}>{t.next}</button>:<button type="button" className="edu-button" disabled={value===null||busy} onClick={()=>void check()}>{t.check}</button>}
  </div>
 </div>;
}
