"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import dynamic from "next/dynamic";
import {MessageSquare,X,ChevronUp} from "lucide-react";
import type {Person} from "@/lib/model";
import type {DiscussionChapter,ReaderPageIdentity,ReadingCommentScope} from "@/lib/reader-discussion";
import styles from "./ReaderDiscussion.module.css";
const Discussion=dynamic(()=>import("./MangaDiscussion"),{ssr:false,loading:()=> <div className={styles.skeleton} role="status">Yorumlar yükleniyor…</div>});

export function ReaderDiscussionButton({book,open,onClick}:{book:string;open:boolean;onClick:()=>void}){
  const [count,setCount]=useState<number>();
  useEffect(()=>{
    let controller:AbortController|null=null;
    const update=()=>{
      if(document.visibilityState!=="visible"||controller)return;
      controller=new AbortController();
      const request=controller;
      fetch("/api/discussion?"+new URLSearchParams({book,countOnly:"1"}),{cache:"no-store",signal:request.signal})
        .then(r=>{if(!r.ok)throw Error("discussion");return r.json()}).then(d=>{
          if(!request.signal.aborted&&Number.isInteger(d.count))setCount(d.count);
        }).catch(()=>{}).finally(()=>{if(controller===request)controller=null});
    };
    update();const timer=window.setInterval(update,45000);
    document.addEventListener("visibilitychange",update);
    return()=>{clearInterval(timer);document.removeEventListener("visibilitychange",update);controller?.abort()};
  },[book,open]);
  return <button type="button" className={styles.trigger} aria-label={"Yorumlar"+(count===undefined?"":" ("+count+")")} title="Yorumlar" aria-expanded={open} onClick={onClick}><MessageSquare size={20}/>{count!==undefined&&<small aria-hidden="true">{count>99?"99+":count}</small>}</button>;
}
export default function ReaderDiscussion({book,chapter,pages,index,user,canModerate,onClose,onJump}:{book:string;chapter:DiscussionChapter;pages:(ReaderPageIdentity|undefined)[];index:number;user?:Person|null;canModerate?:boolean;onClose:()=>void;onJump:(index:number)=>void}){
  const [scope,setScope]=useState<ReadingCommentScope>("chapter");
  const [level,setLevel]=useState(1),[viewport,setViewport]=useState<number>(),[viewportTop,setViewportTop]=useState(0),[keyboard,setKeyboard]=useState(false),[modal,setModal]=useState(false);
  const close=useRef(onClose);useEffect(()=>{close.current=onClose},[onClose]);
  const grip=useRef<number|null>(null);
  const panel=useRef<HTMLElement>(null),closeButton=useRef<HTMLButtonElement>(null);
  const activePage=pages[index];
  const selectedScope=scope==="page"&&!activePage?"chapter":scope;
  const positions=useMemo(()=>Object.fromEntries(pages.flatMap((p,i)=>p?[[p.id,i+1]]:[])),[pages]);
  useEffect(()=>{
    const previous=document.activeElement;
    closeButton.current?.focus({preventScroll:true});
    const key=(e:KeyboardEvent)=>{
      if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close.current();return;}
      if(e.key==="Tab"&&window.innerWidth<1360&&panel.current){
        const controls=Array.from(panel.current.querySelectorAll<HTMLElement>("button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),select:not([disabled]),summary")).filter(el=>el.offsetParent!==null);
        if(!controls.length)return;
        const first=controls[0],last=controls[controls.length-1],focused=document.activeElement;
        if(!panel.current.contains(focused)||(e.shiftKey&&focused===first)||(!e.shiftKey&&focused===last)){
          e.preventDefault();(e.shiftKey?last:first).focus({preventScroll:true});
        }
      }
    };
    const update=()=>{
      const visual=window.visualViewport, height=visual?.height||window.innerHeight;
      setViewport(height);setViewportTop(visual?.offsetTop||0);setModal(window.innerWidth<1360);
      setKeyboard(window.innerWidth<=680&&window.innerHeight-height>100);
    };
    update();window.visualViewport?.addEventListener("resize",update);window.visualViewport?.addEventListener("scroll",update);
    window.addEventListener("resize",update);
    window.addEventListener("keydown",key,true);
    return()=>{
      window.removeEventListener("keydown",key,true);
      window.visualViewport?.removeEventListener("resize",update);window.visualViewport?.removeEventListener("scroll",update);
      window.removeEventListener("resize",update);
      if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true});
    };
  },[]);
  function resize(direction:number){
    if(direction<0&&level===0){onClose();return;}
    setLevel(n=>Math.min(2,Math.max(0,n+direction)));
  }
  return <>
    <div className={styles.backdrop} aria-hidden="true" onClick={onClose}/>
    <aside ref={panel} className={styles.sheet} role="dialog" aria-modal={modal} aria-label="Manga yorumları" style={{"--sheet-level":keyboard ? .96 : [.35,.65,.92][level],"--reader-vh":viewport?viewport+"px":"100dvh","--reader-vtop":viewportTop+"px"} as React.CSSProperties}>
      <button type="button" aria-label="Yorum paneli yüksekliği" className={styles.grip}
        onPointerDown={e=>{grip.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId)}}
        onPointerUp={e=>{if(grip.current===null)return;const dy=e.clientY-grip.current;grip.current=null;if(dy>165){onClose();return;}if(dy>40)resize(-1);else if(dy< -40)resize(1);else setLevel(n=>(n+1)%3)}}
        onPointerCancel={()=>{grip.current=null}} onClick={e=>{if(e.detail===0)setLevel(n=>(n+1)%3)}} onKeyDown={e=>{if(e.key==="ArrowUp"){e.preventDefault();resize(1)}if(e.key==="ArrowDown"){e.preventDefault();resize(-1)}}}><span/><ChevronUp size={13}/></button>
      <header className={styles.head}><div><h2><MessageSquare size={20}/> Yorumlar</h2><small>Bölüm {chapter.label} · Sayfa {index+1}</small></div><button ref={closeButton} type="button" aria-label="Yorumları kapat" onClick={onClose}><X size={21}/></button></header>
      <div className={styles.tabs} role="group" aria-label="Yorum kategorisi">
        {([["all","Tümü"],["chapter","Bu Bölüme Özel"],["page","Bu Panele Özel"]] as const).map(([key,label])=><button type="button" key={key} aria-pressed={selectedScope===key} disabled={key==="page"&&!activePage} onClick={()=>setScope(key)}>{label}</button>)}
      </div>
      <div className={styles.scope}>{selectedScope==="all"?"Bu mangadaki bütün tartışmalar.":selectedScope==="chapter"?"Bölüm "+chapter.label+" hakkında konuşuyorsunuz.":"Bölüm "+chapter.label+" · Sayfa "+(index+1)+" hakkında konuşuyorsunuz."}</div>
      <Discussion book={book} user={user} canModerate={canModerate} reader={{anchor:{scope:selectedScope,chapter,page:activePage,position:index+1},pagePositions:positions,onNavigate:id=>{const i=positions[id];if(i){onJump(i-1);onClose()}}}}/>
    </aside>
  </>;
}
