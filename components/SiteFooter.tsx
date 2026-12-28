"use client";
import Link from "next/link";
import { ArrowUp, Mail, ChevronDown } from "lucide-react";
import {useState} from "react";
import { art } from "@/lib/model";
import { type ShellConfig,visibleShellLinks,visibleShellSocials } from "@/lib/shell";

export default function GlobalFooter({config,signedIn,admin,supportEnabled}:{config:ShellConfig;signedIn:boolean;admin:boolean;supportEnabled:boolean}){
  const [expanded,setExpanded]=useState<Record<string,boolean>>({});
  const columns=config.footerColumns.filter(x=>x.enabled);
  const social=visibleShellSocials(config.socials);
  const email=<a className="moe-footer-email" href={"mailto:"+config.supportEmail}><Mail size={15} aria-hidden="true"/>{config.supportEmail}</a>;
  return <footer className="moe-footer global-footer" aria-label="Alt bilgiler">
    <div className="moe-footer-grid" style={{"--footer-columns":Math.max(1,columns.length)} as React.CSSProperties}>
      <div className="moe-footer-brand">
        <Link prefetch={false} href="/" className="logo" aria-label="Manga Moe ana sayfa"><img src={art(config.footerLogo||"/moe-logo.svg")} alt="MOE" width={110} height={43}/></Link>
        <p>{config.brandDescription}</p>
        <Link prefetch={false} href="/hakkimizda">Manga Moe hakkında</Link>
        {!columns.some(x=>x.id==="support")&&email}
        {social.length>0&&<div className="moe-footer-socials">{social.map(link=><a key={link.id} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>)}</div>}
      </div>
      {columns.map(column=><div className="moe-footer-column" key={column.id} data-expanded={!!expanded[column.id]}>
        <h2>{column.title}</h2>
        <button type="button" className="moe-footer-toggle" aria-expanded={!!expanded[column.id]} aria-controls={"moe-footer-"+column.id} onClick={()=>setExpanded(old=>({...old,[column.id]:!old[column.id]}))}>{column.title}<ChevronDown size={16} aria-hidden="true"/></button>
        <div className="moe-footer-column-content" id={"moe-footer-"+column.id}><ul>{visibleShellLinks(column.links,signedIn,admin).map(link=><li key={link.id}>
          {link.href==="/yardim#moe-destek"&&supportEnabled?<button type="button" className="moe-footer-help" onClick={()=>window.dispatchEvent(new Event("moe:help-open"))}>{link.label}</button>:<Link prefetch={false} href={link.href}>{link.label}</Link>}
        </li>)}</ul></div>
        {column.id==="support"&&email}
      </div>)}
    </div>
    <div className="moe-footer-bottom">
      <span>© {new Date().getUTCFullYear()} Manga Moe. Tüm hakları saklıdır.</span>
      <button type="button" onClick={()=>window.scrollTo({top:0,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"})}><ArrowUp aria-hidden="true" size={16}/> Yukarı çık</button>
    </div>
  </footer>;
}
