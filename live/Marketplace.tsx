import {useMemo,useState} from 'react';
import {Gift,ShoppingBag,Search,Package,Ticket,UsersRound,Tag} from 'lucide-react';
import type {GroupInfo} from './Community';

type Lang='tr'|'ru'|'en';
export type MarketOffer={id:string;title:string;description?:string;image_url?:string|null;product_type?:'product'|'voucher';value_kurus:number;price_halfpoints:number;available:number;terms:string;partner?:{name:string;city:string}};
export type MarketVoucher={id:string;group_id?:string|null;status:string;offer?:{title:string;value_kurus:number}};
type Request=(path:string,options?:RequestInit)=>Promise<Record<string,unknown>>;
const text={
 tr:{title:'TEMİZ Pazarı',subtitle:'Puanlarını ürün ve kuponlarla değiştir.',balance:'Kişisel bakiyen',groupBalance:'Grup bakiyesi',search:'Ürün veya işletme ara',all:'Tümü',product:'Ürünler',voucher:'Kuponlar',stock:'Stok',points:'puan',my:'Siparişlerim ve kuponlarım',buy:'Puanla al',groupBuy:'Grup puanlarıyla al',code:'Kodu göster',pickup:'Teslim alma veya kullanma koşulları',empty:'Şu anda ürün bulunmuyor.',noMoney:'Yeterli puanın yok.',success:'Sipariş kaydedildi. Kodun aşağıda.',failed:'İşlem tamamlanamadı. Tekrar dene.',groupLabel:'Grup siparişi',personal:'Kişisel sipariş',value:'Değer'},
 ru:{title:'Маркетплейс TEMİZ',subtitle:'Обменивайте накопленные баллы на товары и купоны.',balance:'Личный баланс',groupBalance:'Баланс группы',search:'Поиск товаров и партнёров',all:'Все',product:'Товары',voucher:'Купоны',stock:'В наличии',points:'баллов',my:'Мои покупки и ваучеры',buy:'Обменять баллы',groupBuy:'Купить за баллы группы',code:'Показать код',pickup:'Условия получения или использования',empty:'Товары пока отсутствуют.',noMoney:'Недостаточно баллов.',success:'Заказ оформлен. Код ниже.',failed:'Не удалось оформить покупку. Повторите попытку.',groupLabel:'Покупка группы',personal:'Личная покупка',value:'Номинал'},
 en:{title:'TEMİZ Marketplace',subtitle:'Exchange earned points for products and vouchers.',balance:'Personal balance',groupBalance:'Group balance',search:'Search products or partners',all:'All',product:'Products',voucher:'Vouchers',stock:'In stock',points:'points',my:'My purchases and vouchers',buy:'Redeem points',groupBuy:'Redeem group points',code:'Show code',pickup:'Pickup or redemption terms',empty:'No items available yet.',noMoney:'Not enough points.',success:'Order created. Your code is below.',failed:'Could not complete checkout. Try again.',groupLabel:'Group purchase',personal:'Personal purchase',value:'Value'}
} as const;
const fmt=(n:number,lang:Lang)=>new Intl.NumberFormat(lang==='tr'?'tr-TR':lang==='ru'?'ru-RU':'en-US',{maximumFractionDigits:1}).format(n);

export function Marketplace({lang,balance,offers,vouchers,group,request,onRefresh}:{lang:Lang;balance:number;offers:MarketOffer[];vouchers:MarketVoucher[];group:GroupInfo|null;request:Request;onRefresh:()=>Promise<void>}){
 const t=text[lang];
 const [search,setSearch]=useState(''),[filter,setFilter]=useState<'all'|'product'|'voucher'>('all');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[codes,setCodes]=useState<Record<string,string>>({});
 const matches=useMemo(()=>offers.filter(o=>(filter==='all'||(o.product_type||'voucher')===filter)&&
  (o.title+' '+(o.description||'')+' '+(o.partner?.name||'')).toLocaleLowerCase().includes(search.toLocaleLowerCase())),[offers,filter,search]);
 async function buy(o:MarketOffer,asGroup=false){
  const key='temiz-checkout-'+(asGroup?'group-'+group?.id:'personal')+'-'+o.id;
  setBusy(true);setMessage('');
  try{
   const requestId=localStorage.getItem(key)||crypto.randomUUID();
   localStorage.setItem(key,requestId);
   const data=asGroup?{group_id:group!.id,offer_id:o.id,request_id:requestId}:{offer_id:o.id,request_id:requestId};
   const response=await request(asGroup?'/group/buy':'/issue-voucher',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
   localStorage.removeItem(key);
   setCodes(old=>({...old,[String(response.voucher_id)]:String(response.code)}));
   await onRefresh();
   setMessage(t.success);
  }catch(e){setMessage(e instanceof Error&&e.message==='insufficient_points'?t.noMoney:t.failed);}
  finally{setBusy(false);}
 }
 async function showCode(id:string){setBusy(true);setMessage('');
  try{const data=await request('/voucher-code/'+id);setCodes(old=>({...old,[id]:String(data.code)}));}
  catch{setMessage(t.failed);}finally{setBusy(false);}
 }
 return <div className="marketplace-page"><div className="page-heading"><h1>{t.title}</h1><p>{t.subtitle}</p></div>
  <div className="market-balance-row"><div><span>{t.balance}</span><strong>{fmt(balance,lang)} TEMİZ</strong></div>
   {group&&<div><span>{t.groupBalance} · {group.name}</span><strong>{fmt(group.balance_halfpoints/2,lang)} TEMİZ</strong></div>}</div>
  <div className="market-toolbar"><label className="market-search"><Search size={18}/><span className="sr-only">{t.search}</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={t.search}/></label>
   <div className="market-filters">{(['all','product','voucher'] as const).map(k=><button type="button" key={k} className={filter===k?'active':''} onClick={()=>setFilter(k)}>{t[k]}</button>)}</div></div>
  <div className="market-grid">{matches.length?matches.map(o=><article className="market-item" key={o.id}>
   <div className="market-photo">{o.image_url?<img src={o.image_url} alt={o.title} loading="lazy" referrerPolicy="no-referrer"/>:<div className="market-placeholder">{o.product_type==='product'?<Package size={46}/>:<Gift size={46}/>}</div>}</div>
   <div className="market-item-body"><div className="market-tag">{o.product_type==='product'?<Package size={13}/>:<Ticket size={13}/>} {o.product_type==='product'?t.product:t.voucher}</div>
    <h3>{o.title}</h3><small>{o.partner?.name} · {o.partner?.city}</small>
    <p className="market-description">{o.description||o.terms}</p>
    <div className="market-meta"><span><Tag size={13}/> {t.value}: {fmt(o.value_kurus/100,lang)} ₺</span><span>{t.stock}: {o.available}</span></div>
    {o.terms&&<details className="market-terms"><summary>{t.pickup}</summary><p>{o.terms}</p></details>}
    <div className="market-item-footer"><strong>{fmt(o.price_halfpoints/2,lang)} TEMİZ</strong>
     <button type="button" disabled={busy||balance*2<o.price_halfpoints||o.available<1} onClick={()=>void buy(o)}><ShoppingBag size={16}/>{t.buy}</button></div>
    {group?.role==='admin'&&<button type="button" className="market-group-checkout" disabled={busy||group.balance_halfpoints<o.price_halfpoints||o.available<1} onClick={()=>void buy(o,true)}><UsersRound size={16}/>{t.groupBuy}</button>}
   </div></article>):<div className="empty-large">{t.empty}</div>}</div>
  <h2 className="subheading">{t.my}</h2>
  {vouchers.length?vouchers.map(v=><div className="history-row" key={v.id}><div><strong>{v.offer?.title||'TEMİZ'}</strong><small>{v.status} · {v.group_id?t.groupLabel:t.personal}</small>{codes[v.id]&&<code className="live-code">{codes[v.id]}</code>}</div><button className="small-secondary" type="button" disabled={busy} onClick={()=>void showCode(v.id)}>{t.code}</button></div>):<p className="empty-history">{t.empty}</p>}
  {message&&<p className="live-message" role="status">{message}</p>}
 </div>;
}
