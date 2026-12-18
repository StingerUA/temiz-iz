import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoData,createDemoRequest} from '../live/demo-data.mjs';

test('guest state contains no invented identity, activity, group or marketplace products',()=>{
 const guest=createDemoData();
 assert.equal(guest.profile.display_name,'');
 assert.equal(guest.profile.city,'');
 assert.equal(guest.balance,0);
 assert.deepEqual(guest.reports,[]);
 assert.equal(guest.group,null);
 assert.deepEqual(guest.offers,[]);
 assert.deepEqual(guest.insights.demo_metrics,[0,0,0,0,0]);
 assert.equal(guest.insights.approved_reports,0);
 assert.equal(guest.insights.approved_items,0);
 assert.equal(guest.insights.review_count,0);
 for(const period of Object.values(guest.insights.periods))assert.deepEqual(period,{items:0,reports:0,earned_halfpoints:0,reviews:0});
});
test('guest reads show zero statistics and empty rankings; writes require authentication',async()=>{
 const guest=createDemoData();let prompts=0;
 const request=createDemoRequest(guest,()=>prompts++);
 assert.equal((await request('/insights')).insights.approved_items,0);
 for(const path of ['/ranking-week-world','/ranking-week-tr','/ranking-month-world','/ranking-month-tr'])assert.deepEqual((await request(path)).ranking,[]);
 await assert.rejects(request('/ranking-visibility',{method:'POST'}),/demo_requires_login/);
 await assert.rejects(request('/unknown'),/unknown_demo_request/);
 assert.equal(prompts,1);
});
