"use client";
import {
  useState,
  useEffect,
  useRef,
  useCallback,
  type ReactNode,
} from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  MoreHorizontal,
  Menu,
  LayoutDashboard,
  ShieldCheck,
  Users,
  MessageSquare,
  Flag,
  Newspaper,
  BookOpen,
  FileText,
  Bell,
  History,
  CheckCheck,
  Search,
  Plus,
  X,
  PanelLeft,
  Settings,
  Clock,
  ChevronRight,
} from "lucide-react";
import {
  actions,
  allowed,
  badges,
  duties,
  sections,
  audiences,
} from "@/lib/staff";
import { art, type State, type Fields } from "@/lib/model";
import {
  Chapter,
  Editor,
  type Reply,
  type Call,
  type RecordRow as Row,
} from "./DeskEditors";
import "./desk.css";
import SocialModeration from "./SocialModeration";
const icons: Record<string, typeof Menu> = {
  home: LayoutDashboard,
  staff: ShieldCheck,
  teamRoster: Users,
  users: Users,
  comments: MessageSquare,
  reports: Flag,
  news: Newspaper,
  books: BookOpen,
  chapters: FileText,
  drafts: FileText,
  announcements: Bell,
  logs: History,
  approvals: CheckCheck,
  mutes: Clock,
};
const filters: Record<string, Fields> = {
  comments: {
    old: "En eski",
    most: "En çok şikâyet edilen",
    hidden: "Gizlenen",
    spoiler: "Spoiler",
  },
  reports: { most: "En çok şikâyet edilen", resolved: "İncelenen" },
  news: {
    live: "Yayında",
    draft: "Taslaklarım",
    future: "Planlanmış",
    archive: "Arşiv",
  },
  logs: { success: "Başarılı", failed: "Başarısız" },
  approvals: {
    pending: "Bekleyen",
    approved: "Onaylanan",
    rejected: "Reddedilen",
    revise: "Düzenleme",
    stale: "Geçersiz",
  },
  announcements: {
    draft: "Taslak",
    scheduled: "Planlandı",
    pending: "Onay bekliyor",
    sent: "Gönderildi",
    revise: "Düzenleme",
    rejected: "Reddedildi",
    expired: "Süresi doldu",
  },
};
const fmt = (v?: string) =>
  v
    ? new Date(v).toLocaleString("tr-TR", {
        timeZone: "Europe/Istanbul",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
const label = (s: string) => badges[s]?.[0] || actions[s] || s;
const linkFor = (r: Row) => {
  if(r.source==="news")return "/haberler/"+r.book+"#yorum-"+r.id;
  const path=r.chapter?"/oku/"+r.book+"/"+r.chapter:r.reader_external?"/paneller/"+r.book+"/"+r.reader_external:"/manga/"+r.book;
  return path+(r.reader_page?"?panel="+encodeURIComponent(r.reader_page):"")+"#yorum-"+(r.root?r.root+"-"+r.id:r.id);
};
function Avatar({ r }: { r: Row }) {
  return r.avatar ? (
    <img className="desk-avatar" src={art(r.avatar)} alt="" loading="lazy" />
  ) : (
    <span className="desk-avatar">{r.username?.slice(0, 1) || "M"}</span>
  );
}
function Badges({ roles }: { roles: string[] }) {
  return (
    <span className="desk-line">
      {roles?.map((k) => (
        <span className="desk-tag" style={{ color: badges[k]?.[1] }} key={k}>
          {label(k)}
        </span>
      ))}
    </span>
  );
}
function Modal({
  children,
  close,
  title,
}: {
  children: ReactNode;
  close: () => void;
  title: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="desk-dialog"
      aria-label={title}
      onCancel={close}
    >
      <div className="desk-between">
        <strong>{title}</strong>
        <button aria-label="Kapat" onClick={close}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function Find({ call, pick }: { call: Call; pick: (r: Row) => void }) {
  const [search, set] = useState(""),
    [list, show] = useState<Row[]>([]),
    [page, go] = useState(0),
    [note, msg] = useState("");
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(() => {
      msg("Aranıyor…");
      call("lookup", { search, page }, true, c.signal)
        .then((r) => {
          show(r.rows);
          msg(r.rows.length ? "" : "Uygun üye bulunamadı.");
        })
        .catch((e) => {
          if (!c.signal.aborted) msg(e.message);
        });
    }, 300);
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [search, page, call]);
  return (
    <>
      <input
        autoFocus
        placeholder="Kullanıcı adı, ID veya e-posta"
        value={search}
        onChange={(e) => {
          set(e.target.value);
          go(0);
        }}
      />
      <p>{note}</p>
      {list.slice(0, 15).map((r) => (
        <button
          className="desk-pick"
          key={r.id}
          disabled={r.banned || r.suspended}
          onClick={() => pick(r)}
        >
          <Avatar r={r} />
          <span>
            <b>{r.username}</b> ·{" "}
            {r.banned ? "Yasaklı" : r.suspended ? "Askıda" : "Aktif"}
            <Badges roles={r.duties} />
            <small>
              Katılım {fmt(r.created_at)} · Son etkinlik {fmt(r.last_active)}
            </small>
          </span>
          <ChevronRight size={16} />
        </button>
      ))}
      <Pager page={page} go={go} more={list.length > 15} />
    </>
  );
}
function Pager({
  page,
  go,
  more,
}: {
  page: number;
  go: (i: number) => void;
  more: boolean;
}) {
  return page || more ? (
    <div className="desk-line">
      <button disabled={!page} onClick={() => go(page - 1)}>
        <ArrowLeft size={15} /> Önceki
      </button>
      {page + 1}
      <button disabled={!more} onClick={() => go(page + 1)}>
        Sonraki <ArrowRight size={15} />
      </button>
    </div>
  ) : null;
}
type Operation = { op: string; action?: string; r: Row; role?: string };
function Form({
  job,
  call,
  done,
}: {
  job: Operation;
  call: Call;
  done: (r: Reply) => void;
}) {
  const { op, r, action, role } = job;
  const [busy, lock] = useState(false),
    [note, msg] = useState(""),
    [duration, set] = useState(""),
    [roles, choose] = useState<string[]>(role ? [role] : []);
  const granting = op === "staff" && action === "set",
    timed = ["suspend", "profile", "mute"].includes(action || "");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const f = new FormData(e.currentTarget);
        lock(true);
        try {
          const expires =
            duration === "custom"
              ? new Date(String(f.get("expires"))).toISOString()
              : duration
                ? new Date(
                    Date.now() + Number(duration) * 3600000,
                  ).toISOString()
                : null;
          done(
            await call(op, {
              id: r.id,
              action,
              role,
              roles: granting ? roles : undefined,
              expires,
              hours: timed
                ? Number(f.get("hours"))
                : op === "longSuspend"
                  ? Number(f.get("days")) * 24
                  : undefined,
              confirm: f.get("confirm"),
              reason: String(f.get("reason") || "").trim(),
            }),
          );
        } catch (e) {
          msg((e as Error).message);
        } finally {
          lock(false);
        }
      }}
    >
      <h3>{r.username || r.title || r.data?.title || r.target || r.id}</h3>
      {granting && (
        <>
          <Badges roles={r.duties} />
          <p>Seçtiğin görevlerin süresi güncellenir. Diğer görevler korunur.</p>
          {duties.map((k) => (
            <label className="desk-check" key={k}>
              <input
                type="checkbox"
                checked={roles.includes(k)}
                onChange={(e) =>
                  choose(
                    e.target.checked
                      ? [...roles, k]
                      : roles.filter((x) => x !== k),
                  )
                }
              />
              <span>
                <b style={{ color: badges[k][1] }}>{label(k)}</b>
                <small>{badges[k][2]}</small>
              </span>
            </label>
          ))}
          <label>
            Görev süresi
            <select value={duration} onChange={(e) => set(e.target.value)}>
              <option value="">Süresiz</option>
              <option value="24">24 saat</option>
              <option value="168">7 gün</option>
              <option value="720">30 gün</option>
              <option value="custom">Özel bitiş tarihi</option>
            </select>
          </label>
          {duration === "custom" && (
            <input name="expires" type="datetime-local" required />
          )}
        </>
      )}
      {timed && (
        <label>
          Süre
          <select name="hours">
            {[1, 6, ...(action === "mute" ? [12] : []), 24, 72, 168].map(
              (h) => (
                <option key={h} value={h}>
                  {h >= 72 ? h / 24 + " gün" : h + " saat"}
                </option>
              ),
            )}
          </select>
        </label>
      )}
      {op === "longSuspend" && (
        <label>
          Gün sayısı
          <input
            name="days"
            type="number"
            min="8"
            max="365"
            defaultValue="14"
            required
          />
        </label>
      )}
      {op === "deleteMember" && (
        <label>
          Hesap ve bağlı veriler kalıcı olarak silinecek. Onay için kullanıcı
          adını yaz.
          <input name="confirm" required autoComplete="off" />
        </label>
      )}
      <label>
        {op === "staff"
          ? "Kurucuya özel not"
          : op === "decide"
            ? "Yetkiliye açıklama"
            : "İşlem gerekçesi"}
        <textarea
          required={!granting}
          name="reason"
          maxLength={1000}
          rows={3}
        />
      </label>
      <output>{note}</output>
      <button
        className="primary"
        disabled={busy || (granting && !roles.length)}
      >
        {op === "decide"
          ? {
              approved: "Onayla",
              rejected: "Reddet",
              revise: "Düzenleme iste",
            }[action!] || "Kaydet"
          : granting
            ? "Görevleri kaydet"
            : "İşlemi onayla"}
      </button>
    </form>
  );
}
function Details({ title, data }: { title: string; data: unknown }) {
  if (data == null) return null;
  const x = data as Row;
  return (
    <details>
      <summary>{title}</summary>
      {(x.data?.cover || x.data?.image || x.avatar) && (
        <img
          loading="lazy"
          alt=""
          src={art(x.data?.cover || x.data?.image || x.avatar)}
          style={{ maxHeight: 130 }}
        />
      )}
      <pre>{JSON.stringify(data, null, 2)}</pre>
    </details>
  );
}
function ComparePages({ call, id }: { call: Call; id: string }) {
  const [pages, set] = useState<Reply>(),
    [error, warn] = useState(""),
    [waiting, wait] = useState(false);
  return (
    <div>
      {!pages ? (
        <button
          disabled={waiting}
          onClick={async () => {
            wait(true);
            try {
              set(await call("approvalPages", { id }, true));
            } catch {
              warn("Sayfalar açılamadı.");
            } finally {
              wait(false);
            }
          }}
        >
          {waiting ? "Sayfalar hazırlanıyor" : "Sayfaları karşılaştır"}
        </button>
      ) : (
        <details open>
          <summary>
            Sayfa önizlemesi · {pages.before.length} → {pages.after.length}
          </summary>
          {Array.from(
            { length: Math.max(pages.before.length, pages.after.length) },
            (_, i) => (
              <div key={i} className="desk-grid">
                {[pages.before[i], pages.after[i]].map((src, j) => (
                  <div key={j}>
                    <small>
                      {i + 1}. sayfa · {j ? "Önerilen" : "Mevcut"}
                    </small>
                    {src ? (
                      <a href={src} target="_blank" rel="noreferrer">
                        <img
                          loading="lazy"
                          alt={"Sayfa " + (i + 1)}
                          src={src}
                        />
                      </a>
                    ) : (
                      <p>Sayfa yok</p>
                    )}
                  </div>
                ))}
              </div>
            ),
          )}
        </details>
      )}
      {error}
    </div>
  );
}
function Log({ r }: { r: Row }) {
  return (
    <div className="desk-card">
      <div className="desk-between">
        <strong>
          {label(r.action)} · {r.username || "Sistem"}
        </strong>
        <span className="desk-tag">{r.success ? "Başarılı" : "Başarısız"}</span>
      </div>
      <small>
        {fmt(r.created_at)} · {label(r.role)} · {r.target}
      </small>
      {r.reason && <p>{r.reason}</p>}
      <Details title="Önce" data={r.old_value} />
      <Details title="Sonra" data={r.new_value} />
    </div>
  );
}

function TeamRosterForm({r,call,done}:{r:Row;call:Call;done:(r:Reply)=>void}) {
  const [included,setIncluded]=useState(Boolean(r.included)),[hidden,setHidden]=useState(Boolean(r.hidden)),[featured,setFeatured]=useState(Boolean(r.featured)),[order,setOrder]=useState(r.sort_order||0),[roles,setRoles]=useState<string[]>(r.team_roles||[]),[busy,setBusy]=useState(false),[error,setError]=useState("");
  return <article className="desk-card">
    <div className="desk-between"><Link href={"/profil/"+r.username}>@{r.username}</Link><span className="desk-tag">{r.founder?"Kurucu":r.banned||r.suspended?"Hesap kısıtlı":r.included?(r.hidden?"Gizli":"Ekipte"):"Ekipte değil"}</span></div>
    {r.founder?<p>Kurucu her zaman ilk sırada gösterilir.</p>:<form onSubmit={async e=>{e.preventDefault();setBusy(true);setError("");try{done(await call("teamSave",{id:r.id,included,hidden,featured,order,roles}));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>
      <p>Bu ayarlar yalnızca herkese açık ekip sayfasını düzenler; yönetim yetkisi vermez.</p>
      <label><input type="checkbox" checked={included} onChange={e=>setIncluded(e.target.checked)}/> Ekibe dahil et</label>
      <fieldset className="desk-line"><legend>Ekip görevleri</legend>{duties.map(k=><label key={k}><input type="checkbox" checked={roles.includes(k)} onChange={e=>setRoles(e.target.checked?[...roles,k]:roles.filter(x=>x!==k))}/>{label(k)}</label>)}</fieldset>
      <div className="desk-line"><label><input type="checkbox" checked={hidden} onChange={e=>setHidden(e.target.checked)}/> Geçici olarak gizle</label><label><input type="checkbox" checked={featured} onChange={e=>setFeatured(e.target.checked)}/> Öne çıkar</label><label>Sıralama <input type="number" min="-10000" max="10000" value={order} required onChange={e=>setOrder(Number(e.target.value))}/></label></div>
      {error&&<p role="alert">{error}</p>}
      <button type="submit" className="primary" disabled={busy||(included&&!roles.length)}>{busy?"Kaydediliyor…":"Kaydet"}</button>
    </form>}
  </article>;
}

export default function Desk({ s }: { s: State }) {
  const actor = s.user!.id,
    owner = s.access.includes("owner");
  const [tab, select] = useState("home"),
    [side, collapse] = useState(false),
    [mobile, toggle] = useState(false);
  const [query, filter] = useState<Fields>({}),
    [page, go] = useState(0),
    [response, show] = useState<Reply>(),
    [loading, wait] = useState(true),
    [notice, msg] = useState(""),
    [revision, bump] = useState(0);
  const [job, ask] = useState<Operation>(),
    [editor, edit] = useState<{ kind: string; r?: Row; readonly?: boolean }>(),
    [find, lookup] = useState(false);
  const call = useCallback<Call>(
    async (op, p, read = false, signal) => {
      const r = await fetch("/api/desk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...p, op, actor, read }),
        cache: "no-store",
        signal,
      });
      if (r.status === 403) {
        location.replace("/profil");
        throw Error("Yetki veya oturum değişti.");
      }
      if (!r.ok)
        throw Error(
          r.status === 429
            ? "Çok sık işlem yaptın. Biraz bekle."
            : "İstek tamamlanamadı.",
        );
      const data: Reply = await r.json();
      if (data.problem) throw Error(data.problem);
      return data;
    },
    [actor],
  );
  const menu = {
    ...sections,
    ...(!owner
      ? { logs: "İşlem Geçmişim", approvals: "Onay Bekleyen İşlemlerim" }
      : { chapters: "Tüm Bölümler" }),
  } as Fields;
  const books = s.items.filter((i) => i.kind === "manga");
  const rows = response?.rows || [];
  const nav = (k: string, q: Fields = {}) => {
    select(k);
    toggle(false);
    go(0);
    filter(q);
    show(undefined);
    msg("");
  };
  function close() {
    ask(undefined);
    edit(undefined);
    lookup(false);
  }
  function done(d: Reply) {
    close();
    msg(
      d.pending
        ? "Kurucu onayına gönderildi."
        : d.decision === "stale"
          ? "İçerik ya da yetki değişti. İşlem uygulanmadı."
          : "İşlem tamamlandı.",
    );
    bump((n) => n + 1);
  }
  useEffect(() => {
    const c = new AbortController();
    wait(true);
    const timer = setTimeout(
      () => {
        call(tab, { ...query, page }, true, c.signal)
          .then((data) => {
            if (!c.signal.aborted) {
              show(data);
              wait(false);
            }
          })
          .catch((e) => {
            if (!c.signal.aborted) {
              msg(e.message);
              show(undefined);
              wait(false);
            }
          });
      },
      query.search ? 300 : 10,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [tab, page, query, revision, call]);
  useEffect(() => {
    const check = () => {
      if (!document.hidden)
        call("session", {}, true)
          .then((v) => {
            if (
              v.owner !== owner ||
              (!owner &&
                v.duties.map((x) => "staff:" + x).join() != s.access.join())
            )
              location.reload();
          })
          .catch(() => {});
    };
    const n = setInterval(check, 30000);
    window.addEventListener("focus", check);
    window.addEventListener("moe:staff", check);
    return () => {
      clearInterval(n);
      window.removeEventListener("focus", check);
      window.removeEventListener("moe:staff", check);
    };
  }, [call, owner, s.access]);
  const input = (k: string) => ({
    value: query[k] || "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      filter({ ...query, [k]: e.target.value });
      go(0);
    },
  });
  const btn = (
    r: Row,
    op: string,
    action?: string,
    title?: string,
    role?: string,
  ) => (
    <button
      key={op + (action || "") + (role || "")}
      onClick={() => ask({ op, r, action, role })}
    >
      {title || label(action || op)}
    </button>
  );
  const member = (r: Row) => (
    <div className="desk-line">
      <Avatar r={r} />
      <div>
        <a href={"/profil/" + r.username} target="_blank" rel="noreferrer">
          <b>@{r.username}</b>
        </a>
        <small>{fmt(r.created_at)}</small>
      </div>
    </div>
  );
  const chapter = async (r: Row) => {
    try {
      const d = await call("chapter", { id: r.id }, true);
      if (!d.rows[0]) throw Error("Bölüm bulunamadı.");
      edit({ kind: "chapter", r: d.rows[0] });
    } catch (e) {
      msg((e as Error).message);
    }
  };
  return (
    <div
      className={
        "moe-desk" + (side ? " slim" : "") + (mobile ? " expanded" : "")
      }
    >
      <aside>
        <div className="desk-between">
          <strong>Yönetim</strong>
          <button title="Menüyü daralt" onClick={() => collapse(!side)}>
            <PanelLeft size={17} />
          </button>
        </div>
        {Object.keys(icons)
          .filter((k) => allowed(s.access, k))
          .map((k) => {
            const Icon = icons[k];
            return (
              <button
                key={k}
                title={menu[k]}
                aria-current={tab === k ? "page" : undefined}
                onClick={() => nav(k)}
              >
                <Icon size={17} />
                <span>{menu[k]}</span>
              </button>
            );
          })}
        {owner && (
          <Link
            href="/yonetim?araclar=1"
            prefetch={false}
            title="Kurucu araçları"
          >
            <Settings size={17} />
            <span>Kurucu araçları</span>
          </Link>
        )}
      </aside>
      <section>
        <div className="desk-between">
          <div className="desk-line">
            <button
              className="desk-mobile"
              aria-label="Yönetim menüsü"
              aria-expanded={mobile}
              onClick={() => toggle(!mobile)}
            >
              <Menu size={20} />
            </button>
            <h2>{menu[tab]}</h2>
          </div>
          <div>
            <b>@{s.user!.username}</b>
            <Badges roles={owner ? ["owner"] : s.user!.duties || []} />
          </div>
        </div>
        {notice && (
          <button role="status" className="desk-note" onClick={() => msg("")}>
            {notice}
            <X size={16} />
          </button>
        )}
        {response && Object.keys(response.stats).length > 0 && (
          <div className="desk-stats">
            {Object.entries(response.stats).map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <strong>{v.toLocaleString("tr-TR")}</strong>
              </div>
            ))}
          </div>
        )}
        {tab === "home" ? (
          <>
            <div className="desk-line">
              {owner && (
                <button className="primary" onClick={() => lookup(true)}>
                  <Plus size={16} /> Yetkili Ekle
                </button>
              )}
              <button onClick={() => nav("approvals", { filter: "pending" })}>
                {menu.approvals}
                <ChevronRight size={15} />
              </button>
            </div>
            <h3>Son işlemler</h3>
          </>
        ) : (
          <div className="desk-tools">
            <div className="desk-line">
              <label className="desk-search">
                <Search size={17} />
                <input
                  placeholder={
                    tab === "comments" || tab === "reports"
                      ? "Kullanıcı, manga veya yorum ara"
                      : "Ara…"
                  }
                  aria-label="Kayıtlarda ara"
                  {...input("search")}
                />
              </label>
              {filters[tab] && (
                <select aria-label="Filtre" {...input("filter")}>
                  <option value="">
                    {tab === "comments"
                      ? "En yeni"
                      : tab === "reports"
                        ? "Açık şikâyetler"
                        : "Tümü"}
                  </option>
                  {Object.entries(filters[tab]).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </select>
              )}
              {tab === "staff" && (
                <button className="primary" onClick={() => lookup(true)}>
                  <Plus size={16} /> Yetkili Ekle
                </button>
              )}
              {[
                "news",
                "announcements",
                "books",
                "chapters",
                "drafts",
              ].includes(tab) && (
                <button
                  className="primary"
                  onClick={() =>
                    edit({
                      kind:
                        tab === "news"
                          ? "news"
                          : tab === "announcements"
                            ? "notice"
                            : "chapter",
                    })
                  }
                >
                  <Plus size={16} />
                  {tab === "news"
                    ? "Haber oluştur"
                    : tab === "announcements"
                      ? "Duyuru oluştur"
                      : "Bölüm ekle"}
                </button>
              )}
              {["logs", "comments", "reports"].includes(tab) && (
                <>
                  <input type="date" aria-label="İlk gün" {...input("from")} />
                  <input type="date" aria-label="Son gün" {...input("to")} />
                </>
              )}
              {tab === "logs" && (
                <>
                  <select {...input("kind")} aria-label="İçerik türü">
                    <option value="">İçerik türü</option>
                    {[...duties, "staff", "approvals", "legacy", "media"].map(
                      (k) => (
                        <option key={k} value={k}>
                          {label(k)}
                        </option>
                      ),
                    )}
                  </select>
                  <select {...input("action")} aria-label="İşlem">
                    <option value="">İşlem türü</option>
                    {Object.entries(actions).map(([k, v]) => (
                      <option value={k} key={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </>
              )}
              {tab === "history" ? (
                <button onClick={() => nav("users")}>Üyelere dön</button>
              ) : (
                Object.values(query).some(Boolean) && (
                  <button onClick={() => nav(tab)}>Temizle</button>
                )
              )}
            </div>
          </div>
        )}
        {tab === "users" && (owner || s.access.includes("staff:users")) && <SocialModeration member={actor}/> }
        {tab === "teamRoster" && <p>Kullanıcı adıyla arayarak ekip üyesi ekleyebilir, çıkarabilir ve sıralayabilirsin. Küçük sıra numarası önce gösterilir.</p>}
        {loading ? (
          <div className="desk-skeleton" aria-label="Yükleniyor" />
        ) : (
          <>
            {!rows.length && (
              <p className="desk-empty">Bu görünümde kayıt yok.</p>
            )}
            {rows.slice(0, tab === "home" ? 5 : 15).map((r) => {
              if (tab === "teamRoster") return <TeamRosterForm key={r.id+":"+revision} r={r} call={call} done={done}/>;
              if (tab === "home" || tab === "logs")
                return <Log r={r} key={r.id} />;
              if (tab === "users" || tab === "staff")
                return (
                  <article className="desk-card" key={r.id}>
                    <div className="desk-between">
                      {member(r)}
                      <Badges roles={r.founder ? ["owner"] : r.duties} />
                      <span className="desk-tag">
                        {r.banned
                          ? "Yasaklı"
                          : r.suspended || r.grants?.some((g) => g.paused)
                            ? "Askıda"
                            : "Aktif"}
                      </span>
                    </div>
                    {tab === "staff" ? (
                      <>
                        {r.grants.map((g) => (
                          <small key={g.role}>
                            {label(g.role)} · {fmt(g.granted_at)} →{" "}
                            {g.expires ? fmt(g.expires) : "Süresiz"}
                          </small>
                        ))}
                        <p>
                          {r.total} işlem ·{" "}
                          {r.last_action || "Henüz işlem yapmadı"}
                        </p>
                        {r.notes?.map((n) => (
                          <small key={n.created_at}>
                            {fmt(n.created_at)} · {n.note}
                          </small>
                        ))}
                        <details>
                          <summary aria-label="Yetkili işlemleri">
                            <MoreHorizontal size={20} /> İşlemler
                          </summary>
                          <div className="desk-line">
                            <a
                              href={"/profil/" + r.username}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Profili görüntüle
                            </a>
                            {btn(r, "staff", "set", "Yeni rol ekle")}
                            {r.grants.map((g) => (
                              <span className="desk-line" key={g.role}>
                                {btn(
                                  r,
                                  "staff",
                                  "set",
                                  label(g.role) + " düzenle",
                                  g.role,
                                )}
                                {btn(
                                  r,
                                  "staff",
                                  "remove",
                                  label(g.role) + " kaldır",
                                  g.role,
                                )}
                              </span>
                            ))}
                            <button onClick={() => nav("logs", { id: r.id })}>
                              İşlem geçmişi
                            </button>
                            {btn(r, "staff", "note")}
                            {btn(
                              r,
                              "staff",
                              r.grants.some((g) => g.paused)
                                ? "resume"
                                : "pause",
                            )}
                            {btn(r, "staff", "clear")}
                          </div>
                        </details>
                      </>
                    ) : (
                      <>
                        <small>
                          {r.id} · Son etkinlik {fmt(r.last_active)}
                        </small>
                        <p>
                          {r.comments} yorum · {r.warnings} uyarı{" "}
                          {r.limits?.map(label).join(" · ")}
                        </p>
                        {r.bio && <p>{r.bio}</p>}
                        {r.banner && (
                          <img
                            className="desk-banner"
                            alt="Profil bannerı"
                            src={art(r.banner)}
                            loading="lazy"
                          />
                        )}
                        <div className="desk-line">
                          <button onClick={() => nav("history", { id: r.id })}>
                            Ceza geçmişi
                          </button>
                          {!r.founder && (!r.staff || owner) && (
                            <details>
                              <summary>Üye işlemleri</summary>
                              <div className="desk-line">
                                {[
                                  "warn",
                                  "avatar",
                                  "banner",
                                  "bio",
                                  "mute",
                                  "profile",
                                  "suspend",
                                ].map((k) => btn(r, "sanction", k))}
                                {btn(r, "longSuspend")}
                                {btn(r, "ban")}
                                {owner && btn(r, "deleteMember")}
                              </div>
                            </details>
                          )}
                        </div>
                      </>
                    )}
                  </article>
                );
              if (tab === "mutes" || tab === "history")
                return (
                  <article key={r.id} className="desk-card">
                    {member(r)}
                    <h4>
                      {label(r.kind)} ·{" "}
                      {r.active
                        ? "Aktif"
                        : r.ends || r.lift_reason
                          ? "Sona erdi"
                          : "Kaydedildi"}
                    </h4>
                    <p>{r.reason}</p>
                    <small>
                      @{r.by_name} · Bitiş {fmt(r.ends)} {r.lift_reason}
                    </small>
                    {r.active && (owner || r.actor === actor) && btn(r, "lift")}
                  </article>
                );
              if (tab === "comments" || tab === "reports")
                return (
                  <article className="desk-card" key={r.id}>
                    <div className="desk-between">
                      {member(r)}
                      <a href={linkFor(r)} target="_blank" rel="noreferrer">
                        {r.title}
                        {r.reader_label||r.chapter ? " · Bölüm " + (r.reader_label||r.num) : ""}{r.reader_position?" · Sayfa "+r.reader_position:""} ↗
                      </a>
                    </div>
                    <p>{r.body}</p>
                    <small>
                      {r.spam ? "Spam" : r.hidden ? "Gizli" : "Yayında"}{" "}
                      {r.spoiler ? " · Spoiler" : ""} · {r.likes} beğeni ·{" "}
                      {r.replies} yanıt · {r.reports} şikâyet
                    </small>
                    {r.reasons && <p>{r.reasons.join(" · ")}</p>}
                    <div className="desk-line">
                      {[
                        r.hidden ? "show" : "hide",
                        r.spoiler ? "reveal" : "spoiler",
                        "spam",
                        "warn",
                        "mute",
                        ...(r.reasons ? ["reject", "resolve"] : []),
                      ].map((k) => btn(r, "moderate", k))}
                      {btn(r, "review")}
                      {btn(r, "commentDelete", undefined, "Silme onayı iste")}
                    </div>
                  </article>
                );
              if (tab === "books")
                return (
                  <article className="desk-card desk-line" key={r.id}>
                    <img
                      className="desk-cover"
                      alt=""
                      loading="lazy"
                      src={art(r.cover)}
                    />
                    <div className="desk-grow">
                      <b>{r.title}</b>
                      <small>{r.alt}</small>
                      <p>
                        {r.total} bölüm · Son numara {r.latest ?? "—"} ·{" "}
                        {r.missing} eksik tam bölüm
                      </p>
                      <small>Güncelleme {fmt(r.updated)}</small>
                    </div>
                    <button onClick={() => edit({ kind: "chapter", r })}>
                      Bölüm ekle
                    </button>
                  </article>
                );
              if (tab === "chapters" || tab === "drafts")
                return (
                  <article className="desk-card" key={r.id}>
                    <h3>
                      {r.manga} · {r.variant || r.num} {r.title}
                    </h3>
                    <small>{r.publish_at ? fmt(r.publish_at) : "Taslak"}</small>
                    <div className="desk-line">
                      <button onClick={() => chapter(r)}>
                        Düzenle ve önizle
                      </button>
                      {btn(r, "chapterDelete", undefined, "Silme onayı iste")}
                    </div>
                  </article>
                );
              if (tab === "news" || tab === "announcements") {
                const news = tab === "news",
                  mine = owner || (news ? r.author : r.actor) === actor;
                const writable = news
                  ? mine
                  : r.actor === actor &&
                    ["draft", "revise", "rejected"].includes(r.state);
                return (
                  <article key={r.id} className="desk-card desk-line">
                    {(r.data.cover || r.data.image) && (
                      <img
                        className="desk-cover"
                        loading="lazy"
                        alt=""
                        src={art(r.data.cover || r.data.image)}
                      />
                    )}
                    <div className="desk-grow">
                      <strong>{r.data.title}</strong>
                      <small>
                        @{r.username} ·{" "}
                        {news
                          ? r.archived
                            ? "Arşiv"
                            : r.publish_at
                              ? fmt(r.publish_at)
                              : "Taslak"
                          : label(r.state) + " · " + audiences[r.data.audience]}
                      </small>
                      {!news && (
                        <small>
                          {fmt(r.sent_at || r.starts)} · {r.delivered} gönderim
                          · {r.reads} okunma · {r.clicks} tıklama
                        </small>
                      )}
                    </div>
                    <button
                      onClick={() =>
                        edit({
                          kind: news ? "news" : "notice",
                          r,
                          readonly: !writable,
                        })
                      }
                    >
                      {writable ? "Düzenle" : "Görüntüle"}
                    </button>
                    {news &&
                      mine &&
                      btn(r, "newsDelete", undefined, "Silme onayı iste")}
                  </article>
                );
              }
              const changed =
                r.state === "pending" &&
                owner &&
                JSON.stringify(r.snapshot) !== JSON.stringify(r.current_value);
              const current = r.current_value || r.snapshot;
              return (
                <article className="desk-card" key={r.id}>
                  <div className="desk-between">
                    {member(r)}
                    <b>{label(r.role)}</b>
                    <span className="desk-tag">{label(r.state)}</span>
                  </div>
                  <h3>
                    {label(r.action)} ·{" "}
                    {current?.data?.title ||
                      current?.title ||
                      current?.username ||
                      current?.book ||
                      r.target}
                  </h3>
                  {current?.body && <p>{current.body}</p>}
                  <p>{r.reason}</p>
                  {current?.source && (
                    <a href={linkFor(current)} target="_blank" rel="noreferrer">
                      Yorum sayfası ↗
                    </a>
                  )}
                  {current?.chapter === undefined &&
                    current?.book &&
                    current?.files && (
                      <a
                        target="_blank"
                        rel="noreferrer"
                        href={"/oku/" + current.book + "/" + current.id}
                      >
                        Bölümü aç ↗
                      </a>
                    )}
                  {current?.data?.body && (
                    <p>{current.data.body.slice(0, 350)}</p>
                  )}
                  {owner &&
                    r.state === "pending" &&
                    ["chapterEdit", "chapterDelete"].includes(r.action) && (
                      <ComparePages call={call} id={r.id} />
                    )}
                  <Details title="İstek oluşturulduğunda" data={r.snapshot} />
                  <Details title="Önerilen işlem" data={r.proposal} />
                  {changed && (
                    <>
                      <p>
                        İçerik değişmiş veya kaldırılmış. Bu istek uygulanamaz.
                      </p>
                      <Details title="Güncel içerik" data={r.current_value} />
                    </>
                  )}
                  {r.response && <p>Kurucu yanıtı · {r.response}</p>}
                  {owner && r.state === "pending" && (
                    <div className="desk-line">
                      {!changed && btn(r, "decide", "approved", "Onayla")}
                      {btn(r, "decide", "rejected", "Reddet")}
                      {btn(r, "decide", "revise", "Düzenleme iste")}
                    </div>
                  )}
                </article>
              );
            })}
            {tab !== "home" && (
              <Pager page={page} go={go} more={rows.length > 15} />
            )}
          </>
        )}
      </section>
      {find && (
        <Modal title="Yetkili Ekle" close={close}>
          <Find
            call={call}
            pick={(r) => {
              lookup(false);
              ask({ op: "staff", action: "set", r });
            }}
          />
        </Modal>
      )}
      {job && (
        <Modal title={label(job.action || job.op)} close={close}>
          <Form job={job} call={call} done={done} />
        </Modal>
      )}
      {editor && (
        <Modal
          title={
            editor.kind === "chapter"
              ? "Bölüm yönetimi"
              : editor.kind === "news"
                ? "Haberler"
                : "Duyurular"
          }
          close={close}
        >
          {editor.kind === "chapter" ? (
            <Chapter
              books={books}
              row={editor.r}
              call={call}
              done={done}
              owner={owner}
            />
          ) : (
            <Editor
              books={books}
              row={editor.r}
              call={call}
              done={done}
              owner={owner}
              notice={editor.kind === "notice"}
              readonly={!!editor.readonly}
            />
          )}
        </Modal>
      )}
    </div>
  );
}
