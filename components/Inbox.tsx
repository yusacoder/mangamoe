"use client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
const SocialInbox=dynamic(()=>import("./SocialInbox"),{ssr:false,loading:()=> <p role="status">Tanışma istekleri yükleniyor…</p>});
import { useState, useEffect } from "react";
import {
  Bell,
  BookOpen,
  MessageCircle,
  UserRound,
  Trash2,
  Check,
  Heart,
} from "lucide-react";
import { send, local, save } from "@/lib/client-data";
import { art, type State } from "@/lib/model";
type Alert = State["alerts"][number];
function group(a: Alert) {
  if (a.event?.startsWith("social:")) return "Tanışma İstekleri";
  if (a.event==="username-lowercase-20261230") return "Hesap";
  if (/^manga-(?:reply|mention|like):/.test(a.event||"")) return "Yorumlar";
  if (a.event?.startsWith("request:") || /taleb|talep/i.test(a.body))
    return "Talepler";
  if (/bölüm/i.test(a.body)) return "Bölümler";
  if (a.event?.startsWith("manga-reply:") || /yorum|yanıt/i.test(a.body)) return "Yorumlar";
  if (/yasak|uyarı/i.test(a.body)) return "Moderasyon";
  if (/takip|giriş|oturum/i.test(a.body)) return "Hesap";
  return "Duyurular";
}
const icons = {
  "Tanışma İstekleri": UserRound,
  Talepler: Heart,
  Bölümler: BookOpen,
  Yorumlar: MessageCircle,
  Hesap: UserRound,
  Moderasyon: Bell,
  Duyurular: Bell,
};
export default function Inbox({
  alerts,
  member,
  mini = false,
  config,
  socialSelected = false,
}: {
  alerts: Alert[];
  member: string;
  mini?: boolean;
  config?: {url:string;key:string};
  socialSelected?: boolean;
}) {
  const key = "inbox:" + member;
  const [unread, toggle] = useState(false),
    [category, choose] = useState(socialSelected ? "Tanışma İstekleri" : ""),
    [muted, mute] = useState<string[]>(() => local(key, [])),
    [busy, lock] = useState(false),
    [error, warn] = useState("");
  const router = useRouter();
  useEffect(()=>{if(socialSelected)choose("Tanışma İstekleri")},[socialSelected]);
  async function act(id?: string, erase = false) {
    lock(true);
    warn("");
    try {
      await send(id ? "alertOne" : "seen", {
        id,
        erase,
        expectedMember: member,
      });
      router.refresh();
    } catch {
      warn("İşlem tamamlanamadı.");
    } finally {
      lock(false);
    }
  }
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{
    if(!alerts.some(a=>a.details?.ends))return;
    const timer=setInterval(()=>setNow(Date.now()),15000);
    return ()=>clearInterval(timer);
  },[alerts]);
  const rows = alerts.filter(
    (a) =>
      (!a.details?.ends||Date.parse(a.details.ends)>now) && (!unread || !a.seen) &&
      (category ? category === group(a) : !muted.includes(group(a))),
  );
  return (
    <div className="inbox">
      <div className="row">
        <button disabled={busy} onClick={() => act()}>
          Tümünü okundu işaretle
        </button>
        {mini && <Link href="/bildirimler">Tümü →</Link>}
      </div>
      {!mini && (
        <>
          <div className="row">
            <select
              aria-label="Bildirim türü"
              value={category}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">Tümü</option>
              {Object.keys(icons).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <label>
              <input
                type="checkbox"
                checked={unread}
                onChange={() => toggle(!unread)}
              />{" "}
              Okunmamış
            </label>
          </div>
          <details>
            <summary>Bu cihazda gösterilecek bildirimler</summary>
            {Object.keys(icons).map((x) => (
              <label key={x}>
                <input
                  type="checkbox"
                  checked={!muted.includes(x)}
                  onChange={() => {
                    const next = muted.includes(x)
                      ? muted.filter((y) => y !== x)
                      : [...muted, x];
                    mute(next);
                    save(key, next);
                  }}
                />
                {x}
              </label>
            ))}
          </details>
        </>
      )}
      {error}
      {!mini && category==="Tanışma İstekleri" && <SocialInbox member={member} config={config}/>}
      <div aria-live="polite">
        {!rows.length && "Gösterilecek bildirim yok."}
        {rows.slice(0, mini ? 5 : 80).map((a) => {
          const c = group(a),
            Icon = icons[c],
            url =
              a.event?.startsWith("social:") ? "/bildirimler?sekme=social" : a.reply?.href || (a.details ? "" : a.event?.startsWith("staff:")?"/profil":/^manga-(?:reply|mention|like):/.test(a.event||"") ? "" : c === "Talepler"
                ? "/talepler" +
                  (a.event?.startsWith("request:")
                    ? "#" + a.event.split(":")[1]
                    : "")
                : c === "Bölümler"
                  ? a.event?.match(/^chapter:[a-f0-9-]{36}:[a-z0-9-]+$/) ? "/oku/"+a.event.split(":")[2]+"/"+a.event.split(":")[1] : "/yeni-bolumler"
                  : c === "Hesap"
                    ? "/profil"
                    : "");
          return (
            <div className="alertRow" data-new={!a.seen} key={a.id}>
              {a.reply?.avatar?<img src={art(a.reply.avatar)} className="alert-avatar" alt="" width={36} height={36} loading="lazy"/>:<Icon size={19} />}
              <div>
                {a.details?.image&&<img src={art(a.details.image)} loading="lazy" alt="" style={{maxWidth:"100%",maxHeight:160}}/>}
                {a.details?.type&&<small>{a.details.type}</small>}
                {url ? <Link href={url}>{a.body}</Link> : a.body}
                {a.details?.link?.startsWith("https://")&&<a href={a.details.link} target="_blank" rel="noreferrer" className="chip" onClick={()=>void send("noticeClick",{id:a.id,expectedMember:member}).then(()=>router.refresh()).catch(()=>warn("Tıklama kaydedilemedi."))}>{a.details.button||"Aç"}</a>}
                {a.reply?.preview&&<small className="alert-preview">{a.reply.preview}</small>}
                <small>
                  {c}{" "}
                  {a.created_at &&
                    " · " +
                      new Date(a.created_at).toLocaleString("tr-TR", {
                        dateStyle: "short",
                        timeStyle: "short",
                        timeZone: "Europe/Istanbul",
                      })}
                </small>
              </div>
              {!a.seen && (
                <button
                  disabled={busy}
                  aria-label="Okundu işaretle"
                  onClick={() => act(a.id)}
                >
                  <Check size={17} />
                </button>
              )}
              <button
                disabled={busy}
                aria-label="Bildirimi sil"
                onClick={() => act(a.id, true)}
              >
                <Trash2 size={16} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
