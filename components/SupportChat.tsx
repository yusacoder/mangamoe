"use client";
import { useState,useEffect,useRef,useCallback } from "react";
import { ChevronDown, Headphones, Send, Trash2, X } from "lucide-react";
import { answerSupport,categoryNames,defaultSupport,supportEmail, type Availability,type SupportConfig, type SupportCategory } from "@/lib/support";
import styles from "./Support.module.css";
type Message={kind:"user"|"bot";body:string;link?:string;unknown?:boolean};
export default function SupportChat({visible,onMinimize,onClose}:{visible:boolean;onMinimize:()=>void;onClose:()=>void}){
 const [config,setConfig]=useState<SupportConfig|null>(null),[availability,setAvailability]=useState<Availability>({online:false,google:false,mal:false}),[error,setError]=useState(""),[messages,setMessages]=useState<Message[]>([]),[input,setInput]=useState(""),[typing,setTyping]=useState(false),[expanded,setExpanded]=useState(false),[selectedCategory,setSelectedCategory]=useState(""),[reload,setReload]=useState(0),[category,setCategory]=useState<SupportCategory>("Diğer"),[reported,setReported]=useState(false),[sending,setSending]=useState(false);
 const timeline=useRef<HTMLDivElement>(null),field=useRef<HTMLInputElement>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null),heading=useRef<HTMLHeadingElement>(null);
 const clear=useCallback(()=>{if(timer.current)clearTimeout(timer.current);timer.current=null;setMessages([]);setTyping(false);setInput("");setExpanded(false);setSelectedCategory("");setCategory("Diğer");setReported(false)},[]);
 useEffect(()=>{
  if(!visible)return;
  let mounted=true;setError("");
  fetch("/api/support",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error("Destek bilgisi yüklenemedi.");return r.json()}).then(data=>{if(mounted){setConfig(data.config);setAvailability(data.availability)}}).catch(()=>{if(mounted)setError("Destek bilgileri geçici olarak yüklenemedi.")});
  return()=>{mounted=false};
 },[reload,visible]);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current)},[]);
 useEffect(()=>{if(visible)heading.current?.focus({preventScroll:true});},[visible]);
 useEffect(()=>{if(visible&&timeline.current)timeline.current.scrollTop=timeline.current.scrollHeight},[messages,typing,visible]);
 function ask(raw:string){
  const q=raw.trim().slice(0,300);
  if(!q||typing||!config)return;
  setInput("");setReported(false);setTyping(true);setMessages(prev=>[...prev.slice(-39),{kind:"user",body:q}]);
  const reply=answerSupport(q,config,availability);
  timer.current=setTimeout(()=>{setTyping(false);setMessages(prev=>[...prev,{kind:"bot",body:reply?.answer||"Bu soruya güvenilir bir yanıt bulamadım. Destek ekibine e-posta ile ulaşabilirsin. İstersen sadece sorun kategorisini, mesajını paylaşmadan, destek geliştirmeleri için bildirebilirsin.",link:reply?.link||(!reply?"mailto:"+supportEmail:undefined),unknown:!reply}]);timer.current=null;},220);
 }
 async function shareCategory(){
  setSending(true);
  try{
   const r=await fetch("/api/support",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({category})});
   if(!r.ok)throw Error();
   setReported(true);
  }catch{setError("Kategori bildirilemedi. Biraz sonra tekrar dene.")}
  finally{setSending(false)}
 }
 const title=config?.name||defaultSupport.name;
 return <section className={styles.chat} role="dialog" aria-modal="false" aria-labelledby="moe-support-title">
  <header className={styles.header}><div className={styles.brandIcon}><Headphones size={20}/></div><div className={styles.title}><h2 ref={heading} tabIndex={-1} id="moe-support-title">{title}</h2><span>Otomatik yardım merkezi</span></div>
   <button title="Konuşmayı temizle" aria-label="Konuşmayı temizle" onClick={clear}><Trash2 size={17}/></button><button title="Küçült" aria-label="Küçült" onClick={onMinimize}><ChevronDown size={20}/></button><button title="Kapat" aria-label="Kapat" onClick={onClose}><X size={20}/></button>
  </header>
  <div className={styles.timeline} ref={timeline} aria-live="polite" aria-label="Destek mesajları">
   {!config&&!error&&<p role="status">Yardım bilgileri yükleniyor…</p>}
   {config&&!config.enabled?<p>Otomatik destek geçici olarak devre dışı.</p>:config&&<>
   <div className={styles.bubble}>{config.intro}</div>
   {(!messages.length||expanded)&&<div className={styles.questions}>
   <strong>Hızlı sorular</strong>
   {expanded&&<div className={styles.categories}><button aria-pressed={!selectedCategory} onClick={()=>setSelectedCategory("")}>Tümü</button>{[...new Set(config.questions.map(q=>q.category))].map(c=><button key={c} aria-pressed={selectedCategory===c} onClick={()=>setSelectedCategory(c)}>{c}</button>)}</div>}
   {(expanded?config.questions.filter(q=>!selectedCategory||q.category===selectedCategory):config.questions.slice(0,6)).map((item,i)=><button key={item.question+i} onClick={()=>ask(item.question)}>{item.question}</button>)}
   {config.questions.length>6&&<button className={styles.more} onClick={()=>setExpanded(v=>!v)}>{expanded?"Daha az göster":"Tüm hızlı sorular"}</button>}
   </div>}
   {messages.length>0&&!expanded&&<button className={styles.quick} onClick={()=>setExpanded(true)}>Hızlı sorulara dön</button>}
   {messages.map((m,i)=><div key={i} className={m.kind==="user"?styles.userBubble:styles.bubble}>{m.body}{m.link&&<a className={styles.inlineLink} href={m.link}>{m.link.startsWith("mailto:")?supportEmail:"İlgili sayfaya git"} ↗</a>}</div>)}
   {typing&&<div className={styles.bubble} role="status"><span className={styles.typing}><i/><i/><i/></span><span className={styles.srOnly}>Yanıt hazırlanıyor</span></div>}
   {messages.at(-1)?.unknown&&!reported&&<div className={styles.category}><label htmlFor="moe-support-category">İstersen yalnızca kategoriyi bildir</label><select id="moe-support-category" value={category} onChange={e=>setCategory(e.target.value as SupportCategory)}>{categoryNames.map(c=><option key={c}>{c}</option>)}</select><button disabled={sending||!availability.online} onClick={shareCategory}>Kategoriyi paylaş</button><small>Soru metni, hesap bilgisi veya konuşma geçmişi gönderilmez.</small></div>}
   {reported&&<p role="status">Kategori bildirildi, teşekkürler.</p>}
   </>}
   {error&&<div role="alert" className={styles.error}>{error}<button onClick={()=>{setError("");if(!config)setReload(v=>v+1)}}>{config?"Kapat":"Tekrar dene"}</button></div>}
  </div>
  <div className={styles.bottom}>
   {config?.enabled&&<form onSubmit={e=>{e.preventDefault();ask(input);field.current?.focus()}}><label className={styles.srOnly} htmlFor="moe-question">Sorunu yaz</label><input id="moe-question" ref={field} placeholder="Sorunu yaz…" value={input} onChange={e=>setInput(e.target.value)} maxLength={300} autoComplete="off"/><button disabled={typing||!input.trim()} aria-label="Gönder"><Send size={18}/></button></form>}
   <p>Şifre veya özel bilgilerini paylaşma.</p>
   <div className={styles.links}>{(config?.links||defaultSupport.links).filter(l=>l.href!=="mailto:"+supportEmail).map(l=><a href={l.href} key={l.href+l.label}>{l.label}</a>)}</div>
   <a className={styles.email} href={"mailto:"+supportEmail}>{supportEmail}</a>
  </div>
 </section>;
}
