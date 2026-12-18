// In-memory version of the education API for signed-out visitors. Nothing is
// saved and no points are credited; it mirrors the responses of eco-edu.
export function createPreview(all){
 const modules=all.map(m=>({...m,lessons:m.lessons.filter(l=>l.published)}));
 const solved=new Set(),done=new Set(),finished=new Set();
 const lessons=modules.flatMap(m=>m.lessons.map(l=>({...l,module:m}))),questions=new Map(modules.flatMap(m=>[...m.questions,...m.lessons.flatMap(l=>l.questions)].map(q=>[q.id,q])));
 const state=m=>finished.has(m.id)?'done':m===modules[0]||finished.has(modules[modules.indexOf(m)-1].id)?'open':'locked';
 const fail=e=>{throw Error(e);};
 const pub=q=>({id:q.id,kind:q.kind,prompt:q.prompt,media_id:null,solved:solved.has(q.id),options:q.data.options,left:q.data.pairs?.map(p=>p[0]),right:q.data.pairs?.map(p=>p[1]).sort((a,b)=>a.length%3-b.length%3||a.localeCompare(b,'tr'))});
 return async(path,options={})=>{
  const b=options.body?JSON.parse(options.body):{},tail=path.split('/').pop();
  if(path==='/edu'){
   const list=modules.map(m=>{const n=m.lessons.filter(l=>done.has(l.id)).length+(finished.has(m.id)?1:0);return {id:m.id,title:m.title,summary:m.summary,icon:m.icon,cover_id:null,points:m.points,state:state(m),percent:Math.floor(100*n/(m.lessons.length+1)),earned:0,questions:m.questions.length,lessons:m.lessons.map(l=>({id:l.id,kind:l.kind,title:l.title,intro:l.intro,cover_id:null,points:l.points,done:done.has(l.id)}))};});
   const steps=lessons.length+modules.length;
   return {modules:list,stats:{modules_done:finished.size,modules_total:modules.length,articles:done.size,videos:0,tests:finished.size,points:0,seconds:0,percent:Math.floor(100*(done.size+finished.size)/steps),streak:{current:done.size?1:0,best:done.size?1:0},goal:1,today:done.size,week:[]}};
  }
  if(path.startsWith('/edu/lesson/')){const l=lessons.find(x=>x.id===tail)||fail('not_found');if(state(l.module)==='locked')fail('module_locked');const {module,questions:q,...rest}=l;return {lesson:{...rest,module_id:module.id,video_url:null,video_id:null,cover_id:null,done:done.has(l.id),questions:q.map(pub)}};}
  if(path.startsWith('/edu/test/')){const m=modules.find(x=>x.id===tail)||fail('not_found');if(state(m)==='locked')fail('module_locked');return {questions:m.questions.map(pub)};}
  if(path==='/edu/answer'){const q=questions.get(b.question_id)||fail('not_found'),solution=q.kind==='match'?q.data.pairs.map(p=>p[1]):q.data.correct,correct=JSON.stringify(solution)===JSON.stringify(b.answer);if(correct)solved.add(q.id);return {correct,solution,explanation:q.explanation};}
  if(path==='/edu/finish-lesson'){const l=lessons.find(x=>x.id===b.lesson_id)||fail('not_found');if(l.questions.some(q=>!solved.has(q.id)))fail('activity_incomplete');const first=!done.has(l.id);done.add(l.id);return {points:0,first};}
  if(path==='/edu/finish-module'){const m=modules.find(x=>x.id===b.module_id)||fail('not_found');if(!m.lessons.some(l=>done.has(l.id)))fail('article_required');if(m.questions.some(q=>!solved.has(q.id)))fail('activity_incomplete');const first=!finished.has(m.id);finished.add(m.id);const n=modules[modules.indexOf(m)+1];return {points:0,first,next:n?{id:n.id,title:n.title,icon:n.icon}:null};}
  return {ok:true};
 };
}
