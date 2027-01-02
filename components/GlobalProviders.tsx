"use client";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { type ShellSnapshot, type ShellSearchItem } from "@/lib/shell-state";
import { parseShellConfig } from "@/lib/shell";
import GlobalNavbar from "./GlobalNavbar";
import MobileNavigation from "./MobileNavigation";
import GlobalFooter from "./SiteFooter";
import SupportLauncher from "./SupportLauncher";

type Actions={publish:(snapshot:ShellSnapshot,items:ShellSearchItem[])=>void;notify:(message:string)=>void};
const ActionsContext=createContext<Actions>({publish:()=>{},notify:()=>{}});
const InboxContext=createContext<{member:string|null;alerts:ShellSnapshot["alerts"]}>({member:null,alerts:[]});
export function useGlobalActions(){return useContext(ActionsContext)}
export function useGlobalInbox(){return useContext(InboxContext)}

export default function GlobalProviders({initial,children}:{initial:ShellSnapshot;children:ReactNode}){
  const [shell,setShell]=useState(initial),[items,setItems]=useState<ShellSearchItem[]>([]),[toast,notify]=useState(""),[footerVisible,setFooterVisible]=useState(false);
  const router=useRouter();
  const pathname=usePathname()||"/";
  const page=pathname.split("/")[1]||"",adminPage=page==="yonetim";
  const maintenance=shell.settings.maintenance==="Evet"&&!shell.owner&&!["profil","yonetim"].includes(page);
  // The server validates identity on each content request. The persistent root
  // uses that snapshot for display only; it grants no permissions.
  const sync=useCallback((next:ShellSnapshot)=>{
    setShell(old=>{
      if(JSON.stringify(old)===JSON.stringify(next))return old;
      return next;
    });
  },[]);
  const publish=useCallback((snapshot:ShellSnapshot,list:ShellSearchItem[])=>{
    sync(snapshot);
    setItems(old=>JSON.stringify(old)===JSON.stringify(list)?old:list);
  },[sync]);
  useLayoutEffect(()=>sync(initial),[initial,sync]);
  useEffect(()=>{
    if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js", {updateViaCache:"none"}).catch(()=>{});
    const reset=()=>window.location.reload();
    window.addEventListener("moe:account-changed",reset);
    return()=>window.removeEventListener("moe:account-changed",reset);
  },[]);
  const member=shell.member,url=shell.config?.url,key=shell.config?.key;
  useEffect(()=>{
    if(!member||!url||!key)return;
    let current=true,unsubscribe:undefined|(()=>void),refreshTimer:ReturnType<typeof setTimeout>|undefined;
    import("@/lib/realtime-alerts").then(({subscribeAlerts})=>{
      if(!current)return;
      unsubscribe=subscribeAlerts({url,key},member,alert=>{
        setShell(old=>old.member!==member||old.alerts.some(x=>x.id===alert.id)?old:{...old,alerts:[alert,...old.alerts].slice(0,100)});
        if("event" in alert && typeof alert.event==="string" && /^manga-(?:reply|mention|like):/.test(alert.event)){clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>{if(current)router.refresh()},500);}
      });
    }).catch(()=>{});
    return()=>{current=false;clearTimeout(refreshTimer);unsubscribe?.()};
  },[member,url,key,router]);
  useEffect(()=>{
    if(!toast)return;
    const timeout=setTimeout(()=>notify(""),3200);
    return()=>clearTimeout(timeout);
  },[toast]);
  useEffect(()=>{
    if(!("IntersectionObserver" in window))return;
    const footer=document.querySelector(".moe-public-layout > footer");
    if(!footer)return;
    const watcher=new IntersectionObserver(([entry])=>setFooterVisible(entry.isIntersecting),{threshold:0});
    watcher.observe(footer);
    return()=>watcher.disconnect();
  },[maintenance]);
  const actions=useMemo(()=>({publish,notify}),[publish]);
  const inbox=useMemo(()=>({member:shell.member,alerts:shell.alerts}),[shell.member,shell.alerts]);
  const config=useMemo(()=>parseShellConfig(shell.settings.shellConfig,shell.settings),[shell.settings]);
  return <ActionsContext.Provider value={actions}><InboxContext.Provider value={inbox}>
    <div className="moe-public-layout" data-footer-visible={footerVisible}>
      {!maintenance&&<GlobalNavbar config={config} snapshot={shell} items={items} notify={notify}/>}
      <div className="moe-public-content">{children}</div>
      {!maintenance&&<>
        <GlobalFooter config={config} signedIn={!!shell.member} admin={shell.admin} supportEnabled={shell.supportEnabled}/>
        <MobileNavigation page={page} admin={shell.admin}/>
        {!adminPage&&<SupportLauncher enabled={shell.supportEnabled} launcherHidden={footerVisible}/>}
      </>}
      {toast&&<div className="toast" role="status">{toast}</div>}
    </div>
  </InboxContext.Provider></ActionsContext.Provider>
}
