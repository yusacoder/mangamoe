"use client";
import {useEffect,useId,useRef,useState,type CSSProperties,type ReactNode} from "react";
import {createPortal} from "react-dom";
import Link from "next/link";
import {UserRound,Users,X,RefreshCw} from "lucide-react";
import {art} from "@/lib/model";
import type {SocialPerson} from "@/lib/social-client";
import styles from "./Social.module.css";
import {StaffBadge} from "./StaffBadge";

export function SocialAvatar({person,online=false,large=false}:{person:SocialPerson;online?:boolean;large?:boolean}){
  return <span className={styles.avatar+(large?" "+styles.largeAvatar:"")}>
    {person.avatar?<img className={styles.avatarImg} src={art(person.avatar)} alt="" loading="lazy"/>:<UserRound size={large?37:23} aria-hidden="true" />}
    {person.frame&&<img className={styles.avatarFrame} src={art(person.frame)} alt="" loading="lazy"/>}
    {online&&<span className={styles.online} aria-label="Aktif okuyucu"/>}
  </span>;
}
export function SocialName({person,self=false,onPreview}:{person:SocialPerson;self?:boolean;onPreview?:()=>void}){
  return <div className={styles.name}>
    {onPreview?<button type="button" className={styles.nameButton} onClick={onPreview} aria-label={person.username+" profil önizlemesi"}>@{person.username}</button>:<Link className={styles.name} href={"/profil/"+encodeURIComponent(person.username)} prefetch={false}>@{person.username}</Link>}
    {person.badge&&<span className={styles.badge}>{person.badge}</span>}
    {(person.role==="Kurucu"||!!person.duties?.length)&&<StaffBadge person={{role:person.role||"Üye",duties:person.duties}} full/>}
    {self&&<span className={styles.badge}>Sen</span>}
  </div>;
}
export function SocialEmpty({children}:{children:ReactNode}){
  return <div className={styles.empty}><Users size={28} aria-hidden="true"/><div>{children}</div></div>;
}
export function SocialLoading(){
  return <div role="status" aria-live="polite"><div className={styles.loadingLine}/><small className={styles.muted}>Yükleniyor…</small></div>;
}
export function SocialIssue({message,retry}:{message:string;retry?:()=>void}){
  return <div className={styles.error} role="alert">{message}{retry&&<div><button type="button" className={styles.subtle} onClick={retry}><RefreshCw size={14}/> Tekrar dene</button></div>}</div>;
}
export function useSocialClock(){
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer);},[]);
  return now;
}
export function relativeTime(value:string,now:number){
  const n=Date.parse(value);
  if(!Number.isFinite(n))return "";
  const seconds=Math.max(0,(now-n)/1000);
  if(seconds<60)return "Şimdi";
  if(seconds<3600)return Math.floor(seconds/60)+" dk önce";
  if(seconds<86400)return Math.floor(seconds/3600)+" sa önce";
  return new Date(n).toLocaleDateString("tr-TR",{day:"numeric",month:"short"});
}
export function SocialPanel({title,subTitle,onClose,children}:{title:string;subTitle?:string;onClose:()=>void;children:ReactNode}){
  const id=useId(),dialog=useRef<HTMLElement>(null),close=useRef(onClose),start=useRef<number|null>(null),skipClick=useRef(false);
  const [snap,setSnap]=useState(1);
  useEffect(()=>{close.current=onClose;},[onClose]);
  useEffect(()=>{
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const oldOverflow=document.body.style.overflow;
    document.body.style.overflow="hidden";
    const popup=dialog.current;
    popup?.focus();
    const handle=(e:KeyboardEvent)=>{
      if(e.key==="Escape"){
        e.preventDefault();e.stopImmediatePropagation();close.current();return;
      }
      if(e.key!=="Tab"||!popup)return;
      const all=Array.from(popup.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')).filter(el=>el.getClientRects().length>0);
      if(!all.length){e.preventDefault();popup.focus();return;}
      const first=all[0],last=all[all.length-1];
      if(e.shiftKey&&(document.activeElement===first||document.activeElement===popup||!popup.contains(document.activeElement))){
        e.preventDefault();last.focus();
      }else if(!e.shiftKey&&(document.activeElement===last||document.activeElement===popup||!popup.contains(document.activeElement))){
        e.preventDefault();first.focus();
      }
    };
    window.addEventListener("keydown",handle,true);
    return()=>{window.removeEventListener("keydown",handle,true);document.body.style.overflow=oldOverflow;previous?.focus({preventScroll:true});};
  },[]);
  const heights=[35,65,92];
  return createPortal(<div className={styles.overlay} onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
    <section ref={dialog} tabIndex={-1} className={styles.surface} role="dialog" aria-modal="true" aria-labelledby={id} style={{"--sheet-height":heights[snap]+"dvh"} as CSSProperties}>
      <button type="button" className={styles.sheetGrip} aria-label="Panel yüksekliğini değiştir"
        onClick={()=>{if(skipClick.current){skipClick.current=false;return;}setSnap(i=>(i+1)%heights.length);}}
        onPointerDown={e=>{skipClick.current=false;start.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId);}}
        onPointerUp={e=>{const from=start.current;start.current=null;if(from===null)return;const move=e.clientY-from;if(Math.abs(move)<25)return;skipClick.current=true;e.preventDefault();if(move>125&&snap===0){onClose();return;}setSnap(i=>Math.max(0,Math.min(2,i+(move<0?1:-1))));}}
        onPointerCancel={()=>{start.current=null;}}
        onKeyDown={e=>{if(e.key==="ArrowUp"||e.key==="ArrowDown"){e.preventDefault();setSnap(i=>Math.max(0,Math.min(2,i+(e.key==="ArrowUp"?1:-1))));}}}
      ><span>Panel boyutu</span></button>
      <header><div><p className={styles.kicker}>SOSYAL OKUMA</p><h2 id={id}>{title}</h2>{subTitle&&<p className={styles.muted}>{subTitle}</p>}</div><button className={styles.close} type="button" onClick={onClose} aria-label="Sosyal paneli kapat"><X size={21}/></button></header>
      <div className={styles.body}>{children}</div>
    </section>
  </div>,document.body);
}
