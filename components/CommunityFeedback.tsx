"use client";
import {reportTypes} from "@/lib/staff";
import {StaffBadge} from "./StaffBadge";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {art,type Person} from "@/lib/model";
import styles from "./CommunityFeedback.module.css";
import MangaDiscussion from "./MangaDiscussion";

type Row={id:string;member:string;person?:Person;body:string|null;stars?:number;spoiler?:boolean;deleted?:boolean;hidden?:boolean;created_at:string;updated_at:string;reacted:boolean;helpful?:number;likes?:number;replies?:number};
type Summary={stars:number;count:number;one:number;two:number;three:number;four:number;five:number};
type Result={rows:Row[];more:boolean;mine?:Pick<Row,"id"|"stars"|"body"|"hidden">;summary?:Summary};
type Kind="review"|"comment";
async function request(url:string, body?:object, signal?:AbortSignal){
 const r=await fetch(url,body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{cache:"no-store",signal});
 if(!r.ok)throw Error(r.status===429?"Çok sık işlem yapıyorsun. Biraz bekle.":r.status===403?"Bu işlem için yetkin bulunmuyor.":"İşlem tamamlanamadı. Tekrar dene.");
 return r.json();
}
function Portrait({row}:{row:Row}){
 return <div className={styles.person}>{row.person?.profile.avatar?<img src={art(row.person.profile.avatar)} alt="" width={36} height={36}/>:<span className={styles.avatar}>{row.person?.username?.slice(0,1).toUpperCase()||"?"}</span>}<div>{row.person?<Link prefetch={false} href={"/profil/"+encodeURIComponent(row.person.username)}> @{row.person.username}</Link>:"Üye"}<StaffBadge person={row.person}/>{row.person?.profile.badge&&<small> · {row.person.profile.badge}</small>}<time dateTime={row.created_at}>{new Date(row.created_at).toLocaleDateString("tr-TR")}</time></div></div>;
}
function Stars({value,onChange}:{value:number;onChange?:(n:number)=>void}){
 return <span className={styles.stars}>{onChange?Array.from({length:5},(_,i)=><button key={i} type="button" aria-label={(i+1)+" yıldız"} aria-pressed={value===i+1} onClick={()=>onChange(i+1)}>{value>i?"★":"☆"}</button>):<span aria-label={value+" / 5 yıldız"}>{"★".repeat(value)+"☆".repeat(5-value)}</span>}</span>;
}
export function MangaReviews({book,user,canModerate}:{book:string;user?:Person|null;canModerate?:boolean}){return <MangaDiscussion book={book} user={user} canModerate={canModerate}/>;}
export function ChapterComments({chapter,user}:{chapter:string;user?:Person|null}){return <Feedback kind="comment" target={chapter} user={user}/>;}
function Feedback({kind,target,user,parent}:{kind:Kind;target:string;user?:Person|null;parent?:string}){
 const review=kind==="review";
 const [data,setData]=useState<Result>({rows:[],more:false}),[loading,setLoading]=useState(true),[error,setError]=useState(""),[page,setPage]=useState(0),[sort,setSort]=useState("newest"),[reload,setReload]=useState(0),[body,setBody]=useState(""),[stars,setStars]=useState(5),[spoiler,setSpoiler]=useState(false),[edit,setEdit]=useState<string|null>(null),[busy,setBusy]=useState(false),[opened,setOpened]=useState<Set<string>>(new Set()),[report,setReport]=useState<string|null>(null),[reason,setReason]=useState("");
 const refresh=useCallback(()=>{setPage(0);setReload(n=>n+1)},[]);
 useEffect(()=>{
  let live=true;const controller=new AbortController();setLoading(true);setError("");
  const q=new URLSearchParams({kind,target,page:String(page),sort,...(parent?{parent}:{})});
  request("/api/community?"+q,undefined,controller.signal).then((next:Result)=>{
   if(!live)return;setData(previous=>({...next,rows:page===0?next.rows:[...previous.rows,...next.rows]}));
   if(review&&page===0&&next.mine){setStars(next.mine.stars||5);setBody(next.mine.body||"");}
  }).catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setLoading(false)});
  return()=>{live=false;controller.abort()};
 },[kind,target,page,sort,parent,reload,review]);
 async function act(action:string,extra:object){
  setBusy(true);setError("");
  try{await request("/api/community",{kind,target,action,...extra});refresh();return true;}catch(e){setError(e instanceof Error?e.message:"İşlem başarısız.");return false;}finally{setBusy(false)}
 }
 return <section className={styles.section} aria-label={review?"Manga değerlendirmeleri":"Bölüm yorumları"}>
 {!parent&&<header className={styles.header}><div><h2>{review?"Manga değerlendirmeleri":"Bölüm yorumları"}</h2><p>{review?"Okurların seri hakkındaki değerlendirmeleri.":"Bu bölümü diğer okurlarla tartış."}</p></div>{review&&<label>Sırala <select value={sort} onChange={e=>{setSort(e.target.value);setPage(0)}}><option value="newest">En yeni</option><option value="oldest">En eski</option><option value="highest">En yüksek puan</option><option value="lowest">En düşük puan</option><option value="helpful">En faydalı</option></select></label>}</header>}
 {review&&data.summary&&<div className={styles.summary}><div><strong>{data.summary.count?Number(data.summary.stars).toFixed(1):"—"}<small>/5</small></strong><div>{data.summary.count} değerlendirme</div></div><div>{(["five","four","three","two","one"] as const).map((k,i)=><div className={styles.bar} key={k}><span>{5-i} ★</span><progress max={Math.max(1,data.summary!.count)} value={data.summary![k]}/><span>{data.summary![k]}</span></div>)}</div></div>}
 {user&&!data.mine?.hidden?<form className={styles.form} onSubmit={async e=>{e.preventDefault();if(await act(edit?"edit":"save",{id:edit||undefined,body,stars,spoiler,parent})){setEdit(null);if(!review)setBody("");setSpoiler(false)}}}>
 {review&&<Stars value={stars} onChange={setStars}/>}
 <label htmlFor={target+"-body-"+(parent||"root")}>{review?(data.mine?"Değerlendirmeni düzenle":"Deneyimini paylaş"):edit?"Yorumunu düzenle":parent?"Yanıtını yaz":"Yorumunu yaz"}</label>
 <textarea id={target+"-body-"+(parent||"root")} value={body} onChange={e=>setBody(e.target.value)} required maxLength={2500} rows={3}/>
 {!review&&<label><input type="checkbox" checked={spoiler} onChange={e=>setSpoiler(e.target.checked)}/> Spoiler içeriyor</label>}
 <div className={styles.controls}><button className="btn" disabled={busy||!body.trim()}>{edit||data.mine?"Güncelle":"Gönder"}</button>{edit&&<button type="button" onClick={()=>{setEdit(null);setBody("");setSpoiler(false)}}>Vazgeç</button>}
 {review&&data.mine&&<button type="button" disabled={busy} onClick={async()=>{if(confirm("Değerlendirmen silinsin mi?")&&await act("delete",{id:data.mine!.id})){setBody("");setStars(5)}}}>Sil</button>}</div></form>:user?<p className={styles.status}>Değerlendirmen moderasyon nedeniyle gizlendi.</p>:!parent&&<p><Link prefetch={false} href="/profil">Katılmak için oturum aç.</Link></p>}
 {error&&<div role="alert" className={styles.status}>{error} <button onClick={refresh}>Tekrar dene</button></div>}
 {loading&&!data.rows.length?<p role="status">Yükleniyor…</p>:!error&&!data.rows.length&&<p>{review?"Henüz değerlendirme yapılmadı.":"Henüz yorum yok."}</p>}
 {data.rows.map(row=><article id={"yorum-"+row.id} className={styles.card} key={row.id}>
 <Portrait row={row}/>{review&&<Stars value={row.stars||0}/>}
 {row.deleted?<p>Bu yorum silindi.</p>:row.spoiler?<details><summary>Spoilerı göster</summary><p>{row.body}</p></details>:<p>{row.body||"Yalnızca puan verildi."}</p>}
 {!row.deleted&&<div className={styles.controls}>
 <button disabled={busy||!user||row.member===user.id} aria-pressed={row.reacted} onClick={()=>act("react",{id:row.id,selected:!row.reacted})}>{review?"Faydalı":"Beğen"} · {review?row.helpful:row.likes}</button>
 {user&&row.member===user.id&&!review&&<><button onClick={()=>{setEdit(row.id);setBody(row.body||"");setSpoiler(!!row.spoiler)}}>Düzenle</button><button disabled={busy} onClick={()=>confirm("Yorum silinsin mi?")&&act("delete",{id:row.id})}>Sil</button></>}
 {user&&row.member!==user.id&&<button onClick={()=>{setReport(row.id);setReason("")}}>Bildir</button>}
 {!review&&!parent&&<button onClick={()=>setOpened(old=>{const n=new Set(old);if(n.has(row.id))n.delete(row.id);else n.add(row.id);return n})}>{opened.has(row.id)?"Yanıtları gizle":row.replies?row.replies+" yanıt":"Yanıtla"}</button>}
 </div>}
 {row.deleted&&!review&&!parent&&!!row.replies&&<button onClick={()=>setOpened(old=>{const n=new Set(old);if(n.has(row.id))n.delete(row.id);else n.add(row.id);return n})}>{opened.has(row.id)?"Yanıtları gizle":row.replies+" yanıt"}</button>}
 {report===row.id&&<form onSubmit={async e=>{e.preventDefault();if(await act("report",{id:row.id,reason})){setReport(null);setReason("")}}}><label>Bildirim nedeni<select value={reason} required onChange={e=>setReason(e.target.value)}><option value="">Kategori seç</option>{reportTypes.map(x=><option key={x}>{x}</option>)}</select></label><button disabled={busy}>Bildir</button><button type="button" onClick={()=>setReport(null)}>Vazgeç</button></form>}
 {!review&&!parent&&opened.has(row.id)&&<div className={styles.thread}><Feedback kind="comment" target={target} user={user} parent={row.id}/></div>}
 </article>)}
 {data.more&&<button disabled={loading} onClick={()=>setPage(n=>n+1)}>Daha fazla göster</button>}
 </section>
}
type Report={id:string;reason:string;review?:string;comment?:string;discussion?:string;manga_comments?:{id:string;member:string;body:string;hidden:boolean};manga_reviews?:{id:string;member:string;body:string;hidden:boolean};chapter_comments?:{id:string;member:string;body:string;hidden:boolean}};
type Restriction={member:string;reason:string;members?:{username:string}};
export function CommunityModeration(){
 const [reports,setReports]=useState<Report[]>([]),[restrictions,setRestrictions]=useState<Restriction[]>([]),[error,setError]=useState(""),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false);
 const load=useCallback(async()=>{try{const d=await request("/api/community/admin");setReports(d.reports);setRestrictions(d.restrictions);setLoaded(true);setError("")}catch(e){setError(e instanceof Error?e.message:"Yükleme başarısız.")}},[]);
 useEffect(()=>{void load()},[load]);
 async function act(action:string,id:string,extra:object={}){setBusy(true);try{await request("/api/community/admin",{action,id,...extra});await load()}catch(e){setError(e instanceof Error?e.message:"İşlem başarısız.")}finally{setBusy(false)}}
 return <section className={styles.section}><h2>Manga değerlendirmeleri ve bölüm yorumları</h2>{error&&<p role="alert">{error}</p>}{!loaded?<p>Bildirimler yükleniyor…</p>:!reports.length?<p>Açık bildirim bulunmuyor.</p>:reports.map(r=>{const row=r.manga_reviews||r.chapter_comments||r.manga_comments;return <article key={r.id} className={styles.card}><strong>{r.review?"Değerlendirme":"Yorum"}</strong><p>{row?.body}</p><p>Bildirim: {r.reason}</p><div className={styles.controls}>{row&&<><button disabled={busy} onClick={()=>act(row.hidden?"restore":"hide",row.id,{kind:r.discussion?"discussion":r.review?"review":"comment"})}>{row.hidden?"Geri yükle":"Gizle"}</button><button disabled={busy} onClick={()=>{const reason=prompt("Kısıtlama nedeni");if(reason)void act("restrict",row.member,{reason})}}>Yazmayı kısıtla</button></>}<button disabled={busy} onClick={()=>act("resolve",r.id)}>Bildirimi kapat</button></div></article>})}<h3>Kısıtlanmış kullanıcılar</h3>{restrictions.map(r=><article className={styles.card} key={r.member}><p>{r.members?.username||r.member}: {r.reason}</p><button disabled={busy} onClick={()=>act("unrestrict",r.member)}>Kısıtlamayı kaldır</button></article>)}</section>
}
