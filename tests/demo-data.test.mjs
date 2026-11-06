import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoData,createDemoRequest} from '../live/demo-data.mjs';

test('guest data is fictional, varies between sessions, and stays internally consistent',()=>{
 const a=createDemoData(()=>0),b=createDemoData(()=>0.99);
 assert.notEqual(a.profile.display_name,b.profile.display_name);
 assert.notEqual(a.balance,b.balance);
 assert.equal(a.group.members[0].name,a.profile.display_name);
 assert.equal(a.insights.approved_items,a.reports.filter(r=>r.status==='approved').reduce((n,r)=>n+r.approved_count,0));
 assert.equal(a.insights.demo_metrics.length,5);
 assert.ok(a.offers.every(o=>o.id.startsWith('demo-')));
});
test('guest data reader never performs writes and requests authentication instead',async()=>{
 const demo=createDemoData(()=>0.5);let prompts=0;
 const request=createDemoRequest(demo,()=>prompts++);
 assert.equal((await request('/insights')).insights,demo.insights);
 const {ranking}=await request('/ranking-month-tr');
 assert.equal(ranking.find(x=>x.is_me).display_name,demo.profile.display_name);
 await assert.rejects(request('/ranking-visibility',{method:'POST'}),/demo_requires_login/);
 await assert.rejects(request('/unknown'),/unknown_demo_request/);
 assert.equal(prompts,1);
});
