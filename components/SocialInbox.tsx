"use client";
import {useState} from "react";
import Link from "next/link";
import {Hand,MoreHorizontal,ShieldCheck,UserRoundCheck} from "lucide-react";
import {art} from "@/lib/model";
import {type Introduction,type Wave,type SocialSnapshot,socialError,socialPost,useSocialSnapshot} from "@/lib/social-client";
import {relativeTime,SocialAvatar,SocialEmpty,SocialIssue,SocialLoading,SocialName,useSocialClock} from "./SocialUI";
import styles from "./Social.module.css";

const statuses:Record<Introduction["status"],string>={pending:"Beklemede",accepted:"Kabul edildi",rejected:"Reddedildi",withdrawn:"Geri çekildi",expired:"Süresi doldu"};
const reportReasons=[["spam","Spam"],["persistent","Israrlı tanışma isteği"],["harassment","Taciz"],["profile","Uygunsuz profil"],["fake","Sahte hesap"],["fraud","Dolandırıcılık"],["contact","Uygunsuz iletişim talebi"],["other","Diğer"]] as const;
type Refresh=()=>Promise<SocialSnapshot|undefined>;
function IntroductionCard({request,member,refresh,now}:{request:Introduction;member:string;refresh:Refresh;now:number}){
  const [deferred,setDeferred]=useState(false),[busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[menu,setMenu]=useState(false),[mode,setMode]=useState<"block"|"report"|null>(null),[reason,setReason]=useState("");
  const incoming=request.direction==="incoming",pending=request.status==="pending"&&(!request.expiresAt||Date.parse(request.expiresAt)>now);
  async function act(action:string,payload:object,message:string){
    if(busy)return;
    setBusy(action);setError("");setNotice("");
    try{await socialPost(member,action,payload);setMenu(false);setMode(null);setNotice(message);await refresh();}
    catch(e){setError(socialError(e));}finally{setBusy("");}
  }
  if(deferred&&pending)return <article className={styles.note}><div className={styles.row}><SocialAvatar person={request.person}/><div className={styles.flex}><SocialName person={request.person}/><p className={styles.muted}>Tanışma isteği bekliyor.</p></div><button className={styles.button} type="button" onClick={()=>setDeferred(false)}>Görüntüle</button></div></article>;
  return <article className={styles.requestCard}>
    <div className={styles.banner}>{request.person.banner&&<img src={art(request.person.banner)} alt="" loading="lazy"/>}</div>
    <div className={styles.requestBody}>
      <SocialAvatar person={request.person} large/>
      <SocialName person={request.person}/>
      <span className={styles.status}>{request.status==="pending"&&!pending?"Süresi doldu":statuses[request.status]||"—"}</span>
      {request.person.bio&&<p className={styles.muted}>{request.person.bio}</p>}
      <h3>{incoming?(pending?"Seninle tanışmak istiyor!":request.status==="accepted"?"Tanışma isteğini kabul ettin.":"Gelen tanışma isteği"):(request.status==="accepted"?"Tanışma isteğini kabul etti!":"Tanışma isteği gönderdin.")}</h3>
      <p className={styles.muted}>Ortak manga: <Link href={"/manga/"+encodeURIComponent(request.book)} prefetch={false} className={styles.settingsLink}>{request.bookTitle||"Seriyi görüntüle"}</Link> · {relativeTime(request.createdAt,now)}</p>
      {incoming&&pending&&<p>Ortak ilgileriniz var. Arkadaşlık isteğini kabul etmek veya reddetmek tamamen sana bağlı.</p>}
      {request.status==="accepted"&&<div className={styles.contactNote}><ShieldCheck size={15}/> Bu istek herhangi bir iletişim bilgisi paylaşmadı. Özel iletişim bilgilerini korumak için bu özellikte paylaşım şu anda açık değil.</div>}
      <div className={styles.actions}>
        <Link href={"/profil/"+encodeURIComponent(request.person.username)} className={styles.button} prefetch={false}>Profili Görüntüle</Link>
        {incoming&&pending&&<><button className={styles.primary} disabled={!!busy} type="button" onClick={()=>void act("respond",{id:request.id,decision:"accepted"},"Tanışma isteği kabul edildi.")}><UserRoundCheck size={17}/> Kabul Et</button><button className={styles.button} type="button" onClick={()=>setDeferred(true)}>Şimdi Değil</button><button className={styles.danger} disabled={!!busy} type="button" onClick={()=>void act("respond",{id:request.id,decision:"rejected"},"Tanışma isteği reddedildi.")}>Reddet</button></>}
        {!incoming&&pending&&<button className={styles.button} type="button" disabled={!!busy} onClick={()=>void act("withdraw",{id:request.id},"İstek geri çekildi.")}>İsteği Geri Çek</button>}
        <button type="button" className={styles.subtle} aria-expanded={menu} aria-label="Diğer tanışma işlemleri" onClick={()=>{setMenu(v=>!v);setMode(null);}}><MoreHorizontal size={18}/></button>
      </div>
      {menu&&<div className={styles.menu}>
        <button className={styles.button} type="button" onClick={()=>setMode("block")}>Engelle</button>
        <button className={styles.button} type="button" disabled={!!busy} onClick={()=>void act("mute",{target:request.person.id},"Kullanıcı sessize alındı.")}>Sessize Al</button>
        <button className={styles.danger} type="button" onClick={()=>setMode("report")}>Şikâyet Et</button>
      </div>}
      {mode==="block"&&<div className={styles.consent}><strong>Bu kullanıcı engellensin mi?</strong><p className={styles.muted}>Sosyal etkileşimler ve bekleyen istekler sonlandırılır.</p><div className={styles.actions}><button className={styles.button} type="button" onClick={()=>setMode(null)}>Vazgeç</button><button className={styles.danger} disabled={!!busy} type="button" onClick={()=>void act("block",{target:request.person.id},"Kullanıcı engellendi.")}>Engelle</button></div></div>}
      {mode==="report"&&<div className={styles.consent}><label>Şikâyet kategorisi<select aria-label="Şikâyet kategorisi" value={reason} onChange={e=>setReason(e.target.value)}><option value="">Seçiniz</option>{reportReasons.map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label><div className={styles.actions}><button className={styles.button} type="button" onClick={()=>setMode(null)}>Vazgeç</button><button className={styles.danger} disabled={!!busy||!reason} type="button" onClick={()=>void act("report",{target:request.person.id,reason},"Şikâyetin iletildi.")}>Gönder</button></div></div>}
      {error&&<SocialIssue message={error}/>}
      {notice&&<p className={styles.success} role="status">{notice}</p>}
    </div>
  </article>;
}
function WaveCard({wave,member,refresh,now}:{wave:Wave;member:string;refresh:Refresh;now:number}){
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[replied,setReplied]=useState(false);
  async function reply(){
    if(busy||replied||!wave.canReply)return;
    setBusy(true);setError("");
    try{await socialPost(member,"replyWave",{id:wave.id});setReplied(true);await refresh();}
    catch(e){setError(socialError(e));}finally{setBusy(false);}
  }
  return <article className={styles.waveCard}>
    <div className={styles.row}><SocialAvatar person={wave.person}/><div className={styles.flex}><SocialName person={wave.person}/><p>{wave.direction==="incoming"?"Sana el salladı.":"El salladın."} <Hand size={16} aria-hidden="true"/></p><p className={styles.muted}>{wave.bookTitle||"Ortak manga"} · {relativeTime(wave.createdAt,now)}</p></div></div>
    <div className={styles.actions}>
      <Link href={"/profil/"+encodeURIComponent(wave.person.username)} className={styles.button} prefetch={false}>Profili Görüntüle</Link>
      {wave.canReply&&wave.direction==="incoming"&&!wave.replied&&<button className={styles.primary} type="button" disabled={busy||replied} onClick={()=>void reply()}>{replied?"Geri el salladın":"Geri El Salla"}</button>}
    </div>
    {error&&<SocialIssue message={error}/>}
  </article>;
}
export default function SocialInbox({member,config}:{member:string;config?:{url:string;key:string}}){
  const social=useSocialSnapshot({member,config,poll:true});
  return <SocialInboxContent member={member} {...social}/>;
}
export function SocialInboxContent({member,data,loading,error,refresh}:{member:string;data:SocialSnapshot|null;loading:boolean;error:string;refresh:Refresh}){
  const now=useSocialClock();
  const [tab,setTab]=useState<"incoming"|"outgoing"|"accepted"|"waves">("incoming");
  const requests=data?.requests||[],pending=requests.filter(r=>r.direction==="incoming"&&r.status==="pending"&&(!r.expiresAt||Date.parse(r.expiresAt)>now)).length;
  const selected=tab==="accepted"?requests.filter(r=>r.status==="accepted"):requests.filter(r=>r.status!=="accepted"&&r.direction===tab);
  return <section className={styles.inbox} aria-label="Tanışma istekleri">
    <header><p className={styles.kicker}>SOSYAL OKUMA</p><h2>Tanışma İstekleri {pending>0&&<span className={styles.badge}>{pending}</span>}</h2><p className={styles.muted}>Tanışma isteklerini ve el sallamalarını buradan yönet. İsteklerin yalnızca sana gösterilir.</p></header>
    <div className={styles.tabs} aria-label="Tanışma sekmeleri">{([["incoming","Gelen"],["outgoing","Gönderilen"],["accepted","Kabul Edilenler"],["waves","El Sallamalar"]] as const).map(([value,label])=><button type="button" key={value} aria-pressed={tab===value} onClick={()=>setTab(value)}>{label}{value==="incoming"&&pending>0&&<span>{pending}</span>}</button>)}</div>
    {loading&&!data?<SocialLoading/>:error&&!data?<SocialIssue message={error} retry={()=>void refresh()}/>:data&&<>
      {tab==="waves"?data.waves.length?<div className={styles.inboxList}>{data.waves.map(w=><WaveCard key={w.id} wave={w} member={member} refresh={refresh} now={now}/>)}</div>:<SocialEmpty>Henüz el sallama yok.</SocialEmpty>:selected.length?<div className={styles.inboxList}>{selected.map(r=><IntroductionCard key={r.id} request={r} member={member} refresh={refresh} now={now}/>)}</div>:<SocialEmpty>{tab==="incoming"?"Henüz gelen tanışma isteği yok.":tab==="outgoing"?"Henüz gönderilmiş tanışma isteği yok.":"Kabul edilmiş tanışma isteği yok."}</SocialEmpty>}
    </>}
    <Link href="/profil?sekme=social" prefetch={false} className={styles.settingsLink}>Gizlilik ve Etkileşim ayarlarım</Link>
  </section>;
}
