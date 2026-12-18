// Guest state is intentionally neutral: no sample identity or invented activity.
export function createDemoData(){
 const emptyPeriod={items:0,reports:0,earned_halfpoints:0,reviews:0};
 const profile={user_id:'',display_name:'',city:'',is_admin:false,bio:'',has_avatar:false};
 const insights={demo_metrics:[0,0,0,0,0],opted_in:false,country:'TR',streak_days:0,best_streak_days:0,approved_reports:0,approved_items:0,review_count:0,periods:{day:{...emptyPeriod},week:{...emptyPeriod},month:{...emptyPeriod}}};
 return {profile,balance:0,reports:[],insights,group:null,offers:[]};
}
export function createDemoRequest(demo,onRequireAuth){
 return async(path,options={})=>{
  if((options.method||'GET').toUpperCase()!=='GET'){onRequireAuth();throw Error('demo_requires_login');}
  if(path==='/insights')return {insights:demo.insights};
  if(/^\/ranking-(week|month)-(world|tr)$/.test(path))return {ranking:[]};
  throw Error('unknown_demo_request');
 };
}
