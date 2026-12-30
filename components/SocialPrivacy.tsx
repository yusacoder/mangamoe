"use client";
import {useEffect,useRef,useState} from "react";
import {EyeOff,Moon,Users} from "lucide-react";
import Link from "next/link";
import {isDnd,socialError,socialPost,useSocialSnapshot,type Audience,type SocialPreferences} from "@/lib/social-client";
import {SocialIssue,SocialLoading} from "./SocialUI";
import styles from "./Social.module.css";
const audiences:Record<Audience,string>={none:"Hiç kimse",mutual:"Karşılıklı takip ettiklerim",followers:"Takipçilerim",everyone:"Herkes"};
const fields=[
  ["visibility","Beni canlı okuyucularda kimler görebilir?","Okuduğun serinin adı ve genel etkinliğin."],
  ["chapterVisibility","Okuduğum bölümü kimler görebilir?","Yalnızca görünür olduğun kişiler bu ayarı kullanabilir."],
  ["waves","Bana kimler el sallayabilir?","Güvenlik için el sallama yalnızca karşılıklı takip edilen hesaplara açıktır."],
  ["introductions","Bana kimler tanışma isteği gönderebilir?","Güvenlik için tanışma isteği yalnızca karşılıklı takip edilen hesaplara açıktır."],
] as const;
const durations=[["30","30 dakika"],["60","1 saat"],["180","3 saat"],["480","8 saat"],["1440","24 saat"],["forever","Ben kapatana kadar"]] as const;

function PrivacyForm({member,preferences,refresh}:{member:string;preferences:SocialPreferences;refresh:()=>Promise<unknown>}){
  const [draft,setDraft]=useState(preferences),[dirty,setDirty]=useState(false),[duration,setDuration]=useState("forever"),[busy,setBusy]=useState(false),[error,setError]=useState(""),[status,setStatus]=useState("");
  const [dndPending,setDndPending]=useState(false);
  const [clock,setClock]=useState(()=>Date.now());
  const previous=useRef(preferences);
  useEffect(()=>{
    if(previous.current!==preferences&&!dirty){setDraft(preferences);setDndPending(false);}
    previous.current=preferences;
  },[preferences,dirty]);
  useEffect(()=>{
    if(!draft.dndUntil||draft.dndUntil==="forever")return;
    const timer=setInterval(()=>setClock(Date.now()),15000);return()=>clearInterval(timer);
  },[draft.dndUntil]);
  const dnd=!!draft.dndUntil&&(draft.dndUntil==="forever"||Date.parse(draft.dndUntil)>clock),enabled=dnd||dndPending;
  const change=<K extends keyof SocialPreferences>(key:K,value:SocialPreferences[K])=>{
    setDraft(old=>({...old,[key]:value}));setDirty(true);setStatus("");
  };
  async function save(){
    if(busy)return;
    setBusy(true);setError("");setStatus("");
    const next={...draft};
    if(dndPending)next.dndUntil=duration==="forever"?"forever":new Date(Date.now()+Number(duration)*60000).toISOString();
    else if(next.dndUntil!=="forever"&&next.dndUntil&&Date.parse(next.dndUntil)<=Date.now())next.dndUntil=null;
    try{
      await socialPost(member,"preferences",next);
      setDraft(next);setDndPending(false);setDirty(false);setStatus("Gizlilik ayarların kaydedildi.");
      await refresh();
    }catch(e){setError(socialError(e));}finally{setBusy(false);}
  }
  return <form onSubmit={e=>{e.preventDefault();void save();}}>
    <div className={styles.settingsGrid}>
      <section className={styles.settingsField}>
        <div className={styles.row}><Moon size={18}/><strong>Rahatsız Etme</strong></div>
        <p className={styles.muted}>Açıldığında yeni el sallamalar ve tanışma istekleri sana ulaşmaz. Okumaya ve güvenlik bildirimlerine devam edersin.</p>
        <label><input type="checkbox" checked={enabled} onChange={e=>{if(e.target.checked){setDndPending(true);setDirty(true);}else{setDndPending(false);change("dndUntil",null);}}}/> Rahatsız Etme modu</label>
        {enabled&&<><label htmlFor="moe-dnd-duration">Süre</label><select id="moe-dnd-duration" value={dnd&&!dndPending?"current":duration} onChange={e=>{setDuration(e.target.value);setDndPending(true);setDirty(true);}}>{dnd&&!dndPending&&<option value="current">Geçerli süreyi koru</option>}{durations.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>{dnd&&!dndPending&&<p className={styles.muted}>{draft.dndUntil==="forever"?"Sen kapatana kadar açık.":"Bitiş: "+new Date(draft.dndUntil!).toLocaleString("tr-TR")}</p>}</>}
      </section>
      <section className={styles.settingsField}>
        <div className={styles.row}><EyeOff size={18}/><strong>Gizli Okuma</strong></div>
        <p className={styles.muted}>Etkinliğini canlı okuyuculardan gizler. Özel okuma geçmişin çalışmaya devam eder.</p>
        <label><input type="checkbox" checked={draft.invisible} onChange={e=>change("invisible",e.target.checked)}/> Gizli okumayı etkinleştir</label>
      </section>
      {fields.map(([key,title,description])=><div className={styles.settingsField} key={key}>
        <label htmlFor={"social-pref-"+key}>{title}</label>
        <p className={styles.muted}>{description}</p>
        <select id={"social-pref-"+key} value={(key==="waves"||key==="introductions")&&draft[key]!=="none"?"mutual":draft[key]} onChange={e=>change(key,e.target.value as Audience)}>
          {Object.entries(audiences).filter(([value])=>(key!=="waves"&&key!=="introductions")||value==="mutual"||value==="none").map(([value,label])=><option value={value} key={value}>{label}</option>)}
        </select>
      </div>)}
    </div>
    <div className={styles.actions} style={{marginTop:14}}>
      <button className={styles.primary} type="submit" disabled={!dirty||busy}>{busy?"Kaydediliyor…":"Değişiklikleri kaydet"}</button>
      <button className={styles.button} type="button" disabled={!dirty||busy} onClick={()=>{setDraft(preferences);setDndPending(false);setDirty(false);setError("");setStatus("");}}>Vazgeç</button>
    </div>
    {error&&<SocialIssue message={error}/>}
    {status&&<p className={styles.success} role="status">{status}</p>}
    <p className={styles.muted}>Geçerli durum: {isDnd(preferences)?"Rahatsız Etme etkin.":"Rahatsız Etme kapalı."}</p>
  </form>;
}
export default function SocialPrivacy({member}:{member:string}){
  const {data,error,loading,refresh}=useSocialSnapshot({member});
  const [pending,setPending]=useState(""),[message,setMessage]=useState("");
  async function reverse(action:"unblock"|"unmute",target:string){
    if(pending)return;setPending(target);setMessage("");
    try{await socialPost(member,action,{target});await refresh();}
    catch(e){setMessage(socialError(e));}finally{setPending("");}
  }
  return <section className={styles.privacy}>
    <header><p className={styles.kicker}>SENİN TERCİHİN</p><h2>Gizlilik ve Etkileşim</h2><p className={styles.muted}>Kimlerin seni görebileceğini ve seninle etkileşim kurabileceğini seç. İzinler sunucuda uygulanır.</p></header>
    {loading&&!data?<SocialLoading/>:error&&!data?<SocialIssue message={error} retry={()=>void refresh()}/>:data&&<>
      <PrivacyForm key={member} member={member} preferences={data.preferences} refresh={refresh}/>
      <section className={styles.settingsField}><div className={styles.row}><Users size={18}/><strong>Engellenen kullanıcılar</strong></div>
        {!data.blocks?.length?<p className={styles.muted}>Engellenen kullanıcı yok.</p>:data.blocks.map(p=><div className={styles.row} key={p.id}><Link href={"/profil/"+encodeURIComponent(p.username)} className={styles.flex} prefetch={false}>@{p.username}</Link><button className={styles.button} disabled={!!pending} type="button" onClick={()=>void reverse("unblock",p.id)}>Engeli kaldır</button></div>)}
      </section>
      <section className={styles.settingsField}><div className={styles.row}><Moon size={18}/><strong>Sessize alınan kullanıcılar</strong></div>
        {!data.mutes?.length?<p className={styles.muted}>Sessize alınan kullanıcı yok.</p>:data.mutes.map(p=><div className={styles.row} key={p.id}><Link href={"/profil/"+encodeURIComponent(p.username)} className={styles.flex} prefetch={false}>@{p.username}</Link><button className={styles.button} disabled={!!pending} type="button" onClick={()=>void reverse("unmute",p.id)}>Sesi aç</button></div>)}
      </section>
      {message&&<SocialIssue message={message}/>}
    </>}
  </section>;
}
