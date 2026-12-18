// Builds the starter content from *.txt into (1) the compressed seed bundled
// with the eco-edu Edge Function and (2) the JSON used by the signed-out preview. Run: node education/build.mjs
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const here=new URL('./',import.meta.url);
const uid=s=>{const h=createHash('sha256').update('yula-edu:'+s).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;};
const split=(s,c)=>s.split(c).map(x=>x.trim());
export function parse(text){
 const modules=[];let m,l,test;
 text.split('\n').forEach((line,n)=>{
  if(!line.trim())return;
  const bad=why=>{throw Error(`line ${n+1}: ${why}: ${line.slice(0,60)}`);};
  if(line==='### TEST'){l=null;test=true;return;}
  if(line.startsWith('## ')){test=false;l={id:uid(m.key+'/a'+m.lessons.length),kind:'article',title:line.slice(3),intro:'',blocks:[],points:20,published:true,questions:[]};m.lessons.push(l);return;}
  if(line.startsWith('# ')){const [key,title,summary]=split(line.slice(2),'|');m={key,id:uid(key),icon:key,title,summary,points:20,lessons:[],questions:[]};modules.push(m);l=null;test=false;return;}
  const k=line[0],x=line.slice(2).trim();
  if(k==='V'){const [title,intro]=split(x,'|');m.video={id:uid(m.key+'/v'),kind:'video',title,intro,blocks:[],points:10,published:false,questions:[]};return;}
  if(k==='?'){
   const [kind,prompt,opts,explanation]=split(x,' | ');if(!explanation)bad('question');
   let data;
   if(kind==='tf'){if(!['doğru','yanlış'].includes(opts))bad('tf');data={correct:opts==='doğru'};}
   else if(kind==='match')data={pairs:split(opts,';').map(p=>{const q=split(p,'=');if(q.length!==2)bad('pair');return q;})};
   else {const o=split(opts,';'),c=o.findIndex(v=>v.startsWith('*'));if(c<0||o.filter(v=>v.startsWith('*')).length!==1||o.length<2)bad('options');
    data={options:o.map(v=>{v=v.replace(/^\*/,'');if(kind!=='image')return {text:v};const i=v.indexOf(' ');return {icon:v.slice(0,i),text:v.slice(i+1)};}),correct:c};}
   const list=test?m.questions:l.questions;list.push({id:uid(`${m.key}/${test?'t':'a'+(m.lessons.length-1)}/q${list.length}`),kind,prompt,data,explanation});return;
  }
  if(k==='>'){l.intro=x;return;}
  if(k==='*')return l.blocks.push({t:'list',items:split(x,' ; ')});
  if(k==='='){const [title,rows]=split(x,'|');return l.blocks.push({t:'chart',x:title,items:split(rows,' ; ').map(r=>{const [a,b]=split(r,':');return [a,Number(b.replace(',','.'))];})});}
  const t={h:'h',p:'p','!':'info','~':'example','+':'summary','@':'source'}[k];if(!t)bad('unknown');
  l.blocks.push({t,x});
 });
 for(const x of modules){if(x.video)x.lessons.push(x.video);delete x.video;}
 return modules;
}
// extra.txt holds the in-depth sections, placed before each article's closing example.
export function content(){
 const modules=[1,2].flatMap(n=>parse(readFileSync(new URL(`content-${n}.txt`,here),'utf8')));
 const articles=new Map(modules.flatMap(m=>m.lessons.filter(l=>l.kind==='article')).map(l=>[l.title,l]));let l;const added=new Map();
 for(const line of readFileSync(new URL('extra.txt',here),'utf8').split('\n').filter(Boolean)){
  if(line.startsWith('## ')){l=articles.get(line.slice(3));if(!l)throw Error('unknown article '+line);added.set(l,[]);continue;}
  if(!'hp'.includes(line[0]))throw Error('extra '+line);added.get(l).push({t:line[0],x:line.slice(2).trim()});
 }
 for(const [l,b] of added)l.blocks.splice(l.blocks.findIndex(x=>x.t==='example'),0,...b);
 if(added.size!==articles.size)throw Error('every article needs an in-depth part');
 return modules;
}
if(process.argv[1]===new URL(import.meta.url).pathname){
 const m=content();
 writeFileSync(new URL('../live/education/content.json',here),JSON.stringify(m));
 console.log(m.length,'modules',m.flatMap(x=>x.lessons).length,'lessons',m.flatMap(x=>[...x.questions,...x.lessons.flatMap(l=>l.questions)]).length,'questions');
}
