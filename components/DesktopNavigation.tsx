"use client";

import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState,type KeyboardEvent,type ReactNode} from "react";
import Link from "next/link";
import {ChevronDown,ChevronRight,ClipboardList,Compass,FileText,History,Library,ShoppingBag,Shield,Shuffle,Trophy,Users,type LucideIcon} from "lucide-react";
import {unconfiguredHamburgerPaths,type ShellLink} from "@/lib/shell";
import {routes} from "@/lib/model";
import styles from "./DesktopNavigation.module.css";

type Shortcut={path:string;icon:LucideIcon;description:string;shortLabel?:string};
const discovery:Shortcut[]=[
  {path:"liderler",icon:Trophy,description:"En aktif okuyucuları gör",shortLabel:"Liderlik"},
  {path:"talepler",icon:ClipboardList,description:"Çeviri taleplerini keşfet",shortLabel:"Talepler"},
  {path:"ekip",icon:Users,description:"Manga Moe ekibini tanı",shortLabel:"Ekibimiz"},
  {path:"basvuru",icon:FileText,description:"Ekibe katılmak için başvur",shortLabel:"Başvuru"},
];
const account:Shortcut[]=[
  {path:"kutuphanem",icon:Library,description:"Kayıtlı serilerine dön"},
  {path:"gecmis",icon:History,description:"Kaldığın yerden devam et"},
  {path:"magaza",icon:ShoppingBag,description:"Profilini kişiselleştir",shortLabel:"Mağaza"},
];
const management:Shortcut={path:"yonetim",icon:Shield,description:"Yetkili olduğun işlemler"};
type PrimaryLink=ShellLink & {shortLabel?:string;shortcut?:Shortcut};
const prioritizedPaths=["talepler","liderler","magaza","ekip","basvuru"];
const shortcuts=[...discovery,...account];
const labelFor=(p:string)=>routes[p]||p;
const activeFor=(href:string,path:string)=>href===path||href==="/mangalar"&&path.startsWith("/manga/");

type Props={
  links:ShellLink[];
  configuredLinks:ShellLink[];
  admin:boolean;
  pathname:string;
  open:boolean;
  onOpenChange:(open:boolean)=>void;
  random:ReactNode;
};

export default function DesktopNavigation({links,configuredLinks,admin,pathname,open,onOpenChange,random}:Props){
  const primary=useRef<HTMLElement>(null),sizing=useRef<HTMLDivElement>(null);
  const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null);
  const id=useId();
  const fallbackPaths=useMemo(()=>new Set(unconfiguredHamburgerPaths(configuredLinks,admin)),[configuredLinks,admin]);
  const primaryLinks=useMemo<PrimaryLink[]>(()=>[
    ...links,
    ...prioritizedPaths.flatMap(path=>{
      const shortcut=shortcuts.find(item=>item.path===path);
      return shortcut&&fallbackPaths.has(path)?[{id:"shortcut:"+path,label:labelFor(path),href:"/"+path,enabled:true,audience:"all" as const,shortLabel:shortcut.shortLabel,shortcut}]:[];
    })
  ],[links,fallbackPaths]);
  const [fit,setFit]=useState({count:links.length,random:true});

  // Measure the available navbar space using inert labels (never overflow or cut
  // off a route). Extra configured destinations move into the desktop disclosure.
  useLayoutEffect(()=>{
    const nav=primary.current,measure=sizing.current;
    if(!nav||!measure)return;
    let frame=0;
    const calculate=()=>{
      frame=0;
      if(!nav.clientWidth)return;
      const gap=parseFloat(getComputedStyle(nav).columnGap)||0;
      const widths=Array.from(measure.children,e=>Math.ceil(e.getBoundingClientRect().width));
      let count=0,total=0;
      for(let i=0;i<primaryLinks.length;i++){
        const next=(count?gap:0)+widths[i];
        if(total+next>nav.clientWidth-1)break;
        total+=next;count++;
      }
      const showRandom=count===primaryLinks.length&&total+(count?gap:0)+(widths.at(-1)||0)<=nav.clientWidth-1;
      setFit(prev=>prev.count===count&&prev.random===showRandom?prev:{count,random:showRandom});
    };
    const update=()=>{if(!frame)frame=requestAnimationFrame(calculate);};
    calculate();
    const observer=new ResizeObserver(update);
    observer.observe(nav);observer.observe(measure);
    // Individual measurements update when a late-loading font changes label widths.
    for(const element of measure.children)observer.observe(element);
    return()=>{observer.disconnect();if(frame)cancelAnimationFrame(frame);};
  },[primaryLinks]);

  useEffect(()=>{
    const media=window.matchMedia("(max-width: 940px)");
    const resize=()=>{if(media.matches)onOpenChange(false);};
    media.addEventListener("change",resize);
    return()=>media.removeEventListener("change",resize);
  },[onOpenChange]);

  useEffect(()=>{
    if(!open)return;
    const outside=(event:Event)=>{if(event.target instanceof Node&&!root.current?.contains(event.target))onOpenChange(false);};
    const escape=(event:globalThis.KeyboardEvent)=>{
      if(event.key==="Escape"){
        event.preventDefault();onOpenChange(false);trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown",outside);
    document.addEventListener("focusin",outside);
    document.addEventListener("keydown",escape);
    return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("focusin",outside);document.removeEventListener("keydown",escape);};
  },[open,onOpenChange]);

  const openWithKeyboard=(event:KeyboardEvent<HTMLButtonElement>)=>{
    if(event.key!=="ArrowDown"&&event.key!=="ArrowUp")return;
    event.preventDefault();
    onOpenChange(true);
    requestAnimationFrame(()=>{
      const choices=menu.current?.querySelectorAll<HTMLElement>("a[href],button:not([disabled])");
      if(choices?.length)choices[event.key==="ArrowUp"?choices.length-1:0].focus();
    });
  };
  const visiblePrimary=primaryLinks.slice(0,fit.count);
  const overflow=primaryLinks.slice(fit.count).filter(link=>!link.shortcut);
  // Every shortcut goes either in the primary row or in its usual group.
  // Configured destinations keep their existing labels and visibility settings.
  const configured=new Set(configuredLinks.map(link=>link.href));
  const pinned=new Set(visiblePrimary.map(link=>link.href));
  const includeShortcut=(item:Shortcut)=>!configured.has("/"+item.path)&&!pinned.has("/"+item.path);
  const exploreItems=discovery.filter(item=>fallbackPaths.has(item.path)&&includeShortcut(item));
  const accountItems=account.filter(item=>includeShortcut(item)&&(item.path!=="magaza"||fallbackPaths.has(item.path)));
  if(admin&&fallbackPaths.has(management.path)&&includeShortcut(management))accountItems.push(management);
  const menuActive=overflow.some(link=>activeFor(link.href,pathname))||[...exploreItems,...accountItems].some(item=>activeFor("/"+item.path,pathname));
  const route=(link:PrimaryLink)=>{
    const active=activeFor(link.href,pathname);
    return <Link key={link.id} prefetch={false} href={link.href} title={link.label} aria-label={link.label} className={active?"active":""} aria-current={active?"page":undefined}>{link.shortLabel||link.label}</Link>;
  };
  const shortcut=({path,icon:Icon,description}:Shortcut)=>{
    const href="/"+path,active=activeFor(href,pathname);
    return <li key={path}><Link prefetch={false} href={href} aria-current={active?"page":undefined} onClick={()=>onOpenChange(false)} className={styles.item}>
      <span className={styles.icon}><Icon size={18} aria-hidden="true"/></span>
      <span className={styles.itemText}><strong>{labelFor(path)}</strong><small>{description}</small></span>
      <ChevronRight className={styles.itemArrow} size={15} aria-hidden="true"/>
    </Link></li>;
  };

  return <div className={styles.desktopNavigation}>
    <nav className={styles.primaryNav} ref={primary} aria-label="Ana gezinme">
      {visiblePrimary.map(route)}{fit.random&&random}
    </nav>
    <div ref={sizing} className={styles.measure} aria-hidden="true" inert>
      {primaryLinks.map(link=><span key={link.id}>{link.shortLabel||link.label}</span>)}<span><Shuffle size={17}/>Rastgele Manga</span>
    </div>
    <div className={styles.explore} ref={root}>
      <button type="button" ref={trigger} className={styles.trigger} aria-expanded={open} aria-controls={id} data-active={menuActive} onClick={()=>onOpenChange(!open)} onKeyDown={openWithKeyboard}>
        <Compass size={19} aria-hidden="true"/><span>Keşfet</span><ChevronDown className={styles.chevron} size={15} aria-hidden="true"/>
      </button>
      <div ref={menu} id={id} className={styles.dropdown} data-open={open} inert={!open} aria-label="Keşfet bağlantıları" role="region">
        <div className={styles.menuHeading}><Compass size={16} aria-hidden="true"/><span>Keşfet</span><small>Tüm diğer menü seçenekleri</small></div>
        <div className={styles.groups}>
          {!!exploreItems.length&&<section><h3>Topluluk</h3><ul>{exploreItems.map(shortcut)}</ul></section>}
          {!!accountItems.length&&<section><h3>Kişisel alan</h3><ul>{accountItems.map(shortcut)}</ul></section>}
        </div>
        {!!overflow.length&&<section className={styles.more}><h3>Diğer sayfalar</h3><ul>{overflow.map(link=><li key={link.id}><Link prefetch={false} href={link.href} aria-current={activeFor(link.href,pathname)?"page":undefined} className={styles.item} title={link.label} onClick={()=>onOpenChange(false)}><span className={styles.icon}><Compass size={18} aria-hidden="true"/></span><span className={styles.itemText}><strong>{link.label}</strong></span><ChevronRight className={styles.itemArrow} size={15} aria-hidden="true"/></Link></li>)}</ul></section>}
        {!fit.random&&<div className={styles.randomSlot}>{random}</div>}
      </div>
    </div>
  </div>;
}
