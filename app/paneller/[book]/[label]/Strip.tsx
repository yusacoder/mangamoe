"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import {accountMarker} from "@/lib/client-session";
import styles from "./strip.module.css";
import dynamic from "next/dynamic";
import {ReaderDiscussionButton} from "@/components/ReaderDiscussion";
import type {Person} from "@/lib/model";
import type {ReaderPageIdentity} from "@/lib/reader-discussion";
const ReaderSocial=dynamic(()=>import("@/components/ReaderSocial"),{ssr:false});
const ReaderDiscussion=dynamic(()=>import("@/components/ReaderDiscussion"),{ssr:false,loading:()=> <p role="status">Yorumlar yükleniyor…</p>});
function Panel({ url, n, eager }: { url: string; n: number; eager:boolean }) {
  const [failed, fail] = useState(false);
  if (failed)
    return (
      <button className="chip" onClick={() => fail(false)}>
        Sayfa {n} yüklenemedi · Tekrar dene
      </button>
    );
  return (
    <img
      src={url}
      loading={eager || n < 3 ? "eager" : "lazy"}
      alt={"Sayfa " + n}
      onError={() => fail(true)}
    />
  );
}
type Pending={page:number;time:number;pending:boolean};
export default function Strip({
  title, book, label, urls, prev, next, member, user, pageIdentities, ticket, config, savedPage=0,savedTime=0,cutoff=0,restart=false,
}: {
  title: string; book: string; label: string; urls: string[]; prev: string; next: string;
  member?:string; user?:Person; config?:{url:string;key:string}; pageIdentities:ReaderPageIdentity[]; ticket?:string; savedPage?:number; savedTime?:number; cutoff?:number; restart?:boolean;
}) {
  const [page, set] = useState(Math.max(1,Math.min(urls.length,savedPage+1)));
  const [priority, setPriority]=useState(page);
  const [status,setStatus]=useState("");
  const [comments,discuss]=useState(false),[socialOpen,setSocialOpen]=useState(false);
  const socialToolbar=useRef<HTMLDivElement>(null);
  const socialChanged=useCallback((open:boolean)=>{setSocialOpen(open);if(open)discuss(false);},[]);
  const root=useRef<HTMLElement>(null);
  const jump=useRef<(page:number)=>void>(()=>{});
  // Never use the old account-agnostic key for a signed-in account.
  const key=member?"moe:recent:panel:"+member+":"+book+":"+label:"moe:panel:"+book+":"+label;
  useEffect(() => {
    if (!urls.length||!root.current) return;
    const host=root.current;
    const nodes=Array.from(host.querySelectorAll<HTMLElement>("[data-panel]"));
    let active=true, restoring=true, target=restart?0:savedPage;
    const readPending=():Pending|null=>{try{return JSON.parse(localStorage.getItem(key)||"null")}catch{return null}};
    if(member&&!restart){
      const pending=readPending();
      if(pending?.pending&&Number.isInteger(pending.page)&&pending.time>Math.max(savedTime,cutoff))target=pending.page;
    }else if(!member&&!restart){try{target=Number(localStorage.getItem(key)||1)-1}catch{}}
    const panelId=new URLSearchParams(location.search).get("panel");
    if(panelId){
      const explicit=pageIdentities.findIndex(p=>p.id===panelId);
      if(explicit>=0)target=explicit;
      else setStatus("Bağlantıdaki sayfa bu sürümde bulunamadı.");
    }
    if(/^#yorum-[a-f0-9-]{36}/.test(location.hash))discuss(true);
    target=Math.max(0,Math.min(nodes.length-1,Number.isFinite(target)?target:0));
    setPriority(target+1);set(target+1);
    let current:Pending|null=null, sent=0, busy=false;
    const visible=new Set<HTMLElement>();
    const persistLocal=(p:Pending)=>{try{localStorage.setItem(key,member?JSON.stringify(p):String(p.page+1))}catch{}};
    const send=(force=false)=>{
      if(!active||!member||!ticket||!current||current.time===sent||(busy&&!force))return;
      const snapshot=current;
      busy=true;
      fetch("/api/mutate",{method:"POST",keepalive:true,headers:{"Content-Type":"application/json"},body:JSON.stringify({op:"panelProgress",expectedMember:member,ticket,page:snapshot.page,time:snapshot.time})})
      .then(async r=>{if(!r.ok)throw Error("progress");await r.json();sent=Math.max(sent,snapshot.time);if(active){const local=readPending();if(local?.time===snapshot.time)persistLocal({...snapshot,pending:false});setStatus("")}})
      .catch(()=>{if(active)setStatus("Konum bu cihaza kaydedildi. Bağlantıda tekrar deneniyor.")})
      .finally(()=>{busy=false});
    };
    let restoreTimer=0,frame=0;
    const restore=()=>{
      if(!active||!restoring)return;
      nodes[target]?.scrollIntoView({block:"start"});
    };
    // Preserve the selected page while placeholder image dimensions settle.
    const resize=typeof ResizeObserver==="undefined"?null:new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(restore)});
    function choose(n:number){
      target=Math.max(0,Math.min(nodes.length-1,n-1));restoring=true;setPriority(target+1);set(target+1);
      nodes[target]?.scrollIntoView({block:"start"});
      clearTimeout(restoreTimer);restoreTimer=window.setTimeout(restore,700);
    }
    jump.current=choose;
    for(const n of nodes)resize?.observe(n);
    requestAnimationFrame(()=>choose(target+1));
    const stopRestore=()=>{restoring=false;clearTimeout(restoreTimer)};
    window.addEventListener("wheel",stopRestore,{passive:true});window.addEventListener("touchstart",stopRestore,{passive:true});window.addEventListener("keydown",stopRestore);
    const observer=new IntersectionObserver(entries=>{
      for(const e of entries){const el=e.target as HTMLElement;if(e.isIntersecting)visible.add(el);else visible.delete(el)}
    },{threshold:0,rootMargin:"-75px 0px 0px 0px"});
    for(const node of nodes)observer.observe(node);
    const sample=()=>{
      if(!active||document.visibilityState!=="visible")return;
      if(restoring){
        const intended=nodes[target]?.querySelector("img");
        if(!intended?.complete||!intended.naturalWidth){restore();return;}
        restore();restoring=false;
      }
      const center=(window.innerHeight+75)/2;
      const candidates=[...visible].filter(el=>{
        const img=el.querySelector("img"),r=el.getBoundingClientRect();
        return img?.complete&&img.naturalWidth>0&&Math.min(r.bottom,window.innerHeight)-Math.max(r.top,75)>=Math.min(120,r.height*.25);
      });
      if(!candidates.length)return;
      const distance=(el:HTMLElement)=>{const r=el.getBoundingClientRect();return Math.max(r.top-center,center-r.bottom,0)};
      const el=candidates.reduce((a,b)=>distance(a)<=distance(b)?a:b);
      const n=Number(el.dataset.panel)-1;
      if(current?.page===n)return;
      current={page:n,time:Date.now(),pending:true};set(n+1);persistLocal(current);
      if(!sent)send();
    };
    const sampleTimer=setInterval(sample,1000),saveTimer=setInterval(()=>send(),7500);
    function onVisibility(){if(document.visibilityState==="hidden")send(true)}
    function exit(){send(true)}
    function online(){send()}
    const accountChanged=()=>{active=false;window.location.reload()};
    const storageChanged=(event:StorageEvent)=>{if(member&&event.key===accountMarker&&event.newValue!==member)accountChanged()};
    if(member){
      window.addEventListener("moe:account-changed",accountChanged);window.addEventListener("storage",storageChanged);
    }
    document.addEventListener("visibilitychange",onVisibility);window.addEventListener("pagehide",exit);window.addEventListener("online",online);
    return ()=>{
      send(true);active=false;
      observer.disconnect();resize?.disconnect();cancelAnimationFrame(frame);clearTimeout(restoreTimer);clearInterval(sampleTimer);clearInterval(saveTimer);
      window.removeEventListener("wheel",stopRestore);window.removeEventListener("touchstart",stopRestore);window.removeEventListener("keydown",stopRestore);
      window.removeEventListener("moe:account-changed",accountChanged);window.removeEventListener("storage",storageChanged);
      document.removeEventListener("visibilitychange",onVisibility);window.removeEventListener("pagehide",exit);window.removeEventListener("online",online);
      visible.clear();
    };
  }, [key, urls,member,ticket,savedPage,savedTime,cutoff,restart,pageIdentities]);
  return (
    <main ref={root} className={styles.reader} data-discussion-shift={comments||socialOpen}>
      <div className={styles.bar} ref={socialToolbar}>
        <Link prefetch={false} href={"/manga/" + book} aria-label="Seriye dön"><ArrowLeft /></Link>
        <div><strong>{title}</strong><small>Bölüm {label}</small>{status&&<small role="status">{status}</small>}</div>
        {!!urls.length && (
          <select aria-label="Sayfaya git" value={page} onChange={(e)=>jump.current(Number(e.target.value))}>
            {urls.map((_, i) => (<option key={i} value={i + 1}>{i + 1} / {urls.length}</option>))}
          </select>
        )}
        {!!urls.length&&<ReaderDiscussionButton book={book} open={comments} onClick={()=>discuss(v=>!v)}/>}
      </div>
      {!urls.length && (<p>Bu bölümün tam sayfa listesi alınamadı.{" "}<button className="chip" onClick={() => location.reload()}>Yeniden dene</button></p>)}
      {urls.map((url, i) => (
        <div id={"p" + (i + 1)} data-panel={i + 1} key={url}>
          <Panel n={i + 1} url={url} eager={Math.abs(i+1-priority)<=1} />
        </div>
      ))}
      <div className={styles.end}>
        {prev && (<Link prefetch={false} className="btn ghost" href={prev}><ChevronLeft /> Önceki bölüm</Link>)}
        {next && (<Link prefetch={false} className="btn" href={next}>Sonraki bölüm <ChevronRight /></Link>)}
      </div>
      {!!urls.length&&<ReaderSocial member={member} book={book} title={title} chapter={label} ticket={ticket} config={config} toolbarRef={socialToolbar} forceClose={comments} onOpenChange={socialChanged}/>}
      {comments&&!!urls.length&&<ReaderDiscussion book={book} chapter={{kind:"external",ref:label,label}} pages={pageIdentities} index={page-1} user={user} onClose={()=>discuss(false)} onJump={i=>jump.current(i+1)}/>}
    </main>
  );
}
