// Synthetic data is generated in memory and never sent to the application API.
export function createDemoData(random=Math.random){
 const pick=a=>a[Math.floor(random()*a.length)%a.length];
 const name=pick(['Deniz Yılmaz','Ece Kaya','Mert Demir','Elif Arslan','Can Aydın','Zeynep Koç']);
 const items=20+Math.floor(random()*41),balance=90+Math.floor(random()*160);
 const profile={user_id:'demo-preview',display_name:name,city:'Adana',is_admin:false,bio:'Doğa için küçük adımlar 🌱',has_avatar:false};
 const reports=[{id:'demo-1',city:'Adana',claimed_count:items-8,approved_count:items-8,status:'approved',ai_status:'complete'},{id:'demo-2',city:'Adana',claimed_count:8,approved_count:8,status:'approved',ai_status:'complete'},{id:'demo-3',city:'Adana',claimed_count:6,status:'pending',ai_status:'pending'}];
 const insights={demo_metrics:[+(items*.32).toFixed(1),+(items*.02).toFixed(1),+(items*.29).toFixed(1),+(items*.18).toFixed(1),+(items*.48).toFixed(1)],opted_in:true,country:'TR',streak_days:2,best_streak_days:3,approved_reports:2,approved_items:items,review_count:5,periods:{day:{items:8,reports:1,earned_halfpoints:16,reviews:1},week:{items, reports:2,earned_halfpoints:items*2,reviews:3},month:{items,reports:2,earned_halfpoints:items*2,reviews:5}}};
 const group={id:'demo-group',name:'Yeşil Gelecek Ekibi',is_owner:false,invite_code:null,balance_halfpoints:Math.round(balance*3),members:[{name,city:'Adana',is_owner:false},{name:'Derya Çelik',city:'Adana',is_owner:true},{name:'Ali Yıldız',city:'Adana',is_owner:false}],activity:[{id:'demo-activity',kind:'cleanup',halfpoints:16,created_at:new Date().toISOString(),name}]};
 const offers=[{id:'demo-bottle',title:'Yeniden Kullanılabilir Matara',description:'Günlük kullanım için tekrar doldurulabilir matara.',value_kurus:25000,price_halfpoints:120,available:12,terms:'Örnek ürün · gerçek sipariş değildir.',demoIcon:'💧',partner:{name:'Yeşil Dükkan',city:'Adana'}},{id:'demo-bag',title:'Bez Alışveriş Çantası',description:'Tek kullanımlık poşetlere alternatif.',value_kurus:15000,price_halfpoints:80,available:8,terms:'Örnek ürün · gerçek sipariş değildir.',demoIcon:'🛍️',partner:{name:'Doğa Atölyesi',city:'İzmir'}},{id:'demo-tree',title:'Fidan Desteği',description:'Daha yeşil bir gelecek için örnek destek.',value_kurus:20000,price_halfpoints:100,available:20,terms:'Örnek ürün · gerçek sipariş değildir.',demoIcon:'🌱',partner:{name:'Yeşil Gelecek',city:'İstanbul'}}];
 return {profile,balance,reports,insights,group,offers};
}
export function createDemoRequest(demo,onRequireAuth){
 return async(path,options={})=>{
  if((options.method||'GET').toUpperCase()!=='GET'){onRequireAuth();throw Error('demo_requires_login');}
  if(path==='/insights')return {insights:demo.insights};
  if(/^\/ranking-(week|month)-(world|tr)$/.test(path)){
   const month=path.includes('-month-'),factor=month?3:1;
   return {ranking:[{place:1,display_name:'Selin Yıldız',city:'İzmir',score_halfpoints:240*factor,is_me:false},{place:2,display_name:demo.profile.display_name,city:demo.profile.city,score_halfpoints:demo.insights.periods.week.earned_halfpoints*factor,is_me:true},{place:3,display_name:'Arda Deniz',city:'Ankara',score_halfpoints:35*factor,is_me:false}]};
  }
  throw Error('unknown_demo_request');
 };
}
