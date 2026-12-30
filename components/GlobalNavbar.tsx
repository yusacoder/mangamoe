"use client";
import Inbox from "./Inbox"
import DesktopNavigation from "./DesktopNavigation"
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname,useRouter } from "next/navigation";
import { Search,Bell,Menu,X,UserRound,Shuffle } from "lucide-react";
import { art,fold,routes } from "@/lib/model";
import { artImage } from "@/lib/responsive-art";
import { visibleShellLinks,type ShellConfig } from "@/lib/shell";
import type { ShellSnapshot,ShellSearchItem } from "@/lib/shell-state";
import { profileImageVariant } from "@/lib/profile-media";
const additional=["talepler","magaza","liderler","ekip","basvuru"];
function NavLink({href,label,active,onClick}:{href:string;label:string;active?:boolean;onClick?:()=>void}){
  return href.startsWith("/")?<Link prefetch={false} href={href} className={active?"active":""} aria-current={active?"page":undefined} onClick={onClick}>{label}</Link>:<a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick}>{label}</a>;
}
export default function GlobalNavbar({config,snapshot,items,notify}:{config:ShellConfig;snapshot:ShellSnapshot;items:ShellSearchItem[];notify:(message:string)=>void}){
  const [overlay,open]=useState<"menu"|"search"|"alerts"|"">(""),[q,query]=useState(""),[exploreOpen,setExploreOpen]=useState(false);
  const pathname=usePathname()||"/",router=useRouter(),previous=useRef(pathname),trigger=useRef<HTMLElement|null>(null),dialog=useRef<HTMLDivElement>(null);
  const links=useMemo(()=>visibleShellLinks(config.navLinks,!!snapshot.member,snapshot.admin),[config.navLinks,snapshot.member,snapshot.admin]);
  const results=useMemo(()=>items.filter(item=>item.search.includes(fold(q))).slice(0,12),[items,q]);
  const logo=<Link prefetch={false} href="/" className="logo" aria-label="Manga Moe ana sayfa"><img src={art(config.navbarLogo||"/moe-logo.svg")} alt="MOE" width={110} height={42}/></Link>;
  const close=()=>{open("");query("");setExploreOpen(false);trigger.current?.focus()};
  const start=(type:"menu"|"search"|"alerts",target:HTMLElement)=>{trigger.current=target;setExploreOpen(false);open(type)};
  useEffect(()=>{
    if(previous.current!==pathname){previous.current=pathname;open("");query("");setExploreOpen(false)}
  },[pathname]);
  useEffect(()=>{
    if(!overlay)return;
    const old=document.body.style.overflow;
    document.body.style.overflow="hidden";
    const esc=(e:KeyboardEvent)=>{
      if(e.key==="Escape"){open("");query("");trigger.current?.focus();}
      if(e.key==="Tab"&&dialog.current){
        const controls=Array.from(dialog.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled])'));
        const first=controls[0],last=controls.at(-1);
        if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}
        else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
      }
    };
    document.addEventListener("keydown",esc);
    if(overlay==="menu"||overlay==="alerts")dialog.current?.querySelector<HTMLElement>("button")?.focus();
    return()=>{document.body.style.overflow=old;document.removeEventListener("keydown",esc)}
  },[overlay]);
  const random=<button className="random" onClick={()=>{
    const choices=items.filter(x=>x.kind==="manga"&&x.href!==pathname);
    if(!choices.length){notify("Başka seri bulunmuyor.");return}
    router.push(choices[crypto.getRandomValues(new Uint32Array(1))[0]%choices.length].href);close()
  }}><Shuffle size={17}/>Rastgele Manga</button>;
  const isActive=(href:string)=>href===pathname||href==="/mangalar"&&pathname.startsWith("/manga/");
  return <>
    <header className="moe-site-header global-navbar">
      <div className="bar">{logo}<DesktopNavigation links={links} configuredLinks={config.navLinks} admin={snapshot.admin} pathname={pathname} open={exploreOpen} onOpenChange={setExploreOpen} random={random}/>
        <div className="tools">
          <button aria-label="Ara" onClick={e=>start("search",e.currentTarget)}><Search/></button>
          <Link prefetch={false} aria-label="Bildirimler" href="/bildirimler" onClick={e=>{if(snapshot.member&&window.innerWidth>=900&&!e.metaKey&&!e.ctrlKey){e.preventDefault();start("alerts",e.currentTarget)}}}><Bell/>{snapshot.alerts.some(x=>!x.seen)&&<b className="countDot">{snapshot.alerts.filter(x=>!x.seen).length}</b>}</Link>
          <Link prefetch={false} className="avatar" aria-label="Profilim" href="/profil">{snapshot.avatar?<img alt="" src={art(profileImageVariant(snapshot.avatar,256))} width={34} height={34}/>:<UserRound size={20}/>}</Link>
          <button className="hamb" aria-label="Menü" onClick={e=>start("menu",e.currentTarget)}><Menu/></button>
        </div>
      </div>
    </header>
    {overlay==="alerts"&&snapshot.member?<div className="veil inboxVeil" onClick={close}><div ref={dialog} role="dialog" aria-modal="true" className="inboxPanel" aria-label="Bildirimler" onClick={e=>e.stopPropagation()}><div className="head"><h2>Bildirimler</h2><button aria-label="Kapat" onClick={close}><X/></button></div><Inbox key={snapshot.member} member={snapshot.member} alerts={snapshot.alerts} mini/></div></div>:overlay&&<div className="veil" onClick={close}><div ref={dialog} role="dialog" aria-modal="true" aria-label={overlay==="menu"?"Menü":"Ara"} className={overlay==="menu"?"drawer":"finder"} onClick={e=>e.stopPropagation()}>
      <div className="head">{overlay==="menu"?logo:<h2>Ara</h2>}<button aria-label="Kapat" onClick={close}><X/></button></div>
      {overlay==="menu"?<>
        {links.map(link=><NavLink key={link.id} href={link.href} label={link.label} active={isActive(link.href)} onClick={close}/>)}
        {[...additional,...(snapshot.admin?["yonetim"]:[])].filter(path=>!links.some(x=>x.href==="/"+path)).map(path=><NavLink key={path} href={"/"+path} label={routes[path]} onClick={close}/>)}
        {random}
      </>:<>
        <input autoFocus value={q} onChange={e=>query(e.target.value)} placeholder="Manga veya haber ara…" aria-label="Manga veya haber ara"/>
        {results.map((item,index)=><Link prefetch={false} className="entry search-entry" key={item.kind+":"+item.id} onClick={close} href={item.href} aria-label={item.title} aria-describedby={"search-result-description-"+index}>
          <span className="search-entry-art"><img {...artImage(art(item.cover),"","84px",84,126)} alt="" loading="lazy" decoding="async"/></span>
          <span className="search-entry-copy"><strong className="search-entry-title">{item.title}</strong><span className="search-entry-description" id={"search-result-description-"+index}>{item.description||"Açıklama bulunmuyor."}</span></span>
        </Link>)}
        {!results.length&&<p>{q?"Sonuç bulunamadı.":"Henüz aranabilir içerik yok."}</p>}
      </>}
    </div></div>}
  </>;
}
