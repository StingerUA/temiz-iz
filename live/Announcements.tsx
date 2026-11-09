import {useEffect,useState,type FormEvent} from 'react';
import {Megaphone,Upload,Trash2,Eye,EyeOff,ArrowUp,ArrowDown} from 'lucide-react';

type Lang='tr'|'ru'|'en';
type Announcement={id:string;title:string;description:string;link_url:string|null;media_type:string;active:boolean;sort_order:number;created_at:string};
type Request=(path:string,options?:RequestInit)=>Promise<Record<string,unknown>>;

const copy={
 tr:{title:'Ana sayfa duyuruları',intro:'Ana sayfada görünecek görsel veya video duyuruları ekle.',new:'Yeni duyuru',headline:'Başlık',description:'Açıklama',link:'HTTPS bağlantısı (isteğe bağlı)',media:'Görsel veya video',order:'Sıralama',active:'Yayında',save:'Duyuruyu yayınla',empty:'Henüz duyuru yok.',show:'Yayınla',hide:'Gizle',remove:'Sil',error:'Duyuru kaydedilemedi. Dosya türünü ve boyutunu kontrol et.',size:'En fazla 50 MB. JPG, PNG, WebP, MP4 veya WebM.',confirm:'Bu duyuruyu silmek istediğine emin misin?',saved:'Duyuru kaydedildi.',limit:'Dosya 50 MB sınırını aşıyor.'},
 ru:{title:'Объявления на главной',intro:'Добавляйте изображения или видео, которые будут показаны на главной странице.',new:'Новое объявление',headline:'Заголовок',description:'Описание',link:'HTTPS-ссылка (необязательно)',media:'Изображение или видео',order:'Порядок',active:'Опубликовано',save:'Опубликовать',empty:'Объявлений пока нет.',show:'Опубликовать',hide:'Скрыть',remove:'Удалить',error:'Не удалось сохранить объявление. Проверьте формат и размер файла.',size:'До 50 МБ. JPG, PNG, WebP, MP4 или WebM.',confirm:'Удалить это объявление?',saved:'Объявление сохранено.',limit:'Файл превышает лимит 50 МБ.'},
 en:{title:'Home announcements',intro:'Add image or video announcements to display on the home page.',new:'New announcement',headline:'Title',description:'Description',link:'HTTPS link (optional)',media:'Image or video',order:'Sort order',active:'Published',save:'Publish announcement',empty:'No announcements yet.',show:'Publish',hide:'Hide',remove:'Delete',error:'Could not save announcement. Check the file format and size.',size:'Up to 50 MB. JPG, PNG, WebP, MP4 or WebM.',confirm:'Delete this announcement?',saved:'Announcement saved.',limit:'File exceeds the 50 MB limit.'}
} as const;

export function AnnouncementManager({lang,request,busy=false}:{lang:Lang;request:Request;busy?:boolean}){
 const t=copy[lang];
 const [items,setItems]=useState<Announcement[]>([]);
 const [title,setTitle]=useState(''),[description,setDescription]=useState(''),[link,setLink]=useState(''),[order,setOrder]=useState('0'),[active,setActive]=useState(true),[file,setFile]=useState<File|null>(null);
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState('');
 async function refresh(){setLoading(true);try{const result=await request('/admin/announcements');setItems(Array.isArray(result.announcements)?result.announcements as Announcement[]:[]);}catch{setError(t.error);}finally{setLoading(false);}}
 useEffect(()=>{void refresh();},[]);
 async function submit(e:FormEvent){e.preventDefault();setError('');if(!file){setError(t.error);return;}if(file.size>50*1024*1024){setError(t.limit);return;}
  const body=new FormData();body.set('title',title);body.set('description',description);body.set('link_url',link);body.set('sort_order',order);body.set('active',String(active));body.set('media',file);
  setSaving(true);try{await request('/admin/announcement',{method:'POST',body});setTitle('');setDescription('');setLink('');setOrder('0');setActive(true);setFile(null);const input=document.getElementById('temiz-announcement-media') as HTMLInputElement|null;if(input)input.value='';await refresh();}catch{setError(t.error);}finally{setSaving(false);}
 }
 async function update(id:string,patch:Partial<Announcement>){setError('');try{await request('/admin/announcement-update',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,...patch})});await refresh();}catch{setError(t.error);}}
 async function remove(id:string){if(!window.confirm(t.confirm))return;setError('');try{await request('/admin/announcement-delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});await refresh();}catch{setError(t.error);}}
 return <section className="announcement-admin">
  <header className="page-heading"><h2><Megaphone size={23}/>{t.title}</h2><p>{t.intro}</p></header>
  <form className="form-panel announcement-form" onSubmit={submit}>
   <h3>{t.new}</h3>
   <label className="field"><span>{t.headline}</span><input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label>
   <label className="field"><span>{t.description}</span><textarea maxLength={1000} value={description} onChange={e=>setDescription(e.target.value)}/></label>
   <label className="field"><span>{t.link}</span><input type="url" placeholder="https://" value={link} onChange={e=>setLink(e.target.value)}/></label>
   <label className="field"><span>{t.media}</span><input id="temiz-announcement-media" type="file" required accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" onChange={e=>setFile(e.target.files?.[0]||null)}/><small>{t.size}</small></label>
   <label className="field"><span>{t.order}</span><input type="number" min="-10000" max="10000" value={order} onChange={e=>setOrder(e.target.value)}/></label>
   <label className="settings-switch"><span><strong>{t.active}</strong></span><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/></label>
   {error&&<p className="live-message" role="alert">{error}</p>}
   <button className="primary-button" disabled={busy||saving}>{saving?'…':t.save}<Upload size={17}/></button>
  </form>
  <div className="announcement-admin-list">{loading?<p className="field-hint">…</p>:items.length===0?<p className="empty-history">{t.empty}</p>:items.map(item=><article className="announcement-admin-row" key={item.id}><div className="announcement-admin-info"><strong>{item.title}</strong><small>{item.media_type} · {item.active?t.active:t.hide}</small></div><div className="announcement-admin-actions"><button type="button" className="small-secondary" onClick={()=>void update(item.id,{active:!item.active})}>{item.active?<EyeOff size={15}/>:<Eye size={15}/>} {item.active?t.hide:t.show}</button><button type="button" className="small-secondary" onClick={()=>void update(item.id,{sort_order:item.sort_order-1})} aria-label="Move up"><ArrowUp size={15}/></button><button type="button" className="small-secondary" onClick={()=>void update(item.id,{sort_order:item.sort_order+1})} aria-label="Move down"><ArrowDown size={15}/></button><button type="button" className="small-secondary" onClick={()=>void remove(item.id)}><Trash2 size={15}/>{t.remove}</button></div></article>)}</div>
 </section>;
}
