import test from 'node:test';
import assert from 'node:assert/strict';
import { demoReducer, initialDemoState, SELF } from '../lib/demo-domain.ts';

const report=(id,owner=SELF)=>({id,reporterId:owner,city:'Adana',count:10,photos:['a','b','c'],ai:{status:'unavailable',predictions:[]},status:'pending',votes:[]});

test('new guest state starts with no sample reports, partners, offers or points',()=>{
 const state=initialDemoState();
 assert.deepEqual(state.reports,[]);
 assert.deepEqual(state.partners,[]);
 assert.deepEqual(state.offers,[]);
 assert.equal(state.pointsHalf,0);
});

test('a user cannot review their own report, or review twice',()=>{
 let s=demoReducer(initialDemoState(),{type:'submit',report:report('own')});
 s=demoReducer(s,{type:'vote',reportId:'own',decision:'yes'});
 assert.equal(s.reports.find(r=>r.id==='own').votes.length,0);
 s=demoReducer(s,{type:'submit',report:report('community','another-user')});
 s=demoReducer(s,{type:'vote',reportId:'community',decision:'yes'});
 s=demoReducer(s,{type:'vote',reportId:'community',decision:'yes'});
 assert.equal(s.reports.find(r=>r.id==='community').votes.length,1);
 assert.equal(s.pointsHalf,0);
});

test('moderation pays once and uses the approved count',()=>{
 let s=demoReducer(initialDemoState(),{type:'submit',report:report('own')});
 s=demoReducer(s,{type:'moderate',reportId:'own',verdict:'approved',count:8});
 assert.equal(s.pointsHalf,40);
 s=demoReducer(s,{type:'moderate',reportId:'own',verdict:'approved',count:10});
 assert.equal(s.pointsHalf,40);
});

test('review points are pending until a matching moderator decision',()=>{
 let s=demoReducer(initialDemoState(),{type:'submit',report:report('community','another-user')});
 s=demoReducer(s,{type:'vote',reportId:'community',decision:'yes'});
 assert.equal(s.pointsHalf,0);
 s=demoReducer(s,{type:'moderate',reportId:'community',verdict:'approved',count:3});
 assert.equal(s.pointsHalf,2);
 s=demoReducer(s,{type:'moderate',reportId:'community',verdict:'approved',count:3});
 assert.equal(s.pointsHalf,2);
});

test('only an approved partner can add an offer; balances and stock are checked',()=>{
 let s=initialDemoState();
 const partner={id:'p',ownerId:SELF,name:'P',city:'İzmir',status:'pending'};
 const offer={id:'o',partnerId:'p',name:'voucher',lira:100,points:1000,available:1};
 s=demoReducer(s,{type:'register-partner',partner});
 s=demoReducer(s,{type:'add-offer',offer});
 assert.equal(s.offers.some(x=>x.id==='o'),false);
 s=demoReducer(s,{type:'approve-partner',id:'p'});
 s=demoReducer(s,{type:'add-offer',offer});
 assert.equal(s.offers.some(x=>x.id==='o'),true);
 s=demoReducer(s,{type:'redeem',offerId:'o'});
 assert.equal(s.offers.find(x=>x.id==='o').available,1);
 s={...s,pointsHalf:2000};
 s=demoReducer(s,{type:'redeem',offerId:'o'});
 assert.equal(s.pointsHalf,0);
 assert.equal(s.offers.find(x=>x.id==='o').available,0);
 s=demoReducer(s,{type:'redeem',offerId:'o'});
 assert.equal(s.pointsHalf,0);
});
