"use client";

import {useCallback,useEffect,useLayoutEffect,useRef,useState,type RefObject} from "react";
import {createPortal} from "react-dom";
import Link from "next/link";
import {Eye,EyeOff,Hand,MoreHorizontal,ShieldCheck,UserPlus,Users} from "lucide-react";
import {accountMarker} from "@/lib/client-session";
import {send} from "@/lib/client-data";
import {art} from "@/lib/model";
import {type LiveReader,type SocialSnapshot,type SocialPreferences,socialError,socialPost,useSocialSnapshot} from "@/lib/social-client";
import {SocialAvatar,SocialEmpty,SocialIssue,SocialLoading,SocialName,SocialPanel,useSocialClock} from "./SocialUI";
import styles from "./Social.module.css";
import {SocialInboxContent} from "./SocialInbox";

type Config={url:string;key:string};
const reportReasons=[["spam","Spam"],["persistent","Israrlı tanışma isteği"],["harassment","Taciz"],["profile","Uygunsuz profil"],["fake","Sahte hesap"],["fraud","Dolandırıcılık"],["contact","Uygunsuz iletişim talebi"],["other","Diğer"]] as const;
const safeSettings="/profil?sekme=social";
type CardProps={reader:LiveReader;member:string;book:string;title?:string;now:number;data:SocialSnapshot;refresh:()=>Promise<SocialSnapshot|undefined>};

function ReaderCard({reader,member,book,title,now,data,refresh}:CardProps){
  const self=reader.id===member;
  const [busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const [showMenu,setMenu]=useState(false),[confirm,setConfirm]=useState<"introduce"|"block"|"report"|"profile"|null>(null),[reason,setReason]=useState("");
  const pending=data.requests.some(r=>r.person.id===reader.id&&r.direction==="outgoing"&&r.status==="pending"&&(!r.expiresAt||Date.parse(r.expiresAt)>now));
  const waved=data.waves.some(w=>w.person.id===reader.id&&w.direction==="outgoing"&&now-Date.parse(w.createdAt)<30*60*1000);
  const muted=(data.mutes||[]).some(p=>p.id===reader.id);
  async function act(action:string,payload:object,message:string){
    if(busy)return;
    setBusy(action);setError("");setNotice("");
    try{
      if(action==="follow")await send("activity",{kind:"follow",subject:reader.id,expectedMember:member});
      else await socialPost(member,action,payload);
      setNotice(message);setMenu(false);setConfirm(null);setReason("");
      await refresh();
    }catch(e){setError(socialError(e));}
    finally{setBusy("");}
  }
  return <article className={styles.readerCard}>
    <div className={styles.row}>
      <button type="button" className={styles.avatarButton} aria-label={reader.username+" profilini önizle"} onClick={()=>{setConfirm(v=>v==="profile"?null:"profile");setMenu(false);}}>
        <SocialAvatar person={reader} online/>
      </button>
      <div className={styles.flex}>
        <SocialName person={reader} self={self} onPreview={()=>{setConfirm(v=>v==="profile"?null:"profile");setMenu(false);}}/>
        <p className={styles.muted}>{self?"Bu seriyi okuyorsun.":(title||reader.bookTitle)?(title||reader.bookTitle)+" okuyor.":"Bu seriyi okuyor."}</p>
        {reader.chapter&&<p className={styles.profileStatus}>Bölüm {reader.chapter}</p>}
      </div>
      {!self&&<button type="button" className={styles.iconBtn} aria-label={reader.username+" için seçenekler"} aria-expanded={showMenu} onClick={()=>{setMenu(v=>!v);setConfirm(null);}}><MoreHorizontal size={20}/></button>}
    </div>
    {!self&&<div className={styles.actions}>
      {(reader.canWave||waved)&&<button className={styles.button} type="button" disabled={!!busy||waved} onClick={()=>void act("wave",{target:reader.id,book},"El salladın.")}><Hand className={notice==="El salladın."?styles.waveIcon:undefined} size={17}/> {waved||notice==="El salladın."?"El Salladın":"El Salla"}</button>}
      {(reader.canIntroduce||pending)&&<button className={styles.primary} type="button" disabled={!!busy||pending} onClick={()=>{setConfirm("introduce");setMenu(false);}}><UserPlus size={17}/>{pending||notice==="Tanışma isteğin gönderildi."?"İstek Gönderildi":"Tanışmak İste"}</button>}
    </div>}
    {!self&&showMenu&&<div className={styles.menu}>
      <Link className={styles.button} prefetch={false} href={"/profil/"+encodeURIComponent(reader.username)}>Profili Görüntüle</Link>
      {!reader.following&&<button className={styles.button} type="button" disabled={!!busy} onClick={()=>void act("follow",{},"Takip edildi.")}>Takip Et</button>}
      <button className={styles.button} type="button" disabled={!!busy} onClick={()=>void act(muted?"unmute":"mute",{target:reader.id},muted?"Sessiz kaldırıldı.":"Kullanıcı sessize alındı.")}>{muted?"Sesi Aç":"Sessize Al"}</button>
      <button className={styles.button} type="button" onClick={()=>setConfirm("block")} disabled={!!busy}>Engelle</button>
      <button className={styles.danger} type="button" onClick={()=>{setConfirm("report");setReason("");}} disabled={!!busy}>Şikâyet Et</button>
    </div>}
    {confirm==="profile"&&<div className={styles.consent}>
      {reader.banner&&<div className={styles.banner}><img src={art(reader.banner)} alt="" loading="lazy"/></div>}
      <div className={styles.row}><SocialAvatar person={reader}/><div className={styles.flex}><SocialName person={reader}/><p className={styles.muted}>{title||reader.bookTitle||"Bu seri"}</p></div></div>
      <div className={styles.actions}><Link href={"/profil/"+encodeURIComponent(reader.username)} prefetch={false} className={styles.button}>Profili Görüntüle</Link><button className={styles.button} type="button" onClick={()=>setConfirm(null)}>Kapat</button></div>
    </div>}
    {confirm==="introduce"&&<div className={styles.consent} aria-label="Tanışma isteğini onayla">
      {reader.banner&&<div className={styles.banner}><img src={art(reader.banner)} alt="" loading="lazy"/></div>}
      <div className={styles.row}><SocialAvatar person={reader}/><strong>@{reader.username} ile tanışmak ister misin?</strong></div>
      <p className={styles.muted}>Aynı mangayı okuyorsunuz. Ona standart bir arkadaşlık isteği gönderebilirsin. İsteğini kabul etmek tamamen onun tercihine bağlı.</p>
      <div className={styles.actions}><button className={styles.button} type="button" onClick={()=>setConfirm(null)}>Vazgeç</button><button className={styles.primary} type="button" disabled={!!busy||!reader.canIntroduce||pending} onClick={()=>void act("introduce",{target:reader.id,book},"Tanışma isteğin gönderildi.")}>İstek Gönder</button></div>
    </div>}
    {confirm==="block"&&<div className={styles.consent}>
      <strong>@{reader.username} engellensin mi?</strong><p className={styles.muted}>Birbirinizin canlı okuma bilgilerine ve etkileşimlerine erişemezsiniz. Bekleyen istekler sonlandırılır.</p>
      <div className={styles.actions}><button className={styles.button} type="button" onClick={()=>setConfirm(null)}>Vazgeç</button><button className={styles.danger} type="button" disabled={!!busy} onClick={()=>void act("block",{target:reader.id},"Kullanıcı engellendi.")}>Engelle</button></div>
    </div>}
    {confirm==="report"&&<div className={styles.consent}>
      <label>Şikâyet kategorisi<select aria-label="Şikâyet kategorisi" value={reason} onChange={e=>setReason(e.target.value)}><option value="">Seçiniz</option>{reportReasons.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <div className={styles.actions}><button className={styles.button} type="button" onClick={()=>setConfirm(null)}>Vazgeç</button><button className={styles.danger} type="button" disabled={!!busy||!reason} onClick={()=>void act("report",{target:reader.id,reason},"Şikâyetin iletildi.")}>Gönder</button></div>
    </div>}
    {error&&<SocialIssue message={error}/>}
    {notice&&<p className={styles.success} role="status">{notice}</p>}
  </article>;
}

function ReaderList({member,book,title,chapter,data,refresh,error,loading}:{member?:string;book:string;title:string;chapter?:string;data:SocialSnapshot|null;refresh:()=>Promise<SocialSnapshot|undefined>;error:string;loading:boolean}){
  const [filter,setFilter]=useState("all"),now=useSocialClock();
  const [changing,setChanging]=useState(false),[message,setMessage]=useState("");
  const rows=data?.readers||[],same=chapter?rows.filter(r=>r.chapter===chapter):[],following=rows.filter(r=>r.following&&r.id!==member),
    filtered=filter==="chapter"?same:filter==="following"?following:rows;
  if(!member)return <SocialEmpty><h3>Canlı okuyucular üyeler içindir</h3><p>İstersen hesabınla giriş yaparak sosyal okuma alanını kullanabilirsin.</p><Link href="/profil" className={styles.subtle}>Oturum aç</Link></SocialEmpty>;
  async function enable(){
    if(!member||!data?.preferences||changing)return;
    setChanging(true);setMessage("");
    try{
      const next:SocialPreferences={...data.preferences,visibility:"mutual",chapterVisibility:"none",invisible:false};
      await socialPost(member,"preferences",next);
      await refresh();
    }catch(e){setMessage(socialError(e));}finally{setChanging(false);}
  }
  return <>
    {!data&&error?<SocialIssue message={error} retry={()=>void refresh()}/>:!data&&loading?<SocialLoading/>:null}
    {data&&<>
      <div className={styles.tabs} aria-label="Canlı okuyucu seçimi">
        {[["all","Tümü",data.readerCount],["chapter","Bu bölüm",same.length],["following","Takiplerim",following.length]].map(([v,label,count])=><button key={String(v)} type="button" aria-pressed={filter===v} disabled={v==="chapter"&&!chapter} onClick={()=>setFilter(String(v))}>{label}<span>{count}</span></button>)}
      </div>
      {(data.preferences.visibility==="none"||data.preferences.invisible)&&<section className={styles.consent}>
        <strong><ShieldCheck size={18}/> Okuma etkinliğin gizli</strong>
        <p className={styles.muted}>Okuduğun seriyi başkalarına varsayılan olarak göstermiyoruz. Dilersen karşılıklı takip ettiğin kişilere görünür ol. Bölüm numaran gizli kalır.</p>
        <button className={styles.primary} type="button" onClick={()=>void enable()} disabled={changing}>Karşılıklı takiplere görün</button>
        <Link className={styles.settingsLink} href={safeSettings} prefetch={false}>Gizlilik ve Etkileşim ayarları</Link>
        {message&&<SocialIssue message={message}/>}
      </section>}
      {data.preferences.visibility!=="none"&&!data.preferences.invisible&&<Link href={safeSettings} className={styles.settingsLink} prefetch={false}><Eye size={14}/> Görünürlük ayarlarını yönet</Link>}
      {data.readerCount>rows.length&&<p className={styles.muted}>Sana görünür olan ilk {rows.length} okuyucu listeleniyor.</p>}
      {!filtered.length?<SocialEmpty>{filter==="chapter"?"Bu bölümde görünür olmayı seçen okuyucu yok.":filter==="following"?"Şu anda görünür olan takip ettiğin okuyucu yok.":"Şu anda sana görünür olan okuyucu yok."}<p className={styles.muted}>Gizlilik ayarlarına göre yalnızca izin veren okuyucular listelenir.</p></SocialEmpty>:filtered.map(reader=><ReaderCard key={reader.id} reader={reader} member={member} book={book} title={title} now={now} data={data} refresh={refresh}/>)}
    </>}
  </>;
}

type ReaderSocialProps={member?:string;book:string;title:string;chapter?:string;cid?:string;ticket?:string;config?:Config;toolbarRef?:RefObject<HTMLElement|null>;controlsVisible?:boolean;forceClose?:boolean;onOpenChange?:(open:boolean)=>void};
export default function ReaderSocial({member,book,title,chapter,cid,ticket,config,toolbarRef,controlsVisible=true,forceClose=false,onOpenChange}:ReaderSocialProps){
  const [open,setOpen]=useState(false),[panelTab,setPanelTab]=useState<"readers"|"inbox">("readers"),[toast,setToast]=useState(""),[toolbar,setToolbar]=useState<HTMLElement|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const {data,error,loading,refresh}=useSocialSnapshot({member,book,poll:open||controlsVisible,config});
  const updateOpen=useCallback((value:boolean)=>{setOpen(value);onOpenChange?.(value);},[onOpenChange]);
  useEffect(()=>{if(forceClose&&open)updateOpen(false);},[forceClose,open,updateOpen]);
  const knownRequests=useRef<{member?:string;ids:Set<string>}|null>(null);
  useEffect(()=>{
    if(!member||!data){knownRequests.current=null;return;}
    const ids=new Set(data.requests.filter(r=>r.direction==="incoming"&&r.status==="pending").map(r=>r.id));
    if(knownRequests.current?.member===member&&[...ids].some(id=>!knownRequests.current?.ids.has(id)))setToast("Yeni bir tanışma isteğin var.");
    knownRequests.current={member,ids};
  },[member,data]);
  useEffect(()=>{
    if(!toast)return;
    const timeout=setTimeout(()=>setToast(""),10000);return()=>clearTimeout(timeout);
  },[toast]);
  const showPanel=(section:"readers"|"inbox")=>{setPanelTab(section);setToast("");updateOpen(true);};
  useLayoutEffect(()=>{
    if(!toolbarRef||!controlsVisible){setToolbar(null);return;}
    setToolbar(toolbarRef.current);
  },[toolbarRef,controlsVisible]);

  // One tab-scoped lease; the server deduplicates accounts, validates the chapter,
  // and expires inactive tabs. No activity or page scroll coordinates are stored.
  const tabId=useRef<string|null>(null);
  const visible=!!data&&data.preferences.visibility!=="none"&&!data.preferences.invisible;
  useEffect(()=>{
    if(!member||!visible)return;
    const tab=tabId.current||(tabId.current=globalThis.crypto?.randomUUID?.()||null);
    if(!tab)return;
    let active=true,currentlyVisible=false,flight=false,lastInteraction=Date.now(),lastHeartbeat=0;
    const leave=()=>{
      if(!currentlyVisible)return;
      currentlyVisible=false;
      void socialPost(member,"leave",{book,tab},{keepalive:true}).catch(()=>{});
    };
    const beat=()=>{
      if(!active||document.visibilityState!=="visible"||Date.now()-lastInteraction>120000){
        leave();return;
      }
      if(flight||Date.now()-lastHeartbeat<28000)return;
      lastHeartbeat=Date.now();flight=true;currentlyVisible=true;
      void socialPost(member,"heartbeat",{book,chapter,cid,tab,ticket}).then(()=>{
        if(!active||document.visibilityState!=="visible"||Date.now()-lastInteraction>120000){
          currentlyVisible=true;leave();
        }
      }).catch(()=>{currentlyVisible=false;}).finally(()=>{flight=false;});
    };
    const touch=()=>{lastInteraction=Date.now();if(!currentlyVisible)beat();};
    const visibilityChanged=()=>{if(document.visibilityState==="visible"){lastInteraction=Date.now();lastHeartbeat=0;beat();}else leave();};
    const accountChanged=()=>{active=false;leave();};
    const storageChanged=(e:StorageEvent)=>{if(e.key===accountMarker&&e.newValue!==member)accountChanged();};
    const timer=setInterval(beat,30000);
    beat();
    document.addEventListener("visibilitychange",visibilityChanged);
    window.addEventListener("pagehide",leave);
    window.addEventListener("moe:account-changed",accountChanged);
    window.addEventListener("storage",storageChanged);
    for(const event of ["pointerdown","touchstart","wheel","scroll","keydown"])window.addEventListener(event,touch,{passive:true,capture:true});
    return ()=>{
      active=false;clearInterval(timer);leave();
      document.removeEventListener("visibilitychange",visibilityChanged);
      window.removeEventListener("pagehide",leave);window.removeEventListener("moe:account-changed",accountChanged);window.removeEventListener("storage",storageChanged);
      for(const event of ["pointerdown","touchstart","wheel","scroll","keydown"])window.removeEventListener(event,touch,true);
    };
  },[member,book,chapter,cid,ticket,visible]);
  async function toggleInvisible(){
    if(!member||!data?.preferences||data.preferences.visibility==="none"){updateOpen(true);return;}
    if(busy)return;
    setBusy(true);setMessage("");
    try{
      await socialPost(member,"preferences",{...data.preferences,invisible:!data.preferences.invisible});
      await refresh();
      setToast(data.preferences.invisible?"Okuma görünürlüğün açıldı.":"Gizli okuma etkin.");
    }catch(e){setMessage(socialError(e));updateOpen(true);}finally{setBusy(false);}
  }
  const controls=<>
    <button className={styles.tool} type="button" title="Canlı okuyanlar" aria-label={"Canlı okuyanlar"+(data?" ("+data.readerCount+")":"")} aria-expanded={open} data-active={open} onClick={()=>{if(open)updateOpen(false);else showPanel("readers");}}><Users size={20}/>{!!data?.readerCount&&<span className={styles.toolCount} aria-hidden="true">{data.readerCount>99?"99+":data.readerCount}</span>}</button>
    {member&&<button className={styles.tool} type="button" title={visible?"Gizli okumayı aç":"Okuma gizliliği"} aria-label={visible?"Gizli okumayı aç":"Okuma gizliliği"} aria-pressed={!visible} data-active={!visible} onClick={()=>void toggleInvisible()} disabled={busy}>{visible?<Eye size={20}/>:<EyeOff size={20}/>}</button>}
  </>;
  return <>
    {controlsVisible&&(toolbarRef?(toolbar&&createPortal(controls,toolbar)):<span className={styles.toolbar}>{controls}</span>)}
    {!open&&toast&&typeof document!=="undefined"&&createPortal(<div className={styles.readerToast} role="status">
      <span>{toast}</span>
      {toast.startsWith("Yeni")&&member&&<button className={styles.subtle} type="button" onClick={()=>showPanel("inbox")}>Görüntüle</button>}
      <button className={styles.button} type="button" onClick={()=>setToast("")}>{toast.startsWith("Yeni")?"Daha Sonra":"Kapat"}</button>
    </div>,document.body)}
    {open&&<SocialPanel title={panelTab==="inbox"?"Tanışma İstekleri":"Canlı Okuyanlar"} subTitle={title+(chapter?" · Bölüm "+chapter:"")} onClose={()=>updateOpen(false)}>
      {message&&<SocialIssue message={message}/>}
      {member&&<div className={styles.tabs} aria-label="Sosyal okuma alanı"><button type="button" aria-pressed={panelTab==="readers"} onClick={()=>setPanelTab("readers")}>Canlı Okuyanlar</button><button type="button" aria-pressed={panelTab==="inbox"} onClick={()=>setPanelTab("inbox")}>Tanışma İstekleri{data?.requests.some(r=>r.direction==="incoming"&&r.status==="pending")?" · Yeni":""}</button></div>}
      {panelTab==="inbox"&&member?<SocialInboxContent member={member} data={data} refresh={refresh} error={error} loading={loading}/>:<ReaderList member={member} book={book} title={title} chapter={chapter} data={data} refresh={refresh} error={error} loading={loading}/>}
    </SocialPanel>}
  </>;
}

export function ProjectReaders({member,book,title,config}:{member?:string;book:string;title:string;config?:Config}){
  const [open,setOpen]=useState(false),[visible,setVisible]=useState(false);
  const outer=useRef<HTMLElement|null>(null);
  useEffect(()=>{
    if(!outer.current||!member)return;
    if(typeof IntersectionObserver==="undefined"){setVisible(true);return;}
    const io=new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting),{rootMargin:"80px"});
    io.observe(outer.current);return()=>io.disconnect();
  },[member]);
  const {data,error,loading,refresh}=useSocialSnapshot({member,book,active:!!member&&(visible||open),poll:visible||open,config});
  if(!member)return null;
  const list=data?.readers||[];
  return <section ref={outer} className={styles.inlineSection}>
    <button type="button" className={styles.summaryButton} aria-expanded={open} onClick={()=>setOpen(true)}>
      <span className={styles.row}><Users size={19} aria-hidden="true"/><strong>{data?data.readerCount+" görünür okuyucu":"Canlı okuyanlar"}</strong></span>
      {data&&!!list.length&&<span className={styles.avatarStack} aria-hidden="true">{list.slice(0,4).map(r=><SocialAvatar key={r.id} person={r}/>)}{data.readerCount>4&&<small>+{data.readerCount-4}</small>}</span>}
    </button>
    <p className={styles.muted}>Yalnızca okuma etkinliğini sana açmış kullanıcılar gösterilir.</p>
    {open&&<SocialPanel title="Canlı Okuyanlar" subTitle={title} onClose={()=>setOpen(false)}><ReaderList member={member} book={book} title={title} data={data} refresh={refresh} error={error} loading={loading}/></SocialPanel>}
  </section>;
}

export function ProfileReaderStatus({member,target,config}:{member?:string;target:string;config?:Config}){
  const {data,refresh}=useSocialSnapshot({member,target,active:!!member&&member!==target,poll:true,config});
  const now=useSocialClock();
  const reader=data?.reader;
  if(!member||!reader||!data||reader.id!==target)return null;
  return <section className={styles.inlineSection}>
    <p className={styles.profileStatus}>Şu anda manga okuyor.</p>
    <Link href={"/manga/"+encodeURIComponent(reader.book)} className={styles.settingsLink} prefetch={false}>{reader.bookTitle||"Okuduğu seriyi görüntüle"}</Link>
    <ReaderCard member={member} reader={reader} book={reader.book} now={now} data={data} refresh={refresh}/>
  </section>;
}
