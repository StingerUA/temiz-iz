import test from 'node:test';import assert from 'node:assert/strict';
import {educationServer,id} from './education-server.mjs';
import {content} from '../education/build.mjs';
import {createGateway} from '../live/gateway.mjs';
import {createPreview} from '../live/education/preview.mjs';
const key=q=>q.kind==='match'?q.data.pairs.map(p=>p[1]):q.data.correct;
const mods=content(),answers=new Map(mods.flatMap(m=>[...m.questions,...m.lessons.flatMap(l=>l.questions)]).map(q=>[q.id,key(q)]));
async function solve(s,n,questions){for(const q of questions){const r=await s.call(n,'/answer',{question_id:q.id,answer:answers.get(q.id)});assert.equal(r.body.correct,true,q.prompt);}}
async function lesson(s,n,l){const r=await s.call(n,'/lesson/'+l.id);assert.equal(r.status,200);await solve(s,n,r.body.lesson.questions);await s.waited();return s.call(n,'/finish-lesson',{lesson_id:l.id});}
const balance=async(s,n)=>Number((await s.db.query(`select coalesce(sum(halfpoints),0) v from eco_ledger where user_id='${id(n)}'`)).rows[0].v)/2;

test('starter content has ten modules in the requested order, two articles each and a test',()=>{
 assert.deepEqual(mods.map(m=>m.title),['Çevresel Sorunlara İlişkin Farkındalık','Çevresel Etkileri Anlama ve Bilgi','Çevresel Sorumluluk ve Korumaya Yönelik Tutum','Günlük Yaşamda Çevre Dostu Davranış','Çevresel Katılım ve Eyleme Geçme','Biyoçeşitlilik ve Ekosistemlerin Korunması','Atık Yönetimi ve Döngüsel Ekonomi','Yenilenebilir Enerji ve Sürdürülebilirlik','Su Kaynaklarının Korunması','Sürdürülebilir Şehirler ve Geleceğin Çevresi']);
 for(const m of mods){const a=m.lessons.filter(l=>l.kind==='article');assert.equal(a.length,2);assert.equal(m.questions.length,5);assert.equal(m.lessons.filter(l=>l.kind==='video').length,1);
  for(const l of a){assert.equal(l.questions.length,2,l.title);for(const t of ['h','info','example','summary','source'])assert.ok(l.blocks.some(b=>b.t===t),l.title+' '+t);}}
 assert.deepEqual([...new Set(mods.flatMap(m=>[...m.questions,...m.lessons.flatMap(l=>l.questions)]).map(q=>q.kind))].sort(),['choice','image','match','scenario','tf']);
});
test('a learner can finish the whole path; each credit is paid once',async()=>{
 const s=await educationServer();
 let o=(await s.call(1,'/')).body;
 assert.deepEqual(o.modules.map(m=>m.state),['open',...Array(9).fill('locked')]);
 for(let i=0;i<10;i++){
  const m=(await s.call(1,'/')).body.modules[i];assert.equal(m.state,'open');
  for(const l of m.lessons){const r=await lesson(s,1,l);assert.deepEqual(r.body,{points:20,first:true});}
  await solve(s,1,(await s.call(1,'/test/'+m.id)).body.questions);
  const end=await s.call(1,'/finish-module',{module_id:m.id});assert.equal(end.body.points,20);assert.equal(end.body.next?.title,mods[i+1]?.title);
 }
 o=(await s.call(1,'/')).body;
 assert.equal(o.stats.percent,100);assert.equal(o.stats.modules_done,10);assert.equal(Number(o.stats.points),600);assert.equal(o.stats.articles,20);assert.equal(o.stats.streak.current,1);assert.equal(o.stats.today,20);assert.equal(o.stats.week.length,7);
 assert.equal(await balance(s,1),600);
 const again=await lesson(s,1,o.modules[0].lessons[0]);assert.deepEqual(again.body,{points:0,first:false});
 assert.equal((await s.call(1,'/finish-module',{module_id:o.modules[0].id})).body.points,0);
 assert.equal(await balance(s,1),600);
});
test('locks, answers and shortcuts are enforced by the server',async()=>{
 const s=await educationServer(),m=mods[0],a=m.lessons[0],later=mods[1].lessons[0];
 assert.equal((await s.call(1,'/lesson/'+later.id)).body.error,'module_locked');
 assert.equal((await s.call(1,'/answer',{question_id:later.questions[0].id,answer:0})).body.error,'module_locked');
 const open=(await s.call(1,'/lesson/'+a.id)).body.lesson;
 assert.doesNotMatch(JSON.stringify(open.questions),/"correct"|"pairs"|explanation/,'solutions must not reach the browser early');
 assert.equal((await s.call(1,'/finish-lesson',{lesson_id:a.id})).body.error,'too_fast');
 await s.waited();assert.equal((await s.call(1,'/finish-lesson',{lesson_id:a.id})).body.error,'activity_incomplete');
 const wrong=await s.call(1,'/answer',{question_id:a.questions[0].id,answer:!answers.get(a.questions[0].id)});
 assert.equal(wrong.body.correct,false);assert.ok(wrong.body.explanation);
 assert.equal((await s.call(1,'/finish-module',{module_id:m.id})).body.error,'article_required');
 await lesson(s,1,a);assert.equal((await s.call(1,'/finish-module',{module_id:m.id})).body.error,'activity_incomplete');
 assert.equal((await s.call(3,'/')).body.error,'profile_required');assert.equal((await s.call('','/')).status,401);
});
test('a published video becomes part of finishing the module',async()=>{
 const s=await educationServer(),m=mods[0],v=m.lessons.find(l=>l.kind==='video');
 assert.equal((await s.call(2,'/admin/save',{kind:'lesson',row:{id:v.id,published:true}})).body.error,'video_missing');
 assert.equal((await s.call(2,'/admin/save',{kind:'lesson',row:{id:v.id,published:true,video_url:'https://youtu.be/abcdefghijk?t=3'}})).status,200);
 await lesson(s,1,m.lessons[0]);await solve(s,1,m.questions);
 assert.equal((await s.call(1,'/finish-module',{module_id:m.id})).body.error,'video_required');
 assert.equal((await s.call(1,'/lesson/'+v.id)).body.lesson.video_url,'https://www.youtube.com/watch?v=abcdefghijk');
 await s.waited();assert.equal((await s.call(1,'/finish-lesson',{lesson_id:v.id})).body.points,10);
 assert.equal((await s.call(1,'/finish-module',{module_id:m.id})).status,200);
});
test('administrator manages everything, ordinary users nothing',async()=>{
 const s=await educationServer();
 for(const [p,b] of [['/admin',undefined],['/admin/save',{kind:'module',row:{title:'x'}}],['/admin/order',{kind:'module',ids:[]}],['/admin/delete',{kind:'module',id:mods[0].id}],['/admin/media',new FormData()]])assert.equal((await s.call(1,p,b)).status,403,p);
 const module=(await s.call(2,'/admin/save',{kind:'module',row:{title:'Yeni modül',summary:'Deneme',icon:'water',published:true}})).body.id;
 assert.ok(module);assert.equal((await s.call(1,'/')).body.modules.length,11);
 await s.call(2,'/admin/save',{kind:'module',row:{id:module,active:false}});assert.equal((await s.call(1,'/')).body.modules.length,10);
 const form=new FormData();form.set('media',new File([new Uint8Array([137,80,78,71,13,10,26,10,1,2,3])],'a.png',{type:'image/png'}));
 const media=(await s.call(2,'/admin/media',form)).body.id;assert.ok(media);
 const got=await s.handle(new Request('https://example.supabase.co/functions/v1/eco-edu/edu/media/'+media,{headers:{Authorization:'Bearer user1',Range:'bytes=8-10'}}));
 assert.equal(got.status,206);assert.deepEqual([...new Uint8Array(await got.arrayBuffer())],[1,2,3]);assert.equal(got.headers.get('Content-Range'),'bytes 8-10/11');
 const article=(await s.call(2,'/admin/save',{kind:'lesson',row:{module_id:module,kind:'article',title:'Yazı',intro:'Giriş',blocks:[{t:'p',x:'Metin'},{t:'img',media,x:'Alt yazı'}],published:true}})).body.id;
 const question=(await s.call(2,'/admin/save',{kind:'question',row:{module_id:module,lesson_id:article,kind:'choice',prompt:'Soru?',data:{options:[{text:'a'},{text:'b'}],correct:1},explanation:'Çünkü'}})).body.id;
 await s.call(2,'/admin/save',{kind:'question',row:{id:question,explanation:'Yeni açıklama'}});
 const tree=(await s.call(2,'/admin')).body.modules.find(x=>x.id===module);assert.equal(tree.questions[0].explanation,'Yeni açıklama');assert.equal(tree.lessons[0].blocks.length,2);
 const ids=(await s.call(2,'/admin')).body.modules.map(x=>x.id).reverse();await s.call(2,'/admin/order',{kind:'module',ids});
 assert.deepEqual((await s.call(2,'/admin')).body.modules.map(x=>x.id),ids);
 assert.equal((await s.call(2,'/admin/save',{kind:'lesson',row:{module_id:module,kind:'video',title:'v',video_url:'http://x.com/a.mp4'}})).status,400);
 assert.equal((await s.call(2,'/admin/save',{kind:'question',row:{module_id:module,kind:'match',prompt:'m',data:{pairs:[['a','x'],['b','x']]}}})).status,400);
 await s.call(2,'/admin/delete',{kind:'module',id:module});assert.equal((await s.call(2,'/admin')).body.modules.length,10);
});
test('starter content is loaded once, by an administrator only',async()=>{
 const s=await educationServer({seed:false}),modules=content();
 assert.equal((await s.call(1,'/admin/seed',{modules})).status,403);assert.equal((await s.call(1,'/')).body.modules.length,0);
 assert.equal((await s.call(2,'/admin/seed',{modules})).body.loaded,true);assert.equal((await s.call(2,'/admin/seed',{modules})).body.loaded,false);
 const tree=(await s.call(2,'/admin')).body.modules;assert.equal(tree.length,10);assert.equal(tree.flatMap(m=>m.questions).length,90);
});
test('time, goal and streak come from the server clock',async()=>{
 const s=await educationServer();
 for(let i=0;i<5;i++)await s.call(1,'/ping',{seconds:60});
 assert.ok((await s.call(1,'/')).body.stats.seconds<=35);
 await s.call(1,'/goal',{goal:3});assert.equal((await s.call(1,'/')).body.stats.goal,3);assert.equal((await s.call(1,'/goal',{goal:9})).status,400);
 await s.db.exec(`insert into eco_edu_days(user_id,day,lessons) select '${id(1)}',eco_edu_today()-n,1 from unnest(array[1,2,3,6,7]) n`);
 assert.deepEqual((await s.call(1,'/')).body.stats.streak,{best:3,current:3});
});
test('education tables and functions are closed to browser roles',async()=>{
 const s=await educationServer();
 const r=await s.db.query(`select (select count(*) from pg_class where relname like 'eco_edu_%' and relkind='r' and not relrowsecurity) open_tables,
  (select count(*) from pg_proc where proname like 'eco_edu_%' and (has_function_privilege('anon',oid,'execute') or has_function_privilege('authenticated',oid,'execute'))) open_functions`);
 assert.deepEqual(r.rows[0],{open_tables:0,open_functions:0});
});
test('gateway sends education calls to their own function and passes byte ranges',async()=>{
 let seen;const gate=createGateway({SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_x'},async(u,o)=>{seen={u:String(u),range:o.headers.get('Range')};return new Response('x',{status:206,headers:{'Content-Type':'video/mp4','Content-Range':'bytes 0-0/9'}});});
 const r=await gate(new Request('https://app.test/api/app/edu/media/'+id(5),{headers:{Cookie:'__Host-ti_access=t',Range:'bytes=0-0'}}));
 assert.equal(seen.u,'https://example.supabase.co/functions/v1/eco-edu/edu/media/'+id(5));assert.equal(seen.range,'bytes=0-0');assert.equal(r.status,206);assert.equal(r.headers.get('Content-Range'),'bytes 0-0/9');
});
test('signed-out preview opens only the first module and never claims points',async()=>{
 const p=createPreview(mods.map(m=>({...m,lessons:m.lessons.filter(l=>l.published)}))),post=(u,b)=>p(u,{method:'POST',body:JSON.stringify(b)});
 const o=await p('/edu');assert.equal(o.modules[0].state,'open');
 await assert.rejects(()=>p('/edu/lesson/'+mods[1].lessons[0].id),/module_locked/);
 const l=(await p('/edu/lesson/'+mods[0].lessons[0].id)).lesson;assert.equal(l.questions[0].data,undefined);
 for(const q of l.questions)assert.equal((await post('/edu/answer',{question_id:q.id,answer:answers.get(q.id)})).correct,true);
 assert.equal((await post('/edu/finish-lesson',{lesson_id:l.id})).points,0);
});
