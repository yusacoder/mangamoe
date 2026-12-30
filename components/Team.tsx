"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BadgeCheck, BookOpen, CalendarDays, Crown, ExternalLink, Link2, Star, UserRound, Users, X } from "lucide-react";
import { art, link, safeUrl, split, type Person, type State } from "@/lib/model";
import { profileImageVariant } from "@/lib/profile-media";
import { publicProfileLinks } from "@/lib/public-profile-links";
import { badges } from "@/lib/staff";
import styles from "./Team.module.css";

type TeamMeta = { roles?: string[]; order?: number; featured?: boolean; hidden?: boolean; joinedAt?: string; projects?: string[] };
type TeamPerson = Person & { team?: TeamMeta };
type Group = "Kurucu" | "Yönetim ekibi" | "Yazılım ekibi" | "Çevirmenler" | "Editörler" | "Temizleyiciler" | "Dizgiciler" | "Moderatörler";
const groups: Group[] = ["Kurucu", "Yönetim ekibi", "Yazılım ekibi", "Çevirmenler", "Editörler", "Temizleyiciler", "Dizgiciler", "Moderatörler"];
const category = (role: string): Group => {
  const label = role.toLocaleLowerCase("tr-TR");
  if (/kurucu/.test(label)) return "Kurucu";
  if (/yazılım|geliştirici/.test(label)) return "Yazılım ekibi";
  if (/çevir/.test(label)) return "Çevirmenler";
  if (/editör/.test(label)) return "Editörler";
  if (/temizle/.test(label)) return "Temizleyiciler";
  if (/dizgi/.test(label)) return "Dizgiciler";
  if (/moderatör/.test(label)) return "Moderatörler";
  return "Yönetim ekibi";
};
const rolesFor = (person: TeamPerson) => [...new Set([
  ...(person.role === "Kurucu" ? ["Kurucu"] : []),
  ...(person.team?.roles !== undefined ? person.team.roles.map(role => badges[role]?.[0] || role) : (person.duties || []).flatMap(duty => badges[duty] ? [badges[duty][0]] : [])),
])];
const colorFor = (role: string) => Object.values(badges).find(b => b[0] === role)?.[1] || ({
  "Kurucu": "#C4B5FD", "Yönetim ekibi":"#A78BFA", "Yazılım ekibi":"#93C5FD", "Çevirmenler":"#FDE68A", "Editörler":"#86EFAC", "Temizleyiciler":"#67E8F9", "Dizgiciler":"#FDA4AF","Moderatörler":"#D8B4FE"
})[category(role)];
const publicFields = (person: TeamPerson) => person.profile?.private === "Evet" ? {} : person.profile || {};
const publicLinks = (person: TeamPerson) => [...new Set(split(publicProfileLinks(publicFields(person).social)).filter(u=>safeUrl(u)))];
const nameFor = (person: TeamPerson) => publicFields(person).displayName?.trim() || person.username;

function ProfileVisual({person, items, large = false}: {person: TeamPerson; items: State["items"]; large?: boolean}) {
  const p = publicFields(person);
  const banner = items.find(x => x.kind === "magaza" && x.id === p.bannerItem)?.data.cover || p.banner;
  const frame = items.find(x => x.kind === "magaza" && x.id === p.frame)?.data.cover;
  const sizes = large ? "112px" : "(max-width: 600px) 64px, 88px";
  return <>
    <div className={styles.banner} aria-hidden="true" data-has-banner={!!banner}>
      {banner && <picture>
        <source media="(max-width: 600px)" srcSet={art(profileImageVariant(banner,"mobile"))}/>
        <img src={art(banner)} alt="" loading="lazy" decoding="async"/>
      </picture>}
    </div>
    <div className={styles.avatar}>
      {p.avatar
        ? <img className={styles.avatarImage} src={art(p.avatar)} alt={person.username + " profil fotoğrafı"} loading="lazy" decoding="async"
            sizes={sizes} srcSet={profileImageVariant(p.avatar,256)!==p.avatar ? [256,512].map(n=>art(profileImageVariant(p.avatar,n as 256|512))+" "+n+"w").concat(art(p.avatar)+" 1024w").join(", "):undefined}/>
        : <UserRound aria-label="Profil fotoğrafı yok" strokeWidth={1.4}/>}
      {frame && <img className={styles.frame} src={art(frame)} alt="" loading="lazy"/>}
    </div>
  </>;
}
function Identity({person, modal=false}:{person:TeamPerson; modal?:boolean}) {
  const name = nameFor(person);
  const p = publicFields(person);
  const verified = /onaylı/i.test(p.badge || "");
  const Heading = modal ? "h2" : "h3";
  return <>
    <div className={styles.name}>
      <Heading id={modal ? "team-detail-title":undefined} title={name}>{name}</Heading>
      {verified && <BadgeCheck className={styles.verified} size={17} aria-label="Onaylı üye"/>}
      {person.role === "Kurucu" && <Crown className={styles.crown} size={17} aria-label="Kurucu"/>}
    </div>
    <span className={styles.handle} title={"@"+person.username}>@{person.username}</span>
    {modal && p.badge && <span className={styles.badge}>{p.badge}</span>}
  </>;
}
function RoleLabels({person, compact=false}:{person:TeamPerson; compact?:boolean}) {
  const roles=rolesFor(person);
  return <div className={styles.labels} aria-label="Ekip görevleri">
    {(compact?roles.slice(0,2):roles).map(role=><span key={role} className={styles.role} style={{color:colorFor(role)}} title={role}>{role}</span>)}
    {compact && roles.length>2 && <span className={styles.role} title={roles.slice(2).join(", ")}>+{roles.length-2}</span>}
  </div>;
}
function SocialLinks({person, compact=false}:{person:TeamPerson; compact?:boolean}) {
  const links = publicLinks(person);
  if (!links.length) return null;
  return <div className={styles.links} aria-label="Herkese açık bağlantılar">
    {(compact?links.slice(0,2):links).map(url=><a key={url} href={safeUrl(url)} rel="noreferrer" target="_blank" title={url} aria-label={url}>
      <Link2 size={15}/>{!compact && <><span>{url.replace(/^https:\/\/(?:www\.)?/i,"")}</span><ExternalLink size={13}/></>}
    </a>)}
    {compact && links.length>2 && <span className={styles.moreLinks}>+{links.length-2}</span>}
  </div>;
}

export default function Team({people, items}:{people:TeamPerson[]; items:State["items"]}) {
  const [selected, select] = useState<string|null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement|null>(null);
  const visible = people.filter(p=>!p.banned && (p.role==="Kurucu" || (!p.team?.hidden && rolesFor(p).length>0)));
  const members = [...visible].sort((a,b)=> Number(b.role==="Kurucu")-Number(a.role==="Kurucu")
    || Number(!!b.team?.featured)-Number(!!a.team?.featured)
    || (a.team?.order??Number.MAX_SAFE_INTEGER)-(b.team?.order??Number.MAX_SAFE_INTEGER)
    || a.username.localeCompare(b.username,"tr"));
  const current = members.find(p=>p.id===selected);
  const modalOpen=!!current;
  useEffect(()=>{
    const d=dialog.current;
    if(!modalOpen || !d) return;
    d.showModal();
    const previous=document.body.style.overflow;
    document.body.style.overflow="hidden";
    return ()=>{
      if(d.open)d.close();
      document.body.style.overflow=previous;
      opener.current?.focus({preventScroll:true});
    };
  },[modalOpen]);
  return <div className={styles.team} data-testid="team-directory">
    <header className={styles.intro}>
      <div className={styles.eyebrow}><Users size={16}/> MANGA MOE EKİBİ</div>
      <p>Manga Moe’yu birlikte geliştiren ve topluluğumuza katkı sunan ekip üyelerimizle tanış.</p>
      {members.length>0 && <span className={styles.count}>{members.length} ekip üyesi</span>}
    </header>
    {!members.length && <div className={styles.empty}><Users size={28}/><h2>Ekip listesi henüz yayımlanmadı</h2><p>Üyeler eklendiğinde burada görünecek.</p></div>}
    {groups.map(group=>{
      const list = members.filter(p => p.role==="Kurucu" ? group==="Kurucu" : group!=="Kurucu" && category(rolesFor(p).find(r=>category(r)!=="Kurucu") || "")===group);
      if(!list.length)return null;
      return <section className={styles.group} key={group} aria-label={group}>
        <div className={styles.groupTitle}><h2>{group}</h2><span>{list.length}</span></div>
        <div className={styles.grid}>
          {list.map(person=><div className={styles.card} key={person.id} data-founder={person.role==="Kurucu"} data-testid="team-card">
            <div className={styles.visual}>
              <ProfileVisual person={person} items={items}/>
              {person.role==="Kurucu" ? <span className={styles.special}><Crown size={13}/> Kurucu</span>:person.team?.featured&&<span className={styles.special}><Star size={13}/> Öne çıkan</span>}
            </div>
            <div className={styles.content}>
              <Identity person={person}/>
              <RoleLabels person={person} compact/>
              <p className={styles.bio} title={publicFields(person).bio}>{publicFields(person).bio||"Henüz bir açıklama eklenmemiş."}</p>
              <div className={styles.cardBottom}>
                <button type="button" className={styles.profileButton} onClick={e=>{opener.current=e.currentTarget;select(person.id)}} aria-label={nameFor(person)+" profilini görüntüle"}>
                  <span>Profili Görüntüle</span><ArrowUpRight size={15}/>
                </button>
                <SocialLinks person={person} compact/>
              </div>
            </div>
          </div>)}
        </div>
      </section>;
    })}
    {current && <dialog ref={dialog} className={styles.dialog} aria-labelledby="team-detail-title" onCancel={e=>{e.preventDefault();select(null)}} onClick={e=>{if(e.target===e.currentTarget)select(null)}}>
      <div className={styles.modalContent}>
        <button type="button" className={styles.close} aria-label="Profili kapat" onClick={()=>select(null)} autoFocus><X size={20}/></button>
        <div className={styles.modalVisual}><ProfileVisual person={current} items={items} large/></div>
        <div className={styles.modalBody}>
          <Identity person={current} modal/>
          <RoleLabels person={current}/>
          {current.team?.joinedAt && Number.isFinite(Date.parse(current.team.joinedAt))&&<div className={styles.joined}><CalendarDays size={15}/> Ekibe katılım: {new Date(current.team.joinedAt).toLocaleDateString("tr-TR",{day:"numeric",month:"long",year:"numeric"})}</div>}
          <div className={styles.about}><h3>Hakkında</h3><p>{publicFields(current).bio||"Henüz bir açıklama eklenmemiş."}</p></div>
          {items.some(i=>i.kind==="manga"&&current.team?.projects?.includes(i.id))&&<div className={styles.projects}><h3>Katkıda bulunduğu projeler</h3>{items.filter(i=>i.kind==="manga"&&current.team?.projects?.includes(i.id)).map(item=><Link key={item.id} href={link(item)}><BookOpen size={15}/> {item.data.title}</Link>)}</div>}
          <SocialLinks person={current}/>
          <Link className={styles.fullProfile} href={"/profil/"+encodeURIComponent(current.username)} onClick={()=>select(null)}>Tam profile git <ArrowUpRight size={17}/></Link>
        </div>
      </div>
    </dialog>}
  </div>;
}
