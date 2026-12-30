"use client";

import { useEffect, useState, useCallback } from "react";
import { Flag, LoaderCircle } from "lucide-react";

type Report = {id:string; target:string; username:string; reason:string; createdAt:string; resolvedAt?:string|null};
const reasons: Record<string,string> = {
  spam:"Spam", persistent:"Israrlı tanışma isteği", harassment:"Taciz",
  profile:"Uygunsuz profil", fake:"Sahte hesap", fraud:"Dolandırıcılık",
  contact:"Uygunsuz iletişim talebi", other:"Diğer",
};

export default function SocialModeration({member}:{member:string}) {
  const [opened,setOpened]=useState(false);
  const [reports,setReports]=useState<Report[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [selected,setSelected]=useState<{id:string;decision:"resolve"|"restrict"}|null>(null);
  const [reason,setReason]=useState("");
  const read=useCallback(async(signal?:AbortSignal)=>{
    setLoading(true);setError("");
    try {
      const response=await fetch("/api/social?moderation=1&expectedMember="+encodeURIComponent(member),{cache:"no-store",signal});
      if (!response.ok) throw Error();
      const body=await response.json();
      if(!Array.isArray(body.reports)) throw Error();
      if(!signal?.aborted)setReports(body.reports);
    } catch { if(!signal?.aborted){setReports([]);setError("Sosyal şikâyetler alınamadı. Yetki ve bağlantını kontrol et.");} }
    finally {if(!signal?.aborted)setLoading(false)}
  },[member]);
  useEffect(()=>{if(!opened)return;const c=new AbortController();void read(c.signal);return()=>c.abort();},[opened,read]);
  async function submit(){
    if(!selected||!reason.trim()||loading)return;
    setLoading(true);setError("");
    try {
      const response=await fetch("/api/social",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",
        body:JSON.stringify({action:"moderate",id:selected.id,decision:selected.decision,reason:reason.trim(),expectedMember:member})});
      if(!response.ok)throw Error();
      setSelected(null);setReason("");await read();
    }catch{setError("İşlem tamamlanamadı. Yetki veya kayıt durumu değişmiş olabilir.");}
    finally{setLoading(false);}
  }
  return <section className="desk-card" aria-label="Sosyal etkileşim şikâyetleri">
    <div className="desk-between"><h3><Flag size={17} aria-hidden="true"/> Sosyal etkileşim şikâyetleri</h3>
      <button type="button" aria-expanded={opened} onClick={()=>{setOpened(v=>!v);setSelected(null);setReason("")}}>{opened?"Gizle":"Şikâyetleri görüntüle"}</button>
    </div>
    {opened&&<>
      <p>Yalnızca şikâyet edilen kullanıcı ve olay türü gösterilir. Şikâyet eden kişinin kimliği ve iletişim hesapları gizlidir.</p>
      <button type="button" onClick={()=>void read()} disabled={loading}>Yenile</button>
      {loading&&<p role="status"><LoaderCircle size={14} aria-hidden="true"/> Yükleniyor…</p>}
      {error&&<p role="alert">{error}</p>}
      {!loading&&!error&&!reports.length&&<p>İncelenecek sosyal şikâyet yok.</p>}
      {reports.map(r=><article className="desk-card" key={r.id}>
        <div className="desk-between"><strong>@{r.username}</strong><span className="desk-tag">{r.resolvedAt?"İncelendi":"Bekliyor"}</span></div>
        <p>{reasons[r.reason]||"Diğer"}</p><small>{new Date(r.createdAt).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"})}</small>
        {!r.resolvedAt&&<div className="desk-line">
          <button disabled={loading} onClick={()=>{setSelected({id:r.id,decision:"resolve"});setReason("")}}>İncelendi</button>
          <button disabled={loading} onClick={()=>{setSelected({id:r.id,decision:"restrict"});setReason("")}}>24 saat etkileşim kısıtla</button>
        </div>}
        {selected?.id===r.id&&<form onSubmit={e=>{e.preventDefault();void submit()}}>
          <p>{selected.decision==="restrict"?"Bu hesap 24 saat boyunca sosyal etkileşim başlatamayacak.":"Şikâyet incelendi olarak kaydedilecek."}</p>
          <label>İşlem gerekçesi<textarea value={reason} required maxLength={500} onChange={e=>setReason(e.target.value)}/></label>
          <div className="desk-line"><button type="button" onClick={()=>setSelected(null)}>Vazgeç</button><button className="primary" disabled={loading||!reason.trim()} type="submit">Onayla</button></div>
        </form>}
      </article>)}
    </>}
  </section>;
}
