import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {UsersRound,UserPlus,Copy,LogOut,Trophy,ShieldCheck} from 'lucide-react';

type Lang='tr'|'ru'|'en';
export type GroupInfo={id:string;name:string;city:string;role:'admin'|'member';join_code:string|null;balance_halfpoints:number;members:{user_id:string;name:string;role:string}[]};
type ReferralInfo={code:string|null;invited:number;rewarded:number};
type Request=(path:string,options?:RequestInit)=>Promise<Record<string,unknown>>;
const strings={
 tr:{title:'Gruplar ve arkadaşlar',subtitle:'Ekip olarak çevreyi temizleyin, puanları birlikte biriktirin.',groups:'Ekibim',create:'Grup oluştur',name:'Grup adı',city:'Şehir',join:'Gruba katıl',joinHint:'Grup yöneticisinin verdiği davet kodunu gir.',code:'Grup davet kodu',member:'Üye',admin:'Yönetici',members:'Üyeler',balance:'Grup puanları',copy:'Kopyala',leave:'Gruptan ayrıl',onlyAdmin:'Sadece grup yöneticisi ortak puanları harcayabilir.',noDouble:'Gruba katıldıktan sonra onaylanan temizlik puanları kişisel hesabın yerine grup hesabına aktarılır.',invite:'Arkadaşını davet et',inviteHint:'Davet ettiğin arkadaş ilk temizliğini tamamlayıp onay aldıktan sonra 1 TEMİZ puanı kazanırsın.',yourCode:'Davet kodun',link:'Davet bağlantısı',useCode:'Davet kodunu kullan',invited:'Davet edildi',rewarded:'Ödül kazandıran',done:'İşlem tamamlandı.',error:'İşlem başarısız oldu. Bilgileri kontrol edip yeniden dene.',already:'Her hesap aynı anda yalnızca bir grupta olabilir.',codeError:'Bu kod kullanılamıyor.',leaveOwner:'Grup yöneticisi gruptan ayrılamaz.'},
 ru:{title:'Группы и друзья',subtitle:'Собирайте отходы командой и зарабатывайте общие баллы.',groups:'Моя группа',create:'Создать группу',name:'Название группы',city:'Город',join:'Вступить в группу',joinHint:'Введите пригласительный код, полученный у администратора.',code:'Код приглашения в группу',member:'Участник',admin:'Администратор',members:'Участники',balance:'Баланс группы',copy:'Копировать',leave:'Выйти из группы',onlyAdmin:'Только администратор может тратить общие баллы.',noDouble:'За одобренные уборки после вступления баллы переводятся на счёт группы вместо личного счёта.',invite:'Пригласи друга и заработай',inviteHint:'Получите 1 балл TEMİZ после первой одобренной уборки приглашённого друга.',yourCode:'Ваш реферальный код',link:'Ссылка для приглашения',useCode:'Применить код друга',invited:'Приглашено',rewarded:'Принесли награду',done:'Операция выполнена.',error:'Не удалось выполнить действие. Проверьте данные и попробуйте снова.',already:'Можно состоять только в одной группе.',codeError:'Неверный или недоступный код.',leaveOwner:'Администратор не может выйти из своей группы.'},
 en:{title:'Groups and friends',subtitle:'Clean together and earn points as a team.',groups:'My group',create:'Create a group',name:'Group name',city:'City',join:'Join a group',joinHint:'Enter the invitation code supplied by a group administrator.',code:'Group invitation code',member:'Member',admin:'Administrator',members:'Members',balance:'Group points',copy:'Copy',leave:'Leave group',onlyAdmin:'Only group administrators can spend shared points.',noDouble:'Once you join, approved cleanup earnings go to your group instead of your personal balance.',invite:'Invite a friend and earn',inviteHint:'Earn 1 TEMİZ point when your invited friend completes their first approved cleanup.',yourCode:'Your referral code',link:'Invite link',useCode:'Apply referral code',invited:'Invited',rewarded:'Rewarded',done:'Completed.',error:'Could not complete the action. Check the details and try again.',already:'An account can only belong to one group.',codeError:'Invalid or unavailable code.',leaveOwner:'An administrator cannot leave their group.'}
} as const;
const makePost=(request:Request,path:string,data:object={})=>request(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
const format=(points:number,lang:Lang)=>new Intl.NumberFormat(lang==='tr'?'tr-TR':lang==='ru'?'ru-RU':'en-US',{maximumFractionDigits:1}).format(points/2);

export function Community({lang,city,request,onGroupChange}:{lang:Lang;city:string;request:Request;onGroupChange?:(group:GroupInfo|null)=>void}) {
 const t=strings[lang];
 const [group,setGroup]=useState<GroupInfo|null>(null),[referral,setReferral]=useState<ReferralInfo|null>(null);
 const [name,setName]=useState(''),[joinCode,setJoinCode]=useState(''),[referralCode,setReferralCode]=useState(()=>new URLSearchParams(window.location.search).get('ref')||'');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[loading,setLoading]=useState(true);
 const refresh=useCallback(async()=>{
  const results=await Promise.allSettled([request('/group'),request('/referral')]);
  const first=results[0],second=results[1];
  if(first.status==='fulfilled'){const updated=first.value.group as GroupInfo|null;setGroup(updated);onGroupChange?.(updated);}
  if(second.status==='fulfilled')setReferral(second.value as unknown as ReferralInfo);
  if(first.status==='rejected'||second.status==='rejected')setMessage(strings[lang].error);
  setLoading(false);
 },[request,onGroupChange,lang]);
 useEffect(()=>{void refresh();},[refresh]);
 async function act(action:()=>Promise<unknown>){
  setBusy(true);setMessage('');
  try{await action();await refresh();setMessage(t.done);}
  catch(e){const code=e instanceof Error?e.message:'';setMessage(code==='already_in_group'?t.already:code==='invalid_group_code'||code==='invalid_referral_code'||code==='referral_unavailable'?t.codeError:code==='group_admin_cannot_leave'?t.leaveOwner:t.error);}
  finally{setBusy(false);}
 }
 const link=referral?.code?new URL(window.location.pathname+'?ref='+referral.code,window.location.origin).href:'';
 const copy=(text:string)=>{void navigator.clipboard?.writeText(text).then(()=>setMessage(t.done)).catch(()=>setMessage(t.error));};
 return <div className="community-page"><div className="page-heading"><h1>{t.title}</h1><p>{t.subtitle}</p></div>
  {loading?<p>…</p>:null}
  <div className="community-grid"><section className="community-panel"><h2><UsersRound size={21}/>{t.groups}</h2>
   {group?<><div className="community-group-head"><div><strong>{group.name}</strong><span>{group.city} · {group.role==='admin'?t.admin:t.member}</span></div><Trophy size={27}/></div>
    <div className="community-balance"><span>{t.balance}</span><strong>{format(group.balance_halfpoints,lang)} TEMİZ</strong></div>
    <p className="field-hint">{t.noDouble}</p><p className="field-hint">{t.onlyAdmin}</p>
    {group.role==='admin'&&group.join_code&&<label className="field"><span>{t.code}</span><div className="community-copy"><input readOnly value={group.join_code}/><button type="button" aria-label={t.copy} onClick={()=>copy(group.join_code||'')}><Copy size={18}/></button></div></label>}
    <h3>{t.members} ({group.members.length})</h3><div className="community-members">{group.members.map(m=><div key={m.user_id}><span>{m.name}</span><small>{m.role==='admin'?t.admin:t.member}</small></div>)}</div>
    {group.role==='member'&&<button type="button" className="small-secondary" disabled={busy} onClick={()=>void act(()=>makePost(request,'/group/leave'))}><LogOut size={15}/>{t.leave}</button>}
   </>:<><form className="community-form" onSubmit={(e:FormEvent)=>{e.preventDefault();void act(()=>makePost(request,'/group/create',{name,city}));}}><h3>{t.create}</h3>
    <label className="field"><span>{t.name}</span><input required minLength={3} maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label className="field"><span>{t.city}</span><input readOnly value={city}/></label><button className="primary-button" disabled={busy}>{t.create}</button></form>
    <form className="community-form" onSubmit={(e:FormEvent)=>{e.preventDefault();void act(()=>makePost(request,'/group/join',{code:joinCode.trim()}));}}><h3>{t.join}</h3><p className="field-hint">{t.joinHint}</p>
    <label className="field"><span>{t.code}</span><input required minLength={20} maxLength={20} value={joinCode} onChange={e=>setJoinCode(e.target.value)}/></label><button className="small-primary" disabled={busy}>{t.join}</button></form></>}
  </section><section className="community-panel"><h2><UserPlus size={21}/>{t.invite}</h2><p className="field-hint">{t.inviteHint}</p>
   {referral&&<><label className="field"><span>{t.yourCode}</span><div className="community-copy"><input readOnly value={referral.code||''}/><button type="button" aria-label={t.copy} onClick={()=>copy(referral.code||'')}><Copy size={18}/></button></div></label>
    <label className="field"><span>{t.link}</span><div className="community-copy"><input readOnly value={link}/><button type="button" aria-label={t.copy} onClick={()=>copy(link)}><Copy size={18}/></button></div></label>
    <div className="community-stats"><div><strong>{referral.invited}</strong><span>{t.invited}</span></div><div><strong>{referral.rewarded}</strong><span>{t.rewarded}</span></div></div></>}
   <form className="community-form" onSubmit={(e:FormEvent)=>{e.preventDefault();void act(()=>makePost(request,'/referral/apply',{code:referralCode.trim()}));}}><h3>{t.useCode}</h3>
    <label className="field"><span>{t.yourCode}</span><input required minLength={12} maxLength={12} value={referralCode} onChange={e=>setReferralCode(e.target.value)}/></label>
    <button className="small-secondary" disabled={busy}><ShieldCheck size={16}/>{t.useCode}</button></form>
  </section></div>
  {message&&<p role="status" className="live-message">{message}</p>}
 </div>;
}
