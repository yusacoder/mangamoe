"use client";
import {useRef,useState,useEffect} from "react";
import dynamic from "next/dynamic";
import { MessageCircleQuestion, X } from "lucide-react";
import styles from "./Support.module.css";
const Chat=dynamic(()=>import("./SupportChat"),{ssr:false,loading:()=> <div className={styles.wait} role="status">MOE Destek yükleniyor…</div>});
export default function SupportLauncher({enabled=true}:{enabled?:boolean}){
 const [open,setOpen]=useState(false),[started,setStarted]=useState(false);
 const launcher=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  if(!open)return;
  const close=(e:KeyboardEvent)=>{if(e.key==="Escape"){setOpen(false);launcher.current?.focus();}};
  document.addEventListener("keydown",close);
  return()=>document.removeEventListener("keydown",close);
 },[open]);
 if(!enabled)return null;
 return <aside className={styles.host} aria-label="MOE Destek">
  <button ref={launcher} type="button" className={styles.launcher} aria-expanded={open} aria-controls="moe-support-panel" aria-label={open?"MOE Destek penceresini küçült":"MOE Destek penceresini aç"} onClick={()=>{setStarted(true);setOpen(v=>!v);}}>{open?<X size={24}/>:<MessageCircleQuestion size={25}/>}<span className={styles.launcherLabel}>Destek</span></button>
  {started&&<div id="moe-support-panel" hidden={!open} className={styles.panel}><Chat visible={open} onMinimize={()=>{setOpen(false);launcher.current?.focus();}} onClose={()=>{setStarted(false);setOpen(false);launcher.current?.focus();}}/></div>}
 </aside>;
}
