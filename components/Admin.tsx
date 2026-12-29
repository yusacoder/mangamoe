"use client";
import {unpack,formats,stages} from "@/lib/requests"
import Article from "./Article"
import { localDate } from "@/lib/model";
import { useState } from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  BookOpen,
  Layers,
  Newspaper,
  Image,
  MessageSquare,
  ClipboardList,
  Gift,
  Bell,
  Shield,
  Users,
  Settings,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  ExternalLink,
  Menu,
  Grid3X3,
  ChartNoAxesCombined,
  LifeBuoy,
  PanelTop,
} from "lucide-react";
import {
  FORMATS,
  DEMOGRAPHICS,
  STATUS,
  DIRECTIONS,
  AGE_RATINGS,
  GENRES,
  unique,
  formatLabel,
  statusLabel,
} from "@/lib/catalog";
import HeroEditor from "./HeroEditor";
import { CommunityModeration } from "./CommunityFeedback";
import "./admin.css";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  art,
  fold,
  sections,
  info,
  permissions,
  split,
  categories,
  type State,
  type Fields,
  type Item,
} from "@/lib/model";
import { send } from "@/lib/client";
const Uploader = dynamic(() => import("./Uploader"));
const AlgorithmManagement = dynamic(() => import("./AlgorithmManagement"));
const SupportManagement = dynamic(() => import("./SupportManagement"));
const ContentEngine=dynamic(()=>import("./ContentEngine"));
const ShellManagement = dynamic(() => import("./ShellManagement"));
const groups: Fields = {
  overview: "Genel bakış",
  manga: "Manga yönetimi",
  bolum: "Bölüm yönetimi",
  haber: "Haber yönetimi",
  gorunum: "Görünüm ve türler",
  moderasyon: "Moderasyon",
  basvuru: "Başvuru merkezi",
  magaza: "Mağaza ve hediyeler",
  bildirim: "Bildirim gönder",
  kayit: "İşlem kayıtları",
  owner: "Kullanıcılar ve roller",
  settings: "Site ayarları",
  algorithm: "İçerik Algoritması ve İstatistikler",
  engine: "İçerik Merkezi",
  shell: "Navbar ve Footer Yönetimi",
  support: "Destek Merkezi Yönetimi",
};
const fields: Record<string, Fields> = {
  manga: {
    original: "Özgün ad",
    en: "İngilizce",
    ja: "Japonca",
    aliases: "Alternatif adlar",
    synopsis: "Orijinal açıklama",
    writer: "Yazar",
    artist: "Çizer",
    genres: "Türler",
    demographic: "Hedef kitle",
    themes: "Temalar",
    format: "İçerik türü",
    year: "Yayın yılı",
    age: "Yaş sınırlaması",
    direction: "Okuma yönü",
    status: "Yayın durumu",
    translation: "Çeviri durumu",
    team: "Ekip",
    start: "Başlangıç",
    total: "Toplam bölüm",
    volumes: "Ciltler",
    mal_id: "MAL ID",
    score: "MAL puanı",
    mal_url: "MAL bağlantısı",
    banner: "Banner URL",

    choice: "Editörün seçimi",
  },
  haber: {
    category: "Kategori",
    body: "İçerik · Markdown",
    tags: "Etiketler",
    source: "Kaynak URL",
    related: "İlgili manga kısa adı",
    pin: "Sabitle",
  },
  magaza: { type: "Ürün türü", daily: "Günlük hediyeye dahil" },
  gorunum: {
    genres: "Türler",
    categories: "Haber kategorileri",
  },
  settings: {
    title: "SEO başlık",
    description: "SEO açıklama",
    members: "Okuma yalnızca üyelere açık",
    maintenance: "Bakım modu",
    ...Object.fromEntries(
      Object.entries(info).filter(
        ([k]) => !["haberler", "ekip", "basvuru"].includes(k),
      ),
    ),
  },
};
export default function Admin({
  s,
  rows,
}: {
  s: State;
  rows: Record<string, Record<string, unknown>[]>;
}) {
  const [tab, select] = useState("overview"),
    [navOpen, toggleNav] = useState(false),
    [filter, filterBy] = useState(""),
    [status, statusBy] = useState(""),
    [sort, sortBy] = useState("new"),
    [page, setPage] = useState(0),
    [memberPage, setMemberPage] = useState(0),
    [memberQuery, setMemberQuery] = useState(""),
    [activityPage, setActivityPage] = useState(0),
    [activityQuery, setActivityQuery] = useState(""),
    [editExisting, setEditExisting] = useState(false),
    [editing, setEditing] = useState(false),
    [genreQuery, setGenreQuery] = useState(""),
    [q, search] = useState(""),
    [d, set] = useState<Fields>({}),
    [id, key] = useState(""),
    [notice, msg] = useState(""),
    [mal, results] = useState<Fields[]>([]),
    [busy, lock] = useState(false);
  const router = useRouter(),
    all = (rows.items || []) as unknown as Item[];
  const items = all.filter((x) => x.kind === tab),
    setting = ["gorunum", "settings"].includes(tab);
  const filtered = items
    .filter(
      (x) =>
        (!status || (x.data.state || "Taslak") === status) &&
        fold(x.data.title + " " + x.id + " " + (x.data.format || "")).includes(
          fold(filter),
        ),
    )
    .sort((a, b) =>
      sort === "title"
        ? (a.data.title || "").localeCompare(b.data.title || "", "tr")
        : sort === "old"
          ? String(a.created_at).localeCompare(String(b.created_at))
          : String(b.created_at).localeCompare(String(a.created_at)),
    );
  const pageSize = 12;
  function paginate<T>(v: T[], current = page) {
    return v.slice(current * pageSize, (current + 1) * pageSize);
  }
  function pagination(n: number, current = page, change = setPage) {
    return (
      <div className="moe-admin-pagination">
        <span>
          {n} kayıt ·{" "}
          {Math.min(current + 1, Math.max(1, Math.ceil(n / pageSize)))} /{" "}
          {Math.max(1, Math.ceil(n / pageSize))}
        </span>
        <button
          disabled={current === 0}
          onClick={() => change((p) => p - 1)}
          aria-label="Önceki sayfa"
        >
          <ChevronLeft size={18} />
        </button>
        <button
          disabled={(current + 1) * pageSize >= n}
          onClick={() => change((p) => p + 1)}
          aria-label="Sonraki sayfa"
        >
          <ChevronRight size={18} />
        </button>
      </div>
    );
  }
  function editItem(x?: Item) {
    set(
      x
        ? {
            ...x.data,
            date: x.data.date ? localDate(x.data.date) : "",
            ...(tab === "manga"
              ? {
                  format: formatLabel(x.data.format),
                  status: statusLabel(x.data.status),
                }
              : {}),
          }
        : {
            state: "Taslak",
            ...(tab === "manga"
              ? {
                  format: "Manga",
                  status: "Devam Ediyor",
                  direction: "Sağdan sola",
                }
              : {}),
          },
    );
    key(x?.id || "");
    setEditExisting(!!x);
    setEditing(true);
  }
  function choose(k: string) {
    select(k);
    key("");
    msg("");
    results([]);
    setEditing(false);
    setPage(0);
    setMemberPage(0);
    setMemberQuery("");
    setActivityPage(0);
    setActivityQuery("");
    filterBy("");
    statusBy("");
    toggleNav(false);
    window.scrollTo({ top: 0 });
    set(["gorunum", "settings"].includes(k) ? s.settings : {});
  }
  async function run(op: string, body: object = {}) {
    if (busy) return;
    lock(true);
    try {
      await send(op, body);
      msg("Kaydedildi.");
      router.refresh();
      return true;
    } catch {
      msg(
        "İşlem başarısız. İzinleri, zorunlu alanları ve mükerrer kayıtları kontrol et.",
      );
      return false;
    } finally {
      lock(false);
    }
  }
  const put = (k: string, v: string) => set((old) => ({ ...old, [k]: v }));
  function input(k: string, label: string) {
    const props = {
      value: d[k] || "",
      onChange: (
        e: React.ChangeEvent<
          HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
        >,
      ) => put(k, e.target.value),
    };
    const options: Record<string, string[]> = {
      format: FORMATS,
      demographic: DEMOGRAPHICS,
      status: STATUS,
      age: AGE_RATINGS,
      direction: DIRECTIONS,
      type: ["Banner", "Çerçeve"],
      state: ["Taslak", "Zamanlı", "Yayında"],
      category: [...categories, ...split(s.settings.categories)],
      ...Object.fromEntries(
        ["daily", "pin", "members", "maintenance", "featured", "choice"].map(
          (k) => [k, ["Hayır", "Evet"]],
        ),
      ),
    };
    if (k === "genres" && tab === "manga") {
      const picked = split(d.genres);
      const genres = unique([
        ...GENRES,
        ...split(s.settings.genres),
        ...all
          .filter((x) => x.kind === "manga")
          .flatMap((x) => split(x.data.genres)),
        ...picked,
      ]).filter((x) => !DEMOGRAPHICS.some((y) => fold(x) === fold(y)));
      return (
        <div className="moe-admin-genres" key={k}>
          <label>
            Türler
            <input
              placeholder="Tür ara…"
              value={genreQuery}
              onChange={(e) => setGenreQuery(e.target.value)}
            />
          </label>
          <div className="moe-admin-tabs">
            {picked.map((g) => (
              <button
                type="button"
                className="active"
                key={g}
                onClick={() => put(k, picked.filter((x) => x !== g).join(", "))}
              >
                {g} ×
              </button>
            ))}
          </div>
          <div className="moe-admin-genre-options">
            {genres
              .filter(
                (g) =>
                  fold(g).includes(fold(genreQuery)) && !picked.includes(g),
              )
              .map((g) => (
                <button
                  type="button"
                  key={g}
                  onClick={() => put(k, [...picked, g].join(", "))}
                >
                  + {g}
                </button>
              ))}
          </div>
        </div>
      );
    }
    return (
      <label key={k}>
        {label}
        {Object.hasOwn(options, k) ? (
          <select {...props}>
            <option value="">Seç</option>
            {unique([...options[k], d[k] || ""]).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        ) : ["body", "description", "synopsis", ...Object.keys(info)].includes(
            k,
          ) ? (
          <textarea {...props} />
        ) : (
          <input
            required={k === "title" || k === "date"}
            type={k === "date" ? "datetime-local" : "text"}
            {...props}
          />
        )}
      </label>
    );
  }
  const order = d.sections
      ? [
          ...new Set([
            ...split(d.sections)
              .map(Number)
              .filter(
                (n) => Number.isInteger(n) && n >= 0 && n < sections.length,
              ),
            ...sections.map((_, i) => i),
          ]),
        ]
      : sections.map((_, i) => i),
    hidden = split(d.hidden);
  const memberRows = (rows.members || s.people).filter((p) =>
    fold(String(p.username) + " " + String(p.role)).includes(fold(memberQuery)),
  );
  const [requestFilter,setRequestFilter]=useState("")
  const requests=(rows.activity||[]).filter(x=>x.kind==="request"&&!unpack(String(x.body)).merged)
  const username=(x:Record<string,unknown>)=>String(rows.members?.find(m=>m.id===x.member)?.username||"Üye")
  const votes=(x:Record<string,unknown>)=>Number(rows.voteCounts?.find(m=>m.id===x.id)?.total||0)
  const activityRows = (rows.activity || []).filter(
    (x) =>
      (x.kind!=="request"||requests.includes(x))&&
      (tab!=="moderasyon"||!requestFilter||requests.includes(x)&&["all","top",unpack(String(x.body)).format,unpack(String(x.body)).stage].includes(requestFilter))&&
      (x.kind === "application") === (tab === "basvuru") &&
      fold(
        String(x.kind) + " " + String(x.subject) + " " + username(x)+" "+String(x.body),
      ).includes(fold(activityQuery)),
  );
  if(requestFilter==="top")activityRows.sort((a,b)=>votes(b)-votes(a))
  const auditRows = (rows.audit || []).filter((x) =>
    fold(
      String(x.created_at) + " " + String(x.action) + " " + String(x.resource),
    ).includes(fold(filter)),
  );
  return (
    <div className="moe-admin">
      <aside
        className={navOpen ? "moe-admin-sidebar open" : "moe-admin-sidebar"}
      >
        <div className="moe-admin-brand">
          <img src="/moe-logo.svg" alt="MOE" />
          <span>YÖNETİM MERKEZİ</span>
        </div>
        <button
          className="moe-admin-nav-toggle"
          onClick={() => toggleNav(!navOpen)}
          aria-expanded={navOpen}
        >
          <Menu size={18} /> Menü <ChevronDown size={15} />
        </button>
        <div className="moe-admin-nav-content">
          <label className="moe-admin-search">
            <Search size={16} />
            <input
              placeholder="Panelde ara"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {[
            [
              "ÇALIŞMA ALANI",
              ["overview", "manga", "bolum", "haber", "gorunum", "slider"],
            ],
            ["TOPLULUK", ["moderasyon", "basvuru", "magaza", "bildirim"]],
            [
              "SİSTEM",
              ["owner", "kayit", "settings", "shell", "engine", "algorithm", "support"],
            ],
          ].map(([category, keys]) => (
            <div className="moe-admin-navgroup" key={category as string}>
              <span>{category as string}</span>
              {(keys as string[])
                .filter(
                  (k) =>
                    (k === "overview" ||
                      s.access.includes(
                        ["settings", "algorithm", "support", "shell", "engine"].includes(
                          k,
                        )
                          ? "owner"
                          : k === "slider"
                            ? "gorunum"
                            : k,
                      )) &&
                    fold(k === "slider" ? "Hero Slider" : groups[k]).includes(
                      fold(q),
                    ),
                )
                .map((k) => {
                  const Icon =
                    {
                      overview: LayoutDashboard,
                      manga: BookOpen,
                      bolum: Layers,
                      haber: Newspaper,
                      gorunum: Grid3X3,
                      slider: Image,
                      moderasyon: MessageSquare,
                      basvuru: ClipboardList,
                      magaza: Gift,
                      bildirim: Bell,
                      owner: Users,
                      kayit: Shield,
                      settings: Settings,
                      algorithm: ChartNoAxesCombined,
                      engine: Layers,
                      shell: PanelTop,
                      support: LifeBuoy,
                    }[k] || Settings;
                  return (
                    <button
                      className={tab === k ? "active" : ""}
                      onClick={() => choose(k)}
                      key={k}
                    >
                      <Icon size={18} />
                      <span>{k === "slider" ? "Hero Slider" : groups[k]}</span>
                    </button>
                  );
                })}
            </div>
          ))}
          <Link className="moe-admin-back" href="/">
            <ExternalLink size={16} /> Siteye dön
          </Link>
        </div>
      </aside>
      <div className="moe-admin-main">
        <div className="moe-admin-top">
          <div>
            <span>MOE / YÖNETİM</span>
            <h2>{tab === "slider" ? "Hero Slider" : groups[tab]}</h2>
          </div>
          <div className="moe-admin-account">
            <Link href="/bildirimler" aria-label="Bildirimler">
              <Bell size={19} />
              {s.alerts.filter((x) => !x.seen).length > 0 && (
                <b>{s.alerts.filter((x) => !x.seen).length}</b>
              )}
            </Link>
            <Link href="/profil">
              <img src={art(s.user?.profile.avatar)} alt="" />
              <span>
                {s.user?.username}
                <small>{s.user?.role}</small>
              </span>
            </Link>
          </div>
        </div>
        {notice && (
          <p className="moe-admin-notice" role="status">
            {notice}
          </p>
        )}
        {tab === "overview" && (
          <>
            <section className="moe-admin-welcome">
              <small>YÖNETİM MERKEZİ</small>
              <h3>Hoş geldin, {s.user?.username}</h3>
              <p>
                İçeriklerini, topluluğunu ve site ayarlarını tek bir yerden
                yönet.
              </p>
            </section>
            <div className="moe-admin-stats">
              {rows.stats?.map((x) => (
                <div key={String(x.label)}>
                  <span>{String(x.label)}</span>
                  <strong>
                    {x.value === null || x.value === undefined
                      ? "—"
                      : x.unit === "bytes"
                        ? (Number(x.value) / 1024 ** 2).toFixed(2) + " MB"
                        : Number(x.value).toLocaleString("tr-TR")}
                  </strong>
                  {x.hint != null && <small>{String(x.hint)}</small>}
                </div>
              ))}
            </div>
            {!rows.stats?.length && (
              <p>
                İstatistikleri görüntülemek için ilgili yönetim iznine sahip
                olmalısın.
              </p>
            )}
            <div className="moe-admin-panel">
              <h3>Hızlı işlemler</h3>
              <div className="moe-admin-toolbar">
                {[
                  ["manga", "Manga yönetimi"],
                  ["bolum", "Bölüm yükle"],
                  ["haber", "Haber yönetimi"],
                  ["slider", "Slider düzenle"],
                  ["moderasyon", "Moderasyon"],
                ]
                  .filter(([k]) =>
                    s.access.includes(k === "slider" ? "gorunum" : k),
                  )
                  .map(([k, label]) => (
                    <button key={k} onClick={() => choose(k)}>
                      {label}
                    </button>
                  ))}
              </div>
            </div>
          </>
        )}
        {tab === "engine" && s.access.includes("owner") && <ContentEngine books={all.filter(x=>x.kind==="manga")} />}
        {tab === "shell" && s.access.includes("owner") && <ShellManagement />}
        {tab === "algorithm" && s.access.includes("owner") && (
          <AlgorithmManagement items={all} />
        )}
        {tab === "support" && s.access.includes("owner") && (
          <SupportManagement />
        )}
        {tab === "slider" && (
          <HeroEditor
            value={s.settings.heroSlides}
            books={s.items.filter((x) => x.kind === "manga")}
            busy={busy}
            save={async (value) => {
              await run("appearance", { data: { heroSlides: value } });
            }}
          />
        )}
        {tab === "bolum" && (
          <Uploader
            remove={async (id) => {
              if (confirm("Bu bölüm kalıcı olarak silinsin mi?"))
                await run("removeChapter", { id });
            }}
            items={(rows.items ? all : s.items).filter(
              (x) =>
                x.kind === "manga" &&
                formatLabel(x.data.format) !== "Light Novel",
            )}
            rows={rows}
            commit={async (data, files) => {
              if (!(await run("chapter", { data, files })))
                throw Error("Kaydedilemedi");
            }}
          />
        )}
        {tab === "manga" && (
          <>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  results(
                    await send(
                      "search",
                      {
                        q: new FormData(e.currentTarget).get("q"),
                        refresh:
                          (
                            e.nativeEvent as SubmitEvent
                          ).submitter?.getAttribute("data-refresh") === "true",
                      },
                      "mal",
                    ),
                  );
                } catch {
                  msg("MAL katalog isteği başarısız.");
                }
              }}
            >
              <input name="q" placeholder="MAL adı, ID veya bağlantı" />
              <button className="chip">MyAnimeList’te ara</button>
              {s.access.includes("owner") && (
                <button className="chip" type="submit" data-refresh="true">
                  MAL verisini yenile
                </button>
              )}
            </form>
            {mal.map((x) => (
              <button
                className="entry"
                key={x.mal_id}
                onClick={() => {
                  const data = { ...x };
                  delete data.cache_fallback;
                  set({
                    ...data,
                    state: "Taslak",
                    format: formatLabel(x.format),
                    status: statusLabel(x.status),
                    year: x.start?.slice(0, 4) || "",
                  });
                  key("");
                  setEditing(true);
                  setEditExisting(false);
                  results([]);
                }}
              >
                <img src={art(x.cover)} alt="" />
                {x.title}
                {x.cache_fallback === "Evet" && (
                  <small>MAL geçici olarak erişilemiyor · Kayıtlı bilgi</small>
                )}
              </button>
            ))}
          </>
        )}
        {fields[tab] && (
          <>
            {!setting && (
              <section className="moe-admin-panel">
                <div className="moe-admin-panel-head">
                  <h3>Kayıtlar</h3>
                  <button onClick={() => editItem()}>
                    <Plus size={16} /> Yeni kayıt
                  </button>
                </div>
                <div className="moe-admin-toolbar">
                  <input
                    aria-label="Kayıtlarda ara"
                    placeholder="Kayıtlarda ara"
                    value={filter}
                    onChange={(e) => {
                      filterBy(e.target.value);
                      setPage(0);
                    }}
                  />
                  <select
                    aria-label="Yayın durumu filtresi"
                    value={status}
                    onChange={(e) => {
                      statusBy(e.target.value);
                      setPage(0);
                    }}
                  >
                    <option value="">Tüm durumlar</option>
                    {["Taslak", "Zamanlı", "Yayında"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Sıralama"
                    value={sort}
                    onChange={(e) => {
                      sortBy(e.target.value);
                      setPage(0);
                    }}
                  >
                    <option value="new">En yeni</option>
                    <option value="old">En eski</option>
                    <option value="title">A–Z</option>
                  </select>
                </div>
                <div className="moe-admin-list">
                  {paginate(filtered).map((x) => (
                    <div key={x.id} className="moe-admin-item">
                      <img alt="" src={art(x.data.cover)} />
                      <div>
                        <strong>{x.data.title}</strong>
                        <small>
                          {x.data.format || x.kind} · {x.data.state || "Taslak"}
                        </small>
                      </div>
                      <button onClick={() => editItem(x)}>Düzenle</button>
                      <button
                        disabled={
                          busy ||
                          (formatLabel(x.data.format) === "Light Novel" &&
                            x.data.state !== "Yayında")
                        }
                        onClick={() =>
                          run("item", {
                            id: x.id,
                            kind: tab,
                            data: {
                              ...x.data,
                              state:
                                x.data.state === "Yayında"
                                  ? "Taslak"
                                  : "Yayında",
                            },
                          })
                        }
                      >
                        {x.data.state === "Yayında"
                          ? "Yayından kaldır"
                          : "Yayımla"}
                      </button>
                    </div>
                  ))}
                </div>
                {!filtered.length && (
                  <p className="moe-admin-empty">Kayıt bulunamadı.</p>
                )}
                {pagination(filtered.length)}
                {items.length === 1000 && <p>Son 1.000 kayıt gösteriliyor.</p>}
              </section>
            )}
            {(setting || editing) && (
              <section className="moe-admin-panel">
                <div className="moe-admin-panel-head">
                  <h3>
                    {setting
                      ? "Ayarlar"
                      : items.some((x) => x.id === id)
                        ? "Kaydı düzenle"
                        : "Yeni kayıt"}
                  </h3>
                  {!setting && (
                    <button onClick={() => setEditing(false)}>Kapat</button>
                  )}
                </div>
                <form
                  className="moe-admin-formgrid"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (setting) {
                      const data = Object.fromEntries(
                        [
                          ...Object.keys(fields[tab]),
                          ...(tab === "gorunum" ? ["sections", "hidden"] : []),
                        ].map((k) => [k, d[k] || ""]),
                      );
                      run(tab === "settings" ? "settings" : "appearance", {
                        data,
                      });
                    } else {
                      if (!editExisting && all.some((x) => x.id === id)) {
                        msg(
                          "Bu kısa ad zaten kullanılıyor. Kaydı açarak düzenle.",
                        );
                        return;
                      }
                      run("item", {
                        id,
                        kind: tab,
                        data: {
                          ...d,
                          ...(tab === "manga" &&
                          formatLabel(d.format) === "Light Novel"
                            ? { state: "Taslak" }
                            : {}),
                          date: d.date ? new Date(d.date).toISOString() : "",
                        },
                      });
                    }
                  }}
                >
                  {!setting && (
                    <>
                      <label>
                        Kısa ad
                        <input
                          pattern="[a-z0-9-]+"
                          placeholder="ornek-seri"
                          required
                          value={id}
                          readOnly={editExisting}
                          onChange={(e) => key(e.target.value)}
                        />
                      </label>
                      {input("title", "Türkçe başlık")}
                      {tab==="manga"&&<label><input type="checkbox" checked={d.autoResearch!=="no"} onChange={e=>set({...d,autoResearch:e.target.checked?"yes":"no"})}/> Bölümleri otomatik araştır ve getir</label>}
                      {input("cover", "Kapak URL")}
                      {input("description", "Türkçe açıklama")}
                    </>
                  )}
                  {Object.entries(fields[tab]).map(([k, label]) =>
                    input(k, label),
                  )}
                  {tab === "manga" &&
                    formatLabel(d.format) === "Light Novel" && (
                      <p className="moe-admin-span">
                        Light Novel için metin okuyucusu henüz desteklenmiyor.
                        Bu kayıt yalnızca taslak olarak saklanabilir.
                      </p>
                    )}
                  {tab==="haber"&&<details><summary>Haber önizlemesi</summary><Article item={{data:d,id,kind:"haber"}}/></details>}
                  {tab === "haber" && (
                    <div className="row">
                      {[
                        ["Kalın", "**metin**"],
                        ["Başlık", "## Başlık"],
                        ["Görsel", "![açıklama](https://)"],
                        ["Bağlantı", "[metin](https://)"],
                      ].map(([l, v]) => (
                        <button
                          type="button"
                          className="chip"
                          key={l}
                          onClick={() =>
                            put("body", (d.body || "") + "\n\n" + v)
                          }
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                  )}
                  {tab === "gorunum" &&
                    order.map((n, i) => (
                      <div key={n} className="row">
                        <input
                          type="checkbox"
                          checked={!hidden.includes(String(n))}
                          onChange={(e) =>
                            put(
                              "hidden",
                              (e.target.checked
                                ? hidden.filter((x) => x !== String(n))
                                : [...hidden, String(n)]
                              ).join(","),
                            )
                          }
                        />
                        {sections[n]}
                        <button
                          disabled={!i}
                          type="button"
                          onClick={() => {
                            order.splice(i, 1);
                            order.splice(i - 1, 0, n);
                            put("sections", order.join(","));
                          }}
                        >
                          ↑
                        </button>
                      </div>
                    ))}
                  {!setting &&
                    (tab === "manga" &&
                    formatLabel(d.format) === "Light Novel" ? (
                      <label>
                        Yayın durumu
                        <select
                          value="Taslak"
                          onChange={() => put("state", "Taslak")}
                        >
                          <option>Taslak</option>
                        </select>
                      </label>
                    ) : (
                      input("state", "Yayın durumu")
                    ))}
                  {d.state === "Zamanlı" && input("date", "Yerel yayın tarihi")}
                  <button disabled={busy} className="btn">
                    Kaydet
                  </button>
                  {items.some((x) => x.id === id) && (
                    <button className="destructive"
                      type="button"
                      onClick={() =>
                        confirm("Kayıt silinsin mi?") &&
                        run("remove", { kind: tab, id })
                      }
                    >
                      Sil
                    </button>
                  )}
                </form>
              </section>
            )}
          </>
        )}
        {tab === "moderasyon" && <CommunityModeration />}
        {["moderasyon", "basvuru"].includes(tab) && (
          <section className="moe-admin-panel">
            <h3>
              {tab === "basvuru" ? "Başvurular" : "Eski topluluk kayıtları"}
            </h3>
            <input
              value={activityQuery}
              placeholder="Kayıtlarda ara"
              onChange={(e) => {
                setActivityQuery(e.target.value);
                setActivityPage(0);
              }}
            />
            {tab==="moderasyon"&&<select aria-label="Talep filtresi" value={requestFilter} onChange={e=>{setRequestFilter(e.target.value);setActivityPage(0)}}>
<option value="">Tüm kayıtlar</option><option value="all">Yeni talepler ({requests.length})</option><option value="top">En çok oy alanlar</option>
{[...stages,...formats].map(v=><option key={v} value={v}>{v} ({requests.filter(x=>[unpack(String(x.body)).stage,unpack(String(x.body)).format].includes(v)).length})</option>)}</select>}
            {paginate(activityRows, activityPage).map((a) => (
              <div className="panel" key={String(a.id)}>
                <small>
                  {String(a.kind)} · {String(a.subject)} ·{" "}
                  {String(a.created_at || "")}
                </small>
                {a.kind==="request"?(()=>{
const r=unpack(String(a.body))
return <div><h3>{r.title} · {r.format} · {votes(a)} oy</h3><small>@{username(a)} · {r.stage}</small><p>{r.note}</p>
{s.access.includes("owner")&&<>
<form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);run("requestStatus",{id:a.id,stage:data.get("stage"),note:data.get("note"),rights:data.has("rights")})}}>
<select name="stage" aria-label="Durum" defaultValue={r.stage}>{stages.map(x=><option key={x}>{x}</option>)}</select>
<input name="note" defaultValue={r.admin} placeholder="Herkese açık yönetici açıklaması" maxLength={500}/>
<label><input type="checkbox" name="rights"/> Yayın izinlerini kontrol ettim</label>
<button className="btn" disabled={busy}>Durumu kaydet</button></form>
{r.stage===stages[2]&&<button onClick={()=>{
const data={...r};for(const k of ["note","schema","stage","admin","merged"])delete data[k]
choose("manga");set({...data,state:"Taslak",direction:"Sağdan sola"});setEditing(true);setEditExisting(false)
}}>Manga taslağını hazırla</button>}
{requests.length>1&&<select value="" aria-label="Birleştir" onChange={e=>{if(e.target.value&&confirm("Oylar tekilleştirilerek bu talep seçilen kayda bağlansın mı?"))run("mergeRequests",{id:a.id,target:e.target.value})}}>
<option value="">Başka taleple birleştir…</option>{requests.filter(x=>x.id!==a.id).map(x=><option key={String(x.id)} value={String(x.id)}>{unpack(String(x.body)).title} · @{username(x)}</option>)}</select>}
</>}</div>})():<p>{String(a.body)}</p>}

                {tab === "moderasyon" && (
                  <div className="moe-admin-toolbar">
                    <button
                      onClick={() =>
                        run("moderate", {
                          id: a.id,
                          pin: a.pinned ? "no" : "yes",
                        })
                      }
                    >
                      {a.pinned ? "Çöz" : "Sabitle"}
                    </button>
                    <button className="destructive"
                      onClick={() =>
                        confirm("Silinsin mi?") && run("moderate", { id: a.id })
                      }
                    >
                      Sil
                    </button>
                  </div>
                )}
              </div>
            ))}
            {!activityRows.length && <p>Kayıt bulunamadı.</p>}
            {pagination(activityRows.length, activityPage, setActivityPage)}
          </section>
        )}
        {tab === "kayit" && (
          <section className="moe-admin-panel">
            <h3>İşlem kayıtları</h3>
            <input
              placeholder="İşlem veya kaynak ara"
              value={filter}
              onChange={(e) => {
                filterBy(e.target.value);
                setPage(0);
              }}
            />
            {paginate(auditRows).map((x) => (
              <p key={String(x.id)}>
                {String(x.created_at)} · {String(x.actor)} · {String(x.action)}{" "}
                · {String(x.resource)}
              </p>
            ))}
            {!auditRows.length && <p>Kayıt bulunamadı.</p>}
            {pagination(auditRows.length)}
          </section>
        )}
        {tab === "owner" &&
          rows.roles
            ?.filter((r) => !["Üye", "Kurucu"].includes(String(r.name)))
            .map((r) => (
              <div className="panel" key={String(r.name)}>
                <h3>{String(r.name)}</h3>
                {permissions.map((p) => (
                  <label key={p}>
                    <input
                      type="checkbox"
                      checked={(r.permissions as string[]).includes(p)}
                      onChange={(e) =>
                        run("permissions", {
                          id: r.name,
                          list: e.target.checked
                            ? [...(r.permissions as string[]), p]
                            : (r.permissions as string[]).filter(
                                (x) => x !== p,
                              ),
                        })
                      }
                    />
                    {p}{" "}
                  </label>
                ))}
              </div>
            ))}
        {["owner", "moderasyon", "magaza", "bildirim"].includes(tab) && (
          <section className="moe-admin-panel">
            <h3>Kullanıcılar</h3>
            <input
              placeholder="Kullanıcı adı veya rol ara"
              value={memberQuery}
              onChange={(e) => {
                setMemberQuery(e.target.value);
                setMemberPage(0);
              }}
            />
            {paginate(memberRows, memberPage).map((p) => (
              <div className="entry" key={String(p.id)}>
                <div>
                  <strong>{String(p.username)}</strong>
                  <p>
                    {String(p.role)} {p.banned ? "· Yasaklı" : "· Aktif"}
                  </p>
                </div>
                {tab === "owner" && p.role !== "Kurucu" && (
                  <>
                    <select
                      value={String(p.role)}
                      onChange={(e) =>
                        run("role", { id: p.id, role: e.target.value })
                      }
                    >
                      {rows.roles
                        ?.filter((x) => x.name !== "Kurucu")
                        .map((x) => (
                          <option key={String(x.name)}>{String(x.name)}</option>
                        ))}
                    </select>
                    <button
                      onClick={() => {
                        const badge = prompt("Rozet");
                        if (badge !== null) run("badge", { id: p.id, badge });
                      }}
                    >
                      Rozet
                    </button>
                  </>
                )}
                {tab === "moderasyon" &&
                  (s.access.includes("owner")
                    ? p.role !== "Kurucu"
                    : p.role === "Üye") && (
                    <button className="destructive"
                      onClick={() =>
                        run("ban", { id: p.id, banned: !p.banned })
                      }
                    >
                      {p.banned ? "Yasağı kaldır" : "Yasakla"}
                    </button>
                  )}
                {tab === "magaza" && (
                  <button
                    disabled={
                      !items.some((x) => x.id === id && x.kind === "magaza")
                    }
                    onClick={() => run("give", { id: p.id, item: id })}
                  >
                    Seçili ürünü hediye et
                  </button>
                )}
                {tab === "bildirim" && (
                  <button
                    onClick={() => {
                      const body = prompt("Mesaj");
                      if (body) run("alert", { id: p.id, body });
                    }}
                  >
                    Gönder
                  </button>
                )}
              </div>
            ))}
            {!memberRows.length && <p>Kullanıcı bulunamadı.</p>}
            {pagination(memberRows.length, memberPage, setMemberPage)}
          </section>
        )}
      </div>
    </div>
  );
}
