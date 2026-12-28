"use client";
import {useRef,useState,useEffect,useCallback} from "react";
import dynamic from "next/dynamic";
import { Headphones,X } from "lucide-react";
import styles from "./Support.module.css";
const Center=dynamic(()=>import("./SupportCenter"),{ssr:false,loading:()=> <div className={styles.wait} role="status">MOE Destek yükleniyor…</div>});
export default function SupportLauncher({enabled=true,launcherHidden=false}:{enabled?:boolean;launcherHidden?:boolean}){
 const [open,setOpen]=useState(false);
 const launcher=useRef<HTMLButtonElement>(null);
 const previous=useRef<HTMLElement|null>(null);
 const close=useCallback(()=>{setOpen(false);(previous.current||launcher.current)?.focus();},[]);
 const show=useCallback(()=>{previous.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setOpen(true);},[]);
 useEffect(()=>{
  if(!enabled)return;
  window.addEventListener("moe:help-open",show);
  return()=>window.removeEventListener("moe:help-open",show);
 },[enabled,show]);
 useEffect(()=>{
  if(!open)return;
  const key=(e:KeyboardEvent)=>{if(e.key==="Escape")close();};
  document.addEventListener("keydown",key);
  return()=>document.removeEventListener("keydown",key);
 },[open,close]);
 if(!enabled)return null;
 return <aside className={styles.host} aria-label="MOE Destek">
  {(!launcherHidden||open)&&<button ref={launcher} type="button" className={styles.launcher} aria-expanded={open} aria-controls="moe-support-panel" aria-label={open?"MOE Destek penceresini kapat":"MOE Destek penceresini aç"} onClick={open?close:show}>{open?<X size={24}/>:<Headphones size={24}/>}<span>Destek</span></button>}
  {open&&<div id="moe-support-panel" className={styles.panel}><Center onClose={close}/></div>}
 </aside>;
}
