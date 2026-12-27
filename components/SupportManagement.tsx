"use client";
import {useEffect,useState} from "react";
import { ArrowDown,ArrowUp,GripVertical,Plus,Save,Trash2,Monitor,Smartphone } from "lucide-react";
import { defaultSupport,iconNames,supportSchema,type SupportConfig,type SupportCategory,type SupportQuestion } from "@/lib/support";
import { CategoryIcon,SupportCenterView,invalidateSupportClientCache } from "./SupportCenter";
import styles from "./SupportManagement.module.css";
type Drag={category:string;question?:string};
const makeId=()=>crypto.randomUUID();
const swap=<T,>(items:T[],from:number,to:number)=>{if(from<0||to<0||from>=items.length||to>=items.length||from===to)return items;const copy=[...items];const [one]=copy.splice(from,1);copy.splice(to,0,one);return copy;};
export default function SupportManagement(){
 const [config,setConfig]=useState<SupportConfig|null>(null),[saved,setSaved]=useState<SupportConfig|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[active,setActive]=useState(""),[mode,setMode]=useState<"mobile"|"desktop">("desktop"),[drag,setDrag]=useState<Drag|null>(null),[retry,setRetry]=useState(0);
 useEffect(()=>{const abort=new AbortController();setError("");fetch("/api/support/settings",{signal:abort.signal,cache:"no-store"}).then(async r=>{if(!r.ok)throw Error(r.status===403?"Bu işlem yalnızca doğrulanmış kurucuya açıktır.":"Destek merkezi ayarları yüklenemedi.");return r.json()}).then(d=>{if(!abort.signal.aborted){const result=supportSchema.parse(d.config);setSaved(result);setConfig(result);setActive(result.categories[0]?.id||"");}}).catch(e=>{if(!abort.signal.aborted)setError(e instanceof Error?e.message:"Ayarlar yüklenemedi.")});return()=>abort.abort();},[retry]);
 const patch=(change:Partial<SupportConfig>)=>setConfig(old=>old?{...old,...change}:old);
 function patchCategory(id:string,change:Partial<SupportCategory>){setConfig(old=>old?{...old,categories:old.categories.map(c=>c.id===id?{...c,...change}:c)}:old)}
 function patchQuestion(cId:string,qId:string,change:Partial<SupportQuestion>){setConfig(old=>old?{...old,categories:old.categories.map(c=>c.id===cId?{...c,questions:c.questions.map(q=>q.id===qId?{...q,...change}:q)}:c)}:old)}
 function moveCategory(from:string,to:string){setConfig(old=>old?{...old,categories:swap(old.categories,old.categories.findIndex(c=>c.id===from),old.categories.findIndex(c=>c.id===to))}:old)}
 function moveQuestion(cId:string,from:string,to:string){setConfig(old=>old?{...old,categories:old.categories.map(c=>c.id===cId?{...c,questions:swap(c.questions,c.questions.findIndex(q=>q.id===from),c.questions.findIndex(q=>q.id===to))}:c)}:old)}
 function addCategory(){const id=makeId();setConfig(old=>old?{...old,categories:[...old.categories,{id,name:"Yeni kategori",icon:"info",questions:[]}]}:old);setActive(id)}
 async function save(){
  if(!config||busy)return;
  const parsed=supportSchema.safeParse(config);
  if(!parsed.success){setError("Alanları kontrol et: "+(parsed.error.issues[0]?.message||"Geçersiz ayar"));return;}
  setBusy(true);setError("");setNotice("");
  try{
   const r=await fetch("/api/support/settings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(parsed.data)});
   if(!r.ok)throw Error("Ayarlar kaydedilemedi.");
   setSaved(parsed.data);invalidateSupportClientCache();setNotice("Destek merkezi güncellendi.");
  }catch(e){setError(e instanceof Error?e.message:"Kaydetme başarısız.")}finally{setBusy(false)}
 }
 if(!config)return <section className={styles.editor}><h2>Destek Merkezi Yönetimi</h2><p role={error?"alert":"status"}>{error||"Yükleniyor…"}</p>{error&&<button onClick={()=>setRetry(x=>x+1)}>Tekrar dene</button>}</section>;
 const category=config.categories.find(c=>c.id===active);
 const dirty=JSON.stringify(saved)!==JSON.stringify(config);
 return <section className={styles.editor}>
  <header><div><h2>Destek Merkezi Yönetimi</h2><p>Hazır soruları kategoriler halinde düzenle. Önizleme gerçek yardım merkeziyle aynıdır. Değişiklikler kaydettiğinde yayımlanır.</p></div><div className={styles.topActions}><button disabled={busy||!dirty} onClick={()=>{setConfig(saved);setNotice("");setError("")}}>Vazgeç</button><button className="btn" disabled={busy||!dirty} onClick={save}><Save size={16}/> {busy?"Kaydediliyor…":"Kaydet"}</button></div></header>
  {error&&<p role="alert" className={styles.error}>{error}</p>}{notice&&<p role="status">{notice}</p>}
  <div className={styles.settings}><label><input type="checkbox" checked={config.enabled} onChange={e=>patch({enabled:e.target.checked})}/> Destek merkezi aktif</label><label>Destek e-postası<input type="email" value={config.email} onChange={e=>patch({email:e.target.value})}/><small>Yalnızca doğrulanmış @mangamoe.net adresleri kullan. Bu adres navbar/footer ve destek merkeziyle ortak saklanır.</small></label></div>
  <div className={styles.workspace}><div className={styles.formColumn}>
   <div className={styles.row}><h3>Kategoriler</h3><button disabled={config.categories.length>=30} onClick={addCategory}><Plus size={16}/> Kategori ekle</button></div>
   <div className={styles.categoryList}>{config.categories.map((c,i)=><div className={styles.categoryRow} key={c.id} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(drag&&!drag.question)moveCategory(drag.category,c.id);setDrag(null)}}>
     <span draggable onDragStart={e=>{e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",c.id);setDrag({category:c.id})}} onDragEnd={()=>setDrag(null)} className={styles.handle} title="Kategoriyi sürükle"><GripVertical size={16}/></span>
     <button className={active===c.id?styles.selected:undefined} onClick={()=>setActive(c.id)}><CategoryIcon name={c.icon} size={17}/><span>{c.name}</span></button>
     <button aria-label={c.name+" yukarı taşı"} disabled={i===0} onClick={()=>moveCategory(c.id,config.categories[i-1].id)}><ArrowUp size={15}/></button>
     <button aria-label={c.name+" aşağı taşı"} disabled={i===config.categories.length-1} onClick={()=>moveCategory(c.id,config.categories[i+1].id)}><ArrowDown size={15}/></button>
   </div>)}</div>
   {category&&<div className={styles.categoryEdit}>
    <label>Kategori adı<input value={category.name} maxLength={70} onChange={e=>patchCategory(category.id,{name:e.target.value})}/></label>
    <label>Kategori ikonu<select value={category.icon} onChange={e=>patchCategory(category.id,{icon:e.target.value as SupportCategory["icon"]})}>{iconNames.map(name=><option key={name} value={name}>{({book:"Kitap",account:"Hesap",profile:"Profil",reading:"Okuma",mal:"Bağlantı",comment:"Yorum",tools:"Teknik",shield:"Güvenlik",info:"Bilgi",star:"Yıldız",heart:"Kalp",mail:"E-posta"})[name]}</option>)}</select></label>
    <div className={styles.iconGrid}>{iconNames.map(name=><button key={name} aria-label={"İkon: "+name} aria-pressed={category.icon===name} onClick={()=>patchCategory(category.id,{icon:name})}><CategoryIcon name={name}/></button>)}</div>
    <div className={styles.row}><h3>Hazır sorular ({category.questions.length})</h3><button disabled={category.questions.length>=60} onClick={()=>patchCategory(category.id,{questions:[...category.questions,{id:makeId(),question:"Yeni soru",answer:"Yanıtı buraya yaz."}]})}><Plus size={16}/> Soru ekle</button></div>
    {category.questions.map((q,i)=><details key={q.id} className={styles.question} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(drag?.category===category.id&&drag.question)moveQuestion(category.id,drag.question,q.id);setDrag(null)}}>
     <summary><span draggable title="Soruyu sürükle" onDragStart={e=>{e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",q.id);setDrag({category:category.id,question:q.id})}} onDragEnd={()=>setDrag(null)} className={styles.handle}><GripVertical size={16}/></span><span>{q.question}</span></summary>
     <div className={styles.questionBody}><label>Soru<input value={q.question} maxLength={180} onChange={e=>patchQuestion(category.id,q.id,{question:e.target.value})}/></label><label>Cevap<textarea aria-label="Cevap" value={q.answer} rows={5} maxLength={1500} onChange={e=>patchQuestion(category.id,q.id,{answer:e.target.value})}/></label><label>İlgili sayfa bağlantısı (isteğe bağlı)<input value={q.link||""} placeholder="/profil" onChange={e=>patchQuestion(category.id,q.id,{link:e.target.value||undefined})}/></label><div className={styles.row}><button disabled={!i} onClick={()=>moveQuestion(category.id,q.id,category.questions[i-1].id)}><ArrowUp size={16}/> Yukarı</button><button disabled={i===category.questions.length-1} onClick={()=>moveQuestion(category.id,q.id,category.questions[i+1].id)}><ArrowDown size={16}/> Aşağı</button><button onClick={()=>{if(confirm("Bu soru silinsin mi?"))patchCategory(category.id,{questions:category.questions.filter(x=>x.id!==q.id)})}}><Trash2 size={16}/> Sil</button></div></div>
    </details>)}
    <button className={styles.delete} onClick={()=>{if(confirm("Kategori ve içindeki bütün sorular silinsin mi?")){patch({categories:config.categories.filter(c=>c.id!==category.id)});setActive(config.categories.find(c=>c.id!==category.id)?.id||"")}}}><Trash2 size={16}/> Kategoriyi sil</button>
   </div>}
   <button onClick={()=>{if(confirm("Hazır soruları varsayılan 8 kategoriye döndürmek ister misin? Var olan taslak düzenlemeler değiştirilecek.")){patch({categories:defaultSupport.categories});setActive(defaultSupport.categories[0].id);}}}>Varsayılan soruları yükle</button>
  </div>
  <div className={styles.previewColumn}><div className={styles.row}><h3>Canlı önizleme</h3><div className={styles.previewSwitch}><button aria-pressed={mode==="desktop"} onClick={()=>setMode("desktop")} aria-label="Masaüstü önizleme"><Monitor size={17}/></button><button aria-pressed={mode==="mobile"} onClick={()=>setMode("mobile")} aria-label="Mobil önizleme"><Smartphone size={17}/></button></div></div><div className={mode==="mobile"?styles.previewMobile:styles.previewDesktop}><SupportCenterView config={config} availability={{online:true,google:false,mal:false}} preview onClose={()=>{}}/></div><small>Önizleme hesap bağlantılarının kapalı olabileceği güvenli durumdaki cevabı gösterir.</small></div>
  </div>
 </section>
}
