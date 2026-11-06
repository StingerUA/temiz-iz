// Local browser QA only. This module is never included in the published Worker.
export function createPreviewFixtures(mode='true'){
 const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
 let group=null,personal=20,vouchers=[],stock=5,visible=false;
 const photo=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAIAAADZF8uwAAAAF0lEQVR4nGO0mRbAQAgwEVQxqmgAFAEAC0oBOge4cGoAAAAASUVORK5CYII=','base64');
 const product=()=>({id:id(3),title:'TEMİZ Termos',description:'Yeniden kullanılabilir çelik termos.',value_kurus:10000,price_halfpoints:4,available:stock,terms:'İşletmeden kupon koduyla teslim alınır.',has_image:true,partner:{name:'Yeşil Dükkan',city:'Adana'}});
 return async(req,res)=>{
  if(!req.url?.startsWith('/api/'))return false;
  if(mode==='guest'){res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');if(req.url==='/api/assistant-status'){res.end('{"available":false}');return true;}if(req.url==='/api/auth/providers'){res.end('{"google":false}');return true;}res.statusCode=401;res.end('{"error":"not_signed_in"}');return true;}
  let body='';for await(const chunk of req)body+=chunk;const data=body?JSON.parse(body):{};
  const member=String(req.headers.cookie||'').includes('temiz_qa_member=true');
  const team=group?{...group,is_owner:!member,invite_code:member?null:id(8)}:null;
  const values={
   '/api/auth/session':{authenticated:true},
   '/api/app/me':{profile:{user_id:id(member?2:1),display_name:member?'QA Üye':'QA Yönetici',city:'Adana',is_admin:false},balance_halfpoints:personal},
   '/api/app/my-reports':{reports:[]},'/api/app/review-queue':{reports:[]},'/api/app/offers':{offers:stock>0?[product()]:[]},
   '/api/app/my-partner':{partner:null},'/api/app/my-offers':{offers:[]},'/api/app/my-vouchers':{vouchers},
   '/api/app/invite':{code:id(7),invited:0,rewarded:0},'/api/app/group':{group:team},'/api/app/notifications':{notifications:[]},
   '/api/app/insights':{insights:{opted_in:visible,country:'TR',streak_days:2,best_streak_days:3,approved_reports:3,approved_items:12,review_count:5,periods:{day:{items:5,reports:1,earned_halfpoints:25,reviews:1},week:{items:12,reports:3,earned_halfpoints:60,reviews:5},month:{items:12,reports:3,earned_halfpoints:60,reviews:5}}}},
   '/api/assistant':{answer:'Plastik şişeyi boşaltıp yerel geri dönüşüm kurallarına göre ayırabilirsin.'},
   '/api/assistant-status':{available:true},
  };
  let result=values[req.url],status=200;
  if(req.url==='/api/assistant'&&data.mode==='image')result={image:photo.toString('base64')};
  if(req.url==='/api/app/ranking-visibility'){visible=data.visible;result={visible};}
  if(/^\/api\/app\/ranking-(week|month)-(world|tr)$/.test(req.url))result={ranking:visible?[{place:1,display_name:'QA Yönetici',city:'Adana',score_halfpoints:60,is_me:true}]:[]};
  if(req.url.startsWith('/api/app/offer-photo/')){res.setHeader('Content-Type','image/png');res.end(photo);return true;}
  if(req.url==='/api/app/group-create'){
   group={id:id(5),name:data.name,is_owner:true,invite_code:id(8),balance_halfpoints:10,members:[{name:'QA Yönetici',city:'Adana',is_owner:true},{name:'QA Üye',city:'Adana',is_owner:false}],activity:[{id:id(20),kind:'cleanup',halfpoints:10,name:'QA Üye',created_at:new Date().toISOString()}]};result={group_id:group.id};status=201;
  }
  if(['/api/app/issue-voucher','/api/app/issue-group-voucher'].includes(req.url)){
   const shared=req.url.endsWith('issue-group-voucher');
   if(shared&&member){status=403;result={error:'forbidden'};}
   else if((shared?group?.balance_halfpoints:personal)<4){status=400;result={error:'insufficient_points'};}
   else {if(shared)group.balance_halfpoints-=4;else personal-=4;stock--;const v={id:id(30+vouchers.length),status:'issued',funding_group_id:shared?group.id:null,offer:product()};vouchers=[v,...vouchers];result={voucher_id:v.id,code:'a'.repeat(32)};}
  }
  if(req.url.startsWith('/api/app/voucher-code/'))result={code:'a'.repeat(32)};
  if(result===undefined){status=404;result={error:'not_found'};}
  res.statusCode=status;res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(result));return true;
 };
}
