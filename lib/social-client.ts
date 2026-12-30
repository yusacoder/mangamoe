"use client";

import {useCallback,useEffect,useRef,useState} from "react";
import {accountMarker} from "./client-session";

export type Audience = "everyone"|"followers"|"mutual"|"none";
export type SocialPreferences = {
  visibility:Audience;
  chapterVisibility:Audience;
  waves:Audience;
  introductions:Audience;
  dndUntil:string|null;
  invisible:boolean;
};
export type SocialPerson = {
  id:string;
  username:string;
  avatar?:string|null;
  banner?:string|null;
  role?:string;
  badge?:string|null;
  bio?:string|null;
  frame?:string|null;
  duties?:string[];
};
export type LiveReader = SocialPerson & {
  book:string;
  bookTitle?:string;
  chapter:string|null;
  following:boolean;
  canWave:boolean;
  canIntroduce:boolean;
};
export type Introduction = {
  id:string;
  direction:"incoming"|"outgoing";
  status:"pending"|"accepted"|"rejected"|"withdrawn"|"expired";
  book:string;
  bookTitle?:string;
  createdAt:string;
  expiresAt?:string;
  person:SocialPerson;
};
export type Wave = {
  id:string;
  direction:"incoming"|"outgoing";
  book:string;
  bookTitle?:string;
  createdAt:string;
  replied:boolean;
  canReply?:boolean;
  person:SocialPerson;
};
export type SocialSnapshot = {
  preferences:SocialPreferences;
  readers:LiveReader[];
  readerCount:number;
  reader?:LiveReader|null;
  requests:Introduction[];
  waves:Wave[];
  blocks?:{id:string;username:string}[];
  mutes?:{id:string;username:string}[];
  contactSharingAvailable:boolean;
};

class SocialError extends Error {
  constructor(public status:number,message:string){super(message);}
}
function errorMessage(status:number){
  if(status===429)return "Çok sık denedin. Biraz sonra tekrar dene.";
  if(status===401||status===403||status===409)return "Oturumunun ve gizlilik izinlerinin güncel olduğundan emin ol.";
  return "Sosyal okuma şu anda kullanılamıyor. Okumaya devam edebilirsin.";
}
async function checked(response:Response){
  if(!response.ok)throw new SocialError(response.status,errorMessage(response.status));
  return response.json();
}
export function socialError(e:unknown){
  return e instanceof SocialError ? e.message : errorMessage(0);
}
export async function socialPost(member:string,action:string,data:object={},opts?:{keepalive?:boolean}){
  return checked(await fetch("/api/social",{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    credentials:"same-origin",
    cache:"no-store",
    keepalive:opts?.keepalive,
    body:JSON.stringify({...data,action,expectedMember:member}),
  }));
}
export async function socialGet(member:string,book?:string,target?:string,signal?:AbortSignal):Promise<SocialSnapshot>{
  const query=new URLSearchParams({expectedMember:member});
  if(book)query.set("book",book);
  if(target)query.set("target",target);
  const raw=await checked(await fetch("/api/social?"+query,{credentials:"same-origin",cache:"no-store",signal}));
  if(!raw || !raw.preferences || !Array.isArray(raw.readers)||!Array.isArray(raw.requests)||!Array.isArray(raw.waves))throw new SocialError(502,errorMessage(0));
  // Deliberately discard the private-social-account payload. These screens do not collect
  // or surface Instagram/Discord usernames until verified-adult sharing exists.
  return {
    preferences:raw.preferences,
    readers:raw.readers,
    readerCount:Number.isSafeInteger(raw.readerCount)&&raw.readerCount>=raw.readers.length?raw.readerCount:raw.readers.length,
    requests:raw.requests,
    waves:raw.waves,
    reader:raw.reader,
    contactSharingAvailable:raw.contactSharingAvailable===true,
    blocks:Array.isArray(raw.blocks)?raw.blocks:[],
    mutes:Array.isArray(raw.mutes)?raw.mutes:[],
  };
}
export function isDnd(p:SocialPreferences){
  return p.dndUntil==="forever" || (!!p.dndUntil && Number.isFinite(Date.parse(p.dndUntil)) && Date.parse(p.dndUntil)>Date.now());
}
type Scope={member?:string;book?:string;target?:string;active?:boolean;poll?:boolean;config?:{url:string;key:string}};

export function useSocialSnapshot({member,book,target,active=true,poll=false,config}:Scope){
  const identity=[member,book,target].join("|");
  const [result,setResult]=useState<{identity:string;data:SocialSnapshot|null;error:string}>({identity:"",data:null,error:""});
  const [busy,setBusy]=useState(false);
  const seq=useRef(0),request=useRef<AbortController|null>(null),valid=useRef(false),currentIdentity=useRef(identity);
  const refresh=useCallback(async()=>{
    if(!member||!active||!valid.current)return;
    const id=++seq.current;
    request.current?.abort();
    const controller=new AbortController();
    request.current=controller;
    setBusy(true);
    try{
      const data=await socialGet(member,book,target,controller.signal);
      if(valid.current&&id===seq.current&&currentIdentity.current===identity)setResult({identity,data,error:""});
      if(valid.current&&id===seq.current&&currentIdentity.current===identity)return data;
    }catch(e){
      if(valid.current&&id===seq.current&&!controller.signal.aborted&&currentIdentity.current===identity)setResult({identity,data:null,error:socialError(e)});
    }finally{
      if(valid.current&&id===seq.current&&currentIdentity.current===identity){setBusy(false);request.current=null;}
    }
  },[active,book,identity,member,target]);
  useEffect(()=>{
    currentIdentity.current=identity;
    valid.current=!!member&&active;
    if(!valid.current)return;
    void refresh();
    const accountChanged=()=>{
      valid.current=false; ++seq.current; request.current?.abort();
      setResult({identity,data:null,error:"Oturum değişti. Sayfayı yenile."});setBusy(false);
    };
    const storageChanged=(e:StorageEvent)=>{if(e.key===accountMarker&&e.newValue!==member)accountChanged();};
    const onVisibility=()=>{if(document.visibilityState==="visible")void refresh();};
    window.addEventListener("moe:account-changed",accountChanged);
    window.addEventListener("storage",storageChanged);
    window.addEventListener("moe:social-changed",refresh);
    if(poll)document.addEventListener("visibilitychange",onVisibility);
    const timer=poll?setInterval(()=>{if(document.visibilityState==="visible")void refresh();},45000):undefined;
    const invalidate=()=>{valid.current=false;++seq.current;request.current?.abort();request.current=null;};
    return ()=>{
      invalidate();
      if(timer)clearInterval(timer);
      window.removeEventListener("moe:account-changed",accountChanged);window.removeEventListener("storage",storageChanged);
      window.removeEventListener("moe:social-changed",refresh);
      if(poll)document.removeEventListener("visibilitychange",onVisibility);
    };
  },[identity,active,member,poll,refresh]);
  const url=config?.url,key=config?.key;
  useEffect(()=>{
    if(!member||!active||!url||!key)return;
    let current=true,unsubscribe:(()=>void)|undefined,timer:ReturnType<typeof setTimeout>|undefined;
    import("./realtime-alerts").then(({subscribeAlerts})=>{
      if(!current)return;
      // Existing private per-user alert channel is the only realtime subscription here.
      // Re-query authorized state when an alert arrives; do not publish raw reader presence.
      unsubscribe=subscribeAlerts({url,key},member,alert=>{
        if(!("event" in alert)||typeof alert.event!=="string"||!alert.event.startsWith("social:"))return;
        clearTimeout(timer);timer=setTimeout(()=>{if(current&&document.visibilityState==="visible")void refresh();},700);
      });
    }).catch(()=>{});
    return()=>{current=false;clearTimeout(timer);unsubscribe?.();};
  },[member,active,url,key,refresh]);
  const current=member&&active&&result.identity===identity?result:null;
  return {data:current?.data||null,error:current?.error||"",loading:!!member&&active&&(busy||!current),refresh};
}
