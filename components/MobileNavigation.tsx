"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {useLayoutEffect, useRef, type CSSProperties} from "react";
import {Home, Compass, Library, History, UserRound, Shield} from "lucide-react";
import {dockActivePage,dockCollapsed,dockKeyboardOpen} from "@/lib/mobile-dock";

const mobile=[["",Home,"Ana Sayfa"],["mangalar",Compass,"Keşfet"],["kutuphanem",Library,"Kütüphanem"],["gecmis",History,"Geçmiş"],["profil",UserRound,"Profilim"],["yonetim",Shield,"Yönetim"]] as const;
const textInputs='textarea:not([readonly]):not([disabled]),input:not([readonly]):not([disabled]):not([type="button"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not([type="color"]):not([type="hidden"]):not([type="reset"]):not([type="date"]):not([type="time"]),[contenteditable="true"],[contenteditable="plaintext-only"]';

export default function MobileNavigation({page,admin}:{page:string;admin:boolean}){
  const dock=useRef<HTMLDivElement>(null);
  const resync=useRef<()=>void>(()=>{});
  const pathname=usePathname();
  const tabs=mobile.slice(0,admin?6:5);
  const active=tabs.findIndex(([path])=>path===dockActivePage(page));

  useLayoutEffect(()=>{
    const element=dock.current;
    if(!element)return;
    const mobileQuery=window.matchMedia("(max-width: 940px)");
    const viewport=window.visualViewport;
    let frame=0;
    let baseline=window.innerHeight;
    let previousWidth=window.innerWidth;
    const update=()=>{
      frame=0;
      if(!mobileQuery.matches)return;
      // Public pages use document scrolling; horizontal rails, drawers and
      // reader canvases must not change this state. Reader routes have no dock.
      const collapsed=dockCollapsed(window.scrollY,element.dataset.collapsed==="true");
      if(element.dataset.collapsed!==String(collapsed))element.dataset.collapsed=String(collapsed);
      const focused=document.activeElement instanceof HTMLElement&&document.activeElement.matches(textInputs);
      const height=viewport?.height??window.innerHeight;
      const scale=viewport?.scale??1;
      if(previousWidth!==window.innerWidth){
        previousWidth=window.innerWidth;
        baseline=window.innerHeight;
      }
      const normalizedHeight=height*Math.max(1,scale);
      if(!focused)baseline=Math.max(normalizedHeight,window.innerHeight);
      else baseline=Math.max(baseline,window.innerHeight,normalizedHeight);
      const keyboard=dockKeyboardOpen(focused,baseline,height,scale);
      if(element.dataset.keyboard!==String(keyboard))element.dataset.keyboard=String(keyboard);
    };
    const schedule=()=>{if(!frame)frame=window.requestAnimationFrame(update)};
    // A keyboard can temporarily stall animation frames on WebKit. Viewport
    // and focus changes are infrequent; handle them immediately. Scroll stays
    // coalesced into a single animation-frame callback.
    const syncNow=()=>{if(frame)window.cancelAnimationFrame(frame);update()};
    resync.current=schedule;
    update();
    window.addEventListener("scroll",schedule,{passive:true});
    window.addEventListener("resize",syncNow,{passive:true});
    window.addEventListener("pageshow",schedule);
    window.addEventListener("popstate",schedule);
    mobileQuery.addEventListener("change",syncNow);
    viewport?.addEventListener("resize",syncNow,{passive:true});
    document.addEventListener("focusin",syncNow);
    document.addEventListener("focusout",syncNow);
    return()=>{
      if(frame)window.cancelAnimationFrame(frame);
      resync.current=()=>{};
      window.removeEventListener("scroll",schedule);
      window.removeEventListener("resize",syncNow);
      window.removeEventListener("pageshow",schedule);
      window.removeEventListener("popstate",schedule);
      mobileQuery.removeEventListener("change",syncNow);
      viewport?.removeEventListener("resize",syncNow);
      document.removeEventListener("focusin",syncNow);
      document.removeEventListener("focusout",syncNow);
    };
  },[]);
  // Recheck the actual scroll position after Next's route changes/restoration,
  // without remounting the dock or resetting the moving active marker.
  useLayoutEffect(()=>{resync.current()},[pathname]);

  return <div ref={dock} className="dock" role="navigation" aria-label="Mobil gezinme"
    data-collapsed="false" data-keyboard="false" data-has-active={active>=0}
    style={{"--dock-count":tabs.length,"--dock-active":Math.max(0,active)} as CSSProperties}>
    <span className="dock-marker" aria-hidden="true"/>
    {tabs.map(([path,Icon,label],index)=><Link prefetch={false} aria-label={label} aria-current={index===active?"page":undefined} className={index===active?"active":""} key={path} href={"/"+path}>
      <span className="dock-icon"><Icon aria-hidden="true"/></span>
      <span className="dock-label" aria-hidden="true">{label}</span>
    </Link>)}
  </div>;
}
