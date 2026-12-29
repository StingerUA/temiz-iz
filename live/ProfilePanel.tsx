import {useEffect,useState,type FormEvent,type ReactNode} from 'react';
import {Award,Camera,Check,ChevronRight,Edit3,LockKeyhole,Mail,MapPin,Shield,Settings,UserRound,Recycle,Save,ImagePlus,CalendarDays} from 'lucide-react';
import {PROVINCE_NAMES} from './provinces';
import {DesktopBannerArt,MobileBannerArt} from './DesktopBannerArt';

export type UserProfile={user_id:string;display_name:string;city:string;is_admin:boolean;bio?:string;has_avatar?:boolean;avatar_updated_at?:string|null;created_at?:string};
type Lang='tr'|'ru'|'en';
type Request=(path:string,options?:RequestInit)=>Promise<Record<string,unknown>>;
const labels={
 tr:{profile:'Profilim',guest:'Misafir',subtitle:'Çevre için attığın adımların kişisel merkezi.',edit:'Profili düzenle',fullName:'Ad soyad / Görünen ad',city:'İl',about:'Hakkımda',aboutPlaceholder:'Kendinden veya çevre hedeflerinden bahset…',save:'Değişiklikleri kaydet',upload:'Profil fotoğrafı ekle',change:'Fotoğrafı değiştir',remove:'Fotoğrafı kaldır',photoHelp:'JPEG, PNG veya WebP · En fazla 5 MB',points:'TEMİZ puanım',cleanups:'Temizlik kayıtlarım',approved:'Onaylanan',email:'E-posta adresi',joined:'Üyelik tarihi',security:'Hesap güvenliği',password:'Şifre değiştir',oldPassword:'Mevcut şifre',newPassword:'Yeni şifre (en az 12 karakter)',updatePassword:'Şifreyi güncelle',saved:'Bilgilerin kaydedildi.',photoSaved:'Profil fotoğrafın güncellendi.',removed:'Fotoğraf kaldırıldı.',passwordSaved:'Şifre değiştirildi.',failed:'İşlem başarısız. Bilgileri kontrol et ve yeniden dene.',passwordError:'Mevcut şifreyi kontrol et. Google ile giriş yapanlar önce şifre oluşturmalıdır.',settings:'Uygulama ayarları',settingsHint:'Dil, bildirimler ve görünüm',member:'Topluluk üyesi',admin:'Yönetici',privacy:'Fotoğrafın yalnızca giriş yaptığın hesabında görünür.'},
 ru:{profile:'Мой профиль',guest:'Гость',subtitle:'Ваши достижения и личная информация в одном месте.',edit:'Редактировать профиль',fullName:'Имя и фамилия / Отображаемое имя',city:'Провинция',about:'О себе',aboutPlaceholder:'Расскажите о себе и своих экологических целях…',save:'Сохранить изменения',upload:'Добавить фото профиля',change:'Изменить фотографию',remove:'Удалить фотографию',photoHelp:'JPEG, PNG или WebP · До 5 МБ',points:'Баланс TEMİZ',cleanups:'Отчёты об уборках',approved:'Одобрено',email:'Электронная почта',joined:'Дата регистрации',security:'Безопасность аккаунта',password:'Изменить пароль',oldPassword:'Текущий пароль',newPassword:'Новый пароль (минимум 12 символов)',updatePassword:'Сменить пароль',saved:'Изменения сохранены.',photoSaved:'Фотография обновлена.',removed:'Фотография удалена.',passwordSaved:'Пароль изменён.',failed:'Не удалось выполнить действие. Проверьте данные и повторите попытку.',passwordError:'Проверьте текущий пароль. При входе через Google сначала необходимо задать пароль.',settings:'Настройки приложения',settingsHint:'Язык, уведомления и интерфейс',member:'Участник сообщества',admin:'Администратор',privacy:'Фотография видна только в вашем аккаунте после входа.'},
 en:{profile:'My profile',guest:'Guest',subtitle:'Your achievements and personal information in one place.',edit:'Edit profile',fullName:'Name / Display name',city:'Province',about:'About me',aboutPlaceholder:'Tell others about your environmental goals…',save:'Save changes',upload:'Add profile photo',change:'Change photo',remove:'Remove photo',photoHelp:'JPEG, PNG or WebP · Up to 5 MB',points:'TEMİZ balance',cleanups:'Cleanup reports',approved:'Approved',email:'Email address',joined:'Joined',security:'Account security',password:'Change password',oldPassword:'Current password',newPassword:'New password (12 characters minimum)',updatePassword:'Update password',saved:'Changes saved.',photoSaved:'Photo updated.',removed:'Photo removed.',passwordSaved:'Password changed.',failed:'Could not complete this action. Check the details and retry.',passwordError:'Check your current password. Google-only accounts may need to create a password first.',settings:'App settings',settingsHint:'Language, notifications and appearance',member:'Community member',admin:'Administrator',privacy:'Your photo is only shown in your account when signed in.'}
} as const;

async function prepareAvatar(file:File){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024||file.size===0)throw Error('invalid_photo');
 const bitmap=await createImageBitmap(file);
 try{
  if(bitmap.width<64||bitmap.height<64||bitmap.width*bitmap.height>30_000_000)throw Error('invalid_photo');
  const target=512,scale=Math.min(target/bitmap.width,target/bitmap.height,1);
  const width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale));
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('invalid_photo');
  ctx.drawImage(bitmap,0,0,width,height);
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',0.88));
  if(!blob||!blob.size||blob.size>5*1024*1024)throw Error('invalid_photo');
  return blob;
 }finally{bitmap.close();}
}

export function UserAvatar({profile,large=false}:{profile:UserProfile;large?:boolean}){
 const [broken,setBroken]=useState(false);
 useEffect(()=>{setBroken(false);},[profile.avatar_updated_at,profile.user_id]);
 return <span className={'user-avatar'+(large?' user-avatar-xl':'')}>{profile.has_avatar&&!broken?
  <img alt="" src={'/api/app/avatar?updated='+encodeURIComponent(profile.avatar_updated_at||'0')} onError={()=>setBroken(true)} />:
  <span aria-hidden="true">{profile.display_name?.trim().slice(0,1).toLocaleUpperCase('tr-TR')||<UserRound size={large?42:19}/>}</span>}</span>;
}

export function ProfilePanel({lang,profile,email,balance,reportCount,approvedCount,request,onSaved,onSettings,children,demo=false,onRequireAuth}:{lang:Lang;profile:UserProfile;email:string;balance:number;reportCount:number;approvedCount:number;request:Request;onSaved:()=>Promise<void>;onSettings:()=>void;children?:ReactNode;demo?:boolean;onRequireAuth?:()=>void}){
 const t=labels[lang];const [name,setName]=useState(profile.display_name),[city,setCity]=useState(profile.city),[bio,setBio]=useState(profile.bio||'');
 const [currentPassword,setCurrentPassword]=useState(''),[newPassword,setNewPassword]=useState('');
 const [editing,setEditing]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[showPassword,setShowPassword]=useState(false);
 useEffect(()=>{setName(profile.display_name);setCity(profile.city);setBio(profile.bio||'');},[profile.display_name,profile.city,profile.bio]);
 async function action(work:()=>Promise<void>,success:string){setBusy(true);setMessage('');try{await work();setMessage(success);}catch(e){setMessage(e instanceof Error&&e.message==='invalid_current_password'?t.passwordError:t.failed);}finally{setBusy(false);}}
 function submit(e:FormEvent){e.preventDefault();void action(async()=>{
  await request('/profile-update',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({display_name:name.trim(),city,bio:bio.trim()})});await onSaved();setEditing(false);
 },t.saved);}
 async function upload(file:File){await action(async()=>{
  const body=new FormData();body.set('photo',await prepareAvatar(file),'avatar.jpg');
  await request('/avatar',{method:'POST',body});await onSaved();
 },t.photoSaved);}
 function remove(){void action(async()=>{await request('/avatar-remove',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});await onSaved();},t.removed);}
 function changePassword(e:FormEvent){e.preventDefault();void action(async()=>{
  if(newPassword.length<12||newPassword.length>128||!currentPassword)throw Error('invalid_current_password');
  const r=await fetch('/api/auth/change-password',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({current_password:currentPassword,new_password:newPassword})});
  const data=await r.json() as {error?:string};if(!r.ok)throw Error(data?.error||'failed');
  setCurrentPassword('');setNewPassword('');setShowPassword(false);
 },t.passwordSaved);}
 const date=profile.created_at?new Date(profile.created_at):null;
 const dateLabel=date&&!isNaN(date.valueOf())?new Intl.DateTimeFormat(lang==='tr'?'tr-TR':lang==='ru'?'ru-RU':'en-GB',{day:'numeric',month:'short',year:'numeric'}).format(date):'—';
 return <div className="profile-page">
  <section className="profile-hero"><DesktopBannerArt file="account-pc.webp"/><MobileBannerArt file="account-mobile.webp"/><div className="profile-hero-decoration" aria-hidden="true">✦</div><div className="profile-hero-main"><div className="profile-photo-wrap"><UserAvatar profile={profile} large/><label className="profile-camera" title={t.change} aria-label={t.change} onClick={e=>{if(demo){e.preventDefault();onRequireAuth?.();}}}><Camera size={18}/><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{const file=e.target.files?.[0];if(file)void upload(file);e.target.value='';}}/></label></div><div><span className="profile-eyebrow"><Check size={13}/>{demo?t.guest:profile.is_admin?t.admin:t.member}</span><h1>{demo?t.profile:profile.display_name}</h1>{profile.city&&<p><MapPin size={16}/>{profile.city}</p>}{profile.bio&&<p className="profile-bio">{profile.bio}</p>}</div></div><p className="profile-photo-note">{t.photoHelp}</p></section>
  <div className="profile-stats"><div><Award size={21}/><strong>{new Intl.NumberFormat(lang==='tr'?'tr-TR':lang==='ru'?'ru-RU':'en-US',{maximumFractionDigits:1}).format(balance)}</strong><small>{t.points}</small></div><div><Recycle size={21}/><strong>{reportCount}</strong><small>{t.cleanups}</small></div><div><Shield size={21}/><strong>{approvedCount}</strong><small>{t.approved}</small></div></div>
  {children}
  <div className="profile-content"><section className="profile-section"><div className="profile-section-head"><h2><Edit3 size={19}/>{t.edit}</h2><button className="profile-link" type="button" onClick={()=>demo?onRequireAuth?.():setEditing(!editing)}>{editing?'✕':<ChevronRight size={18}/>}</button></div>
   {editing?<form onSubmit={submit} className="profile-edit-form"><label className="field"><span>{t.fullName}</span><input value={name} minLength={1} maxLength={100} required onChange={e=>setName(e.target.value)}/></label><label className="field"><span>{t.city}</span><select value={city} onChange={e=>setCity(e.target.value)}>{PROVINCE_NAMES.map(p=><option key={p}>{p}</option>)}</select></label><label className="field"><span>{t.about}</span><textarea rows={3} maxLength={500} value={bio} placeholder={t.aboutPlaceholder} onChange={e=>setBio(e.target.value)}/></label><button className="primary-button" disabled={busy}><Save size={17}/>{t.save}</button></form>:
   <div className="profile-detail-list"><div><span><UserRound size={16}/>{t.fullName}</span><strong>{profile.display_name||'—'}</strong></div><div><span><MapPin size={16}/>{t.city}</span><strong>{profile.city||'—'}</strong></div><div><span><Mail size={16}/>{t.email}</span><strong>{email||'—'}</strong></div><div><span><CalendarDays size={16}/>{t.joined}</span><strong>{dateLabel}</strong></div>{profile.bio&&<div><span>{t.about}</span><strong>{profile.bio}</strong></div>}</div>}
  </section>
  <section className="profile-section"><h2><ImagePlus size={19}/>{t.upload}</h2><p className="profile-muted">{t.privacy}</p><div className="profile-action-row"><label className="profile-upload-button" onClick={e=>{if(demo){e.preventDefault();onRequireAuth?.();}}}><Camera size={17}/>{profile.has_avatar?t.change:t.upload}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{const file=e.target.files?.[0];if(file)void upload(file);e.target.value='';}}/></label>{profile.has_avatar&&<button type="button" className="profile-danger" disabled={busy} onClick={remove}>{t.remove}</button>}</div></section>
  <section className="profile-section"><div className="profile-section-head"><h2><LockKeyhole size={19}/>{t.security}</h2><button className="profile-link" type="button" onClick={()=>demo?onRequireAuth?.():setShowPassword(!showPassword)}>{t.password}<ChevronRight size={17}/></button></div>{showPassword&&<form onSubmit={changePassword} className="profile-edit-form"><label className="field"><span>{t.oldPassword}</span><input type="password" autoComplete="current-password" minLength={1} required value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)}/></label><label className="field"><span>{t.newPassword}</span><input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></label><button className="primary-button" disabled={busy}>{t.updatePassword}</button></form>}</section>
  <button className="profile-settings-link" type="button" onClick={onSettings}><Settings size={20}/><span><strong>{t.settings}</strong><small>{t.settingsHint}</small></span><ChevronRight size={19}/></button>
  </div>{message&&<p role="status" className="live-message">{message}</p>}</div>;
}
