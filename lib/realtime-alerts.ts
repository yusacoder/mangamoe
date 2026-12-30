import type { RealtimeChannel } from "@supabase/supabase-js";
import { browser } from "./client";

type AlertRow = {id:string;body:string;seen:boolean};
type Listener = (alert:AlertRow)=>void;
type Connection = {
  url:string; key:string; member:string; channel:RealtimeChannel;
  remove:()=>void; listeners:Set<Listener>; recent:AlertRow[];
  idle:ReturnType<typeof setTimeout>|null;
};

let current:Connection|null=null;
function close(c:Connection){
  if(c.idle)clearTimeout(c.idle);
  c.listeners.clear();c.recent=[];
  c.remove();
  if(current===c)current=null;
}

/** One subscription per signed-in identity, with short idle grace across route transitions. */
export function subscribeAlerts(config:{url:string;key:string},member:string,listener:Listener):()=>void {
  if(current && (current.member!==member || current.url!==config.url || current.key!==config.key))close(current);
  if(!current){
    const db=browser(config);
    const channel=db.channel("moe-inbox-"+member);
    const c:Connection={url:config.url,key:config.key,member,channel,remove:()=>{void db.removeChannel(channel)},listeners:new Set(),recent:[],idle:null};
    current=c;
    channel.on("postgres_changes",{event:"INSERT",schema:"public",table:"alerts",filter:"member=eq."+member},(event: {new: Record<string,unknown>})=>{
      if(current!==c)return;
      const row=event.new as Record<string,unknown>;
      if(row.member!==member||typeof row.id!=="string"||typeof row.body!=="string"||typeof row.seen!=="boolean")return;
      if(typeof row.event==="string"&&row.event.startsWith("staff:"))window.dispatchEvent(new Event("moe:staff"));
      const item={details:row.details,id:row.id,body:row.body,seen:row.seen,created_at:typeof row.created_at==="string"?row.created_at:undefined,event:typeof row.event==="string"?row.event:undefined};
      if(c.recent.some(x=>x.id===item.id))return;
      c.recent=[item,...c.recent].slice(0,40);
      c.listeners.forEach(fn=>fn(item));
    }).subscribe();
  }
  const c=current;
  if(c.idle){clearTimeout(c.idle);c.idle=null;}
  c.listeners.add(listener);
  c.recent.forEach(listener);
  return ()=>{
    c.listeners.delete(listener);
    if(!c.listeners.size&&current===c)c.idle=setTimeout(()=>{if(!c.listeners.size&&current===c)close(c)},1800);
  };
}
export function clearAlertConnection(){if(current)close(current)}
