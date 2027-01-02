"use client";
import { brandLogo } from "@/lib/branding";
import { useState,useEffect,useRef } from "react";
import Link from "next/link";
import { ArrowLeft,ArrowUpRight,BookOpen,BookOpenCheck,ChevronRight,CircleHelp,ContactRound,Heart,House,Info,Link2,Mail,MessageSquare,ShieldCheck,Star,UserRound,Wrench,X } from "lucide-react";
import { resolveQuestion,supportIntro,supportEmail, type SupportConfig,type SupportCategory,type Availability } from "@/lib/support";
import styles from "./Support.module.css";

const icons={book:BookOpen,account:UserRound,profile:ContactRound,reading:BookOpenCheck,mal:Link2,comment:MessageSquare,tools:Wrench,shield:ShieldCheck,info:Info,star:Star,heart:Heart,mail:Mail};
export function CategoryIcon({name,size=20}:{name:SupportCategory["icon"];size?:number}){
 const Icon=icons[name]||CircleHelp;return <Icon size={size} aria-hidden="true"/>;
}
export function SupportCenterView({config,availability,onClose,preview=false}:{config:SupportConfig;availability:Availability;onClose:()=>void;preview?:boolean}){
 const [categoryId,setCategoryId]=useState(""),[questionId,setQuestionId]=useState("");
 const contentRef=useRef<HTMLDivElement>(null);
 const closeRef=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(!preview)closeRef.current?.focus({preventScroll:true});},[preview]);
 const category=config.categories.find(c=>c.id===categoryId);
 const question=category?.questions.find(q=>q.id===questionId);
 const answer=question?resolveQuestion(question,config,availability):null;
 useEffect(()=>{if(contentRef.current)contentRef.current.scrollTop=0;},[categoryId,questionId]);
 function home(){setCategoryId("");setQuestionId("");}
 function choose(id:string){setCategoryId(id);setQuestionId("");}
 return <section className={styles.center} role={preview?undefined:"dialog"} aria-modal={preview?undefined:false} aria-label="MOE Destek">
  <header className={styles.header}>
   <img className={styles.logo} src={brandLogo} alt="MOE" width={58} height={28}/>
   <div className={styles.title}><h2>MOE Destek</h2><span>Yardım Merkezi</span></div>
   {!preview&&<button ref={closeRef} aria-label="Kapat" onClick={onClose}><X size={21}/></button>}
  </header>
  <div className={styles.content} ref={contentRef}>
  {!config.enabled?<div className={styles.intro}><h3>Yardım merkezi geçici olarak kapalı.</h3><p>Destek adresimizden bize ulaşabilirsin.</p></div>:!category?<>
    <div className={styles.intro}><h3>Sana nasıl yardımcı olabiliriz?</h3><p>{supportIntro}</p></div>
    <div className={styles.categories}>
     {config.categories.map(c=><button key={c.id} onClick={()=>choose(c.id)} className={styles.categoryButton}><span className={styles.icon}><CategoryIcon name={c.icon}/></span><span><strong>{c.name}</strong><small>{c.questions.length} soru</small></span><ChevronRight size={17}/></button>)}
     {!config.categories.length&&<p>Henüz hazır yardım konusu eklenmedi. Destek ekibine e-posta ile ulaşabilirsin.</p>}
    </div>
   </>:<>
    <div className={styles.breadcrumb}><button onClick={question?()=>setQuestionId(""):home}><ArrowLeft size={17}/>{question?"Sorulara dön":"Kategorilere dön"}</button><button onClick={home} aria-label="Ana menüye dön"><House size={18}/><span>Ana menü</span></button></div>
    <div className={styles.heading}><span className={styles.icon}><CategoryIcon name={category.icon}/></span><h3>{category.name}</h3></div>
    {!question?<div className={styles.questions}>{category.questions.map(q=><button key={q.id} onClick={()=>setQuestionId(q.id)}><span>{q.question}</span><ChevronRight size={17}/></button>)}{!category.questions.length&&<p>Bu kategoride henüz soru bulunmuyor.</p>}</div>:
     <article className={styles.answer}><h4>{question.question}</h4><p>{answer?.answer}</p>{answer?.link&&(preview?<span className={styles.action}>İlgili sayfaya git <ArrowUpRight size={16}/></span>:answer.link.startsWith("mailto:")?<a href={answer.link} className={styles.action}>Destek ekibine yaz <ArrowUpRight size={16}/></a>:<Link prefetch={false} href={answer.link} className={styles.action} onClick={onClose}>İlgili sayfaya git <ArrowUpRight size={16}/></Link>)}</article>}
   </>}
  </div>
  <footer className={styles.footer}><Mail size={16}/><span>Başka bir konuda yardım mı gerekiyor?{preview?<strong>{config.email}</strong>:<a href={"mailto:"+config.email}>{config.email}</a>}</span></footer>
 </section>;
}
type Catalog={config:SupportConfig;availability:Availability};
let cached:Promise<Catalog>|undefined;
let expires=0;
export function invalidateSupportClientCache(){cached=undefined;expires=0;}
function loadCatalog():Promise<Catalog>{
 if(cached&&Date.now()<expires)return cached;
 expires=Date.now()+300000;
 cached=fetch("/api/support",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error("Yardım bilgileri yüklenemedi.");return r.json() as Promise<Catalog>;}).catch(error=>{invalidateSupportClientCache();throw error;});
 return cached;
}
export default function SupportCenter({onClose}:{onClose:()=>void}){
 const [data,setData]=useState<Catalog|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{let live=true;setError(false);loadCatalog().then(d=>{if(live)setData(d)}).catch(()=>{if(live)setError(true)});return()=>{live=false};},[retry]);
 return data?<SupportCenterView {...data} onClose={onClose}/>:<section className={styles.center} role="dialog" aria-label="MOE Destek"><header className={styles.header}><div className={styles.title}><h2>MOE Destek</h2><span>Yardım Merkezi</span></div><button aria-label="Kapat" onClick={onClose}><X size={21}/></button></header><div className={styles.content}>{error?<div role="alert"><p>Destek bilgileri geçici olarak yüklenemedi.</p><button onClick={()=>setRetry(x=>x+1)}>Tekrar dene</button><p><a href={"mailto:"+supportEmail}>{supportEmail}</a></p></div>:<p role="status">Yardım bilgileri yükleniyor…</p>}</div></section>;
}
