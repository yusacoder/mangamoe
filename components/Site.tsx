"use client";
import Loading from "./Loading";
import { useState, useEffect, useRef, useMemo, type ReactNode, type CSSProperties, type ComponentProps } from "react";
import NextLink from "next/link";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Search,
  Bell,
  Menu,
  X,
  UserRound,
  Shuffle,
  BookOpen,
  Library,
  ChevronRight,
  ChevronLeft,
  Plus,
  Check,
  Home,
  Compass,
  History,
  Shield,
  Star,
  Share2,
  Layers3,
  Bookmark,
  ArrowUpRight,
  Pause,
  Play,
  Newspaper,
  MessageSquarePlus,
} from "lucide-react";
import {
  type State,
  type Item,
  art,
  read,
  link,
  routes,
  split,
  fold,
  shelves,
  categories,
  sections,
} from "@/lib/model";
import { local, save, send } from "@/lib/client-data";
import { artImage, coverSizes } from "@/lib/responsive-art";
const Community = dynamic(() => import("./Community"), { loading: () => <p role="status">Yorumlar yükleniyor…</p> });
const MangaReviews = dynamic(() => import("./CommunityFeedback").then(m=>m.MangaReviews), { ssr: false, loading: () => <p role="status">Değerlendirmeler yükleniyor…</p> });
import detailStyles from "./MangaDetail.module.css";
import SiteFooter from "./SiteFooter";
import SupportLauncher from "./SupportLauncher";
import { supportEnabled } from "@/lib/support-toggle";
import SiteInformation, { informationPages } from "./SiteInformation";
import { FORMATS } from "@/lib/catalog";
import { parseHeroSlides, validHeroImage, type HeroSlide } from "@/lib/hero";
const Admin = dynamic(() => import("./Admin"), { loading: Loading });
const Account = dynamic(() => import("./Account"), { loading: Loading });
type Props = {
  initial: State;
  page: string;
  id: string;
  admin: Record<string, Record<string, unknown>[]> | null;
  children: ReactNode;
};
const nav = ["", "mangalar", "turler", "populer", "haberler"];
const mobile = [
  ["", Home, "Ana Sayfa"],
  ["mangalar", Compass, "Keşfet"],
  ["kutuphanem", Library, "Kütüphanem"],
  ["gecmis", History, "Geçmiş"],
  ["profil", UserRound, "Profilim"],
  ["yonetim", Shield, "Yönetim"],
] as const;
// Visible catalog/footer/reader links must not speculatively execute full dynamic routes.
function Link(props:ComponentProps<typeof NextLink>){
  return <NextLink {...props} prefetch={false}/>;
}
function CatalogLink({children,href,intent,...props}:ComponentProps<typeof NextLink>&{intent:boolean}){
  const router=useRouter();
  const wait=useRef<ReturnType<typeof setTimeout>|null>(null);
  const clear=()=>{if(wait.current)clearTimeout(wait.current);wait.current=null;};
  useEffect(()=>()=>{if(wait.current)clearTimeout(wait.current)},[]);
  const warm=()=>{
    if(!intent || typeof href!=="string" || !(matchMedia("(hover: hover) and (pointer:fine)").matches))return;
    if((navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection?.saveData)return;
    clear();wait.current=setTimeout(()=>void router.prefetch(href),180);
  };
  return <Link {...props} href={href} onMouseEnter={warm} onMouseLeave={clear} onClick={clear}>{children}</Link>;
}

/** Native observers prevent the browser's large lazy-loading threshold from
 * downloading an entire horizontally scrolling catalog before it is seen. */
function DeferredCover({src,priority=false,news=false}:{src:string;priority?:boolean;news?:boolean}){
  const [visible,setVisible]=useState(priority);
  const host=useRef<HTMLSpanElement>(null);
  useEffect(()=>{
    if(visible)return;
    if(!host.current||!("IntersectionObserver" in window)){setVisible(true);return;}
    const observer=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){setVisible(true);observer.disconnect()}},{rootMargin:"180px"});
    observer.observe(host.current);
    return()=>observer.disconnect();
  },[visible]);
  const props=artImage(src,"",news?"(max-width:680px) 84vw, (max-width:940px) 46vw, 30vw":coverSizes,news?640:400,news?360:600);
  return <span ref={host} className="moe-cover-loader">
    {visible&&<img {...props} alt="" loading="eager" fetchPriority={priority?"auto":"low"} decoding="async"/>}
    <noscript><img {...props} loading="lazy" alt=""/></noscript>
  </span>;
}
function ReviewsWhenVisible({book,user}:{book:string;user?:State["user"]}){
  const [ready,setReady]=useState(false);
  const host=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(ready)return;
    if(!host.current||!("IntersectionObserver" in window)){setReady(true);return;}
    const observer=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){setReady(true);observer.disconnect()}},{rootMargin:"250px"});
    observer.observe(host.current);
    return()=>observer.disconnect();
  },[ready]);
  return <div ref={host} style={{minHeight:1}}>{ready?<MangaReviews book={book} user={user}/>:null}</div>;
}

export default function Site({ initial, page, id, admin, children }: Props) {
  const params = useSearchParams();
  const requestedFormat = page === "mangalar" && FORMATS.includes(params.get("format") || "") ? params.get("format") || "" : "";
  const [s, set] = useState(initial),
    [overlay, open] = useState(""),
    [q, query] = useState(""),
    [genre, filter] = useState(""),
    [format, chooseFormat] = useState(requestedFormat),
    [demographic, chooseDemographic] = useState(""),
    [limit, more] = useState(24),
    [message, msg] = useState(""),
    [newest, sort] = useState(true),
    [volume, vol] = useState(""),
    [term, search] = useState("");
  useEffect(() => { chooseFormat(requestedFormat); more(24); }, [requestedFormat]);
  const router = useRouter(),
    cfg = s.settings,
    me = s.user;
  const books = useMemo(()=>s.items.filter(x=>x.kind==="manga"),[s.items]);
  const news = useMemo(()=>s.items.filter(x=>x.kind==="haber")
    .sort((a,b)=>Number(b.data.pin==="Evet")-Number(a.data.pin==="Evet")),[s.items]);
  const bookMap = useMemo(()=>new Map(books.map(b=>[b.id,b])),[books]);
  const chapterMap = useMemo(()=>{
    const map=new Map<string,State["chapters"]>();
    for(const c of s.chapters){const list=map.get(c.book);if(list)list.push(c);else map.set(c.book,[c]);}
    return map;
  },[s.chapters]);
  const validChapters = useMemo(()=>new Set(s.chapters.map(c=>c.id)),[s.chapters]);
  const progressMap = useMemo(()=>{
    const map=new Map<string,State["progress"][number]>();
    for(const p of s.progress)if(validChapters.has(p.chapter)&&!map.has(p.id))map.set(p.id,p);
    return map;
  },[s.progress,validChapters]);
  const item = page==="haberler" ? news.find(x=>x.id===id) : bookMap.get(id);
  const chapters = chapterMap.get(id) || [];
  const genres = useMemo(()=>[...new Set([...split(cfg.genres),...books.flatMap(i=>split(i.data.genres))])],[cfg.genres,books]);
  const history = useMemo(()=>[...new Set(s.progress.map(p=>p.id))].flatMap(i=>{const book=bookMap.get(i);return book?[book]:[]}),[s.progress,bookMap]);
  const progress = (x:Item)=>progressMap.get(x.id);
  const part = (x:Item)=>chapterMap.get(x.id)||[];
  const start = (x: Item) => {
    const c = progress(x)?.chapter || part(x)[0]?.id;
    return c ? read(x.id, c) : link(x);
  };
  const menu = split(cfg.nav).filter((k) => nav.includes(k));
  const logo = (
    <Link href="/" className="logo" aria-label="Manga Moe ana sayfa">
      <img src={art(cfg.logo || "/moe-logo.svg")} alt="MOE" />
    </Link>
  );
  const random = (
    <button
      className="random"
      onClick={() => {
        const list = books.filter((x) => x.id !== id);
        if (list.length)
          router.push(
            link(
              list[crypto.getRandomValues(new Uint32Array(1))[0] % list.length],
            ),
          );
        else msg("Başka seri bulunmuyor.");
        open("");
      }}
    >
      <Shuffle size={17} />
      Rastgele Manga
    </button>
  );
  useEffect(() => {
    if (initial.user) set(initial);
    else set({ ...initial, shelf: local("shelf", {}), progress: local("progress", []) });
  }, [initial]);
  useEffect(() => {
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") open(""); };
    const resetAccount = () => {
      // A genuine cross-tab account boundary: discard all private RSC/browser state.
      window.location.reload();
    };
    window.addEventListener("keydown", esc);
    window.addEventListener("moe:account-changed", resetAccount);
    return () => {
      window.removeEventListener("keydown", esc);
      window.removeEventListener("moe:account-changed", resetAccount);
    };
  }, []);
  useEffect(() => {
    if (!id || !initial.online || !["manga", "haberler"].includes(page)) return;
    let sent = false;
    const onVisible = () => {
      if (document.visibilityState !== "visible" || sent) return;
      sent = true;
      send("view", { id }).catch(() => {});
      document.removeEventListener("visibilitychange", onVisible);
    };
    document.addEventListener("visibilitychange", onVisible);
    onVisible();
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [id, initial.online, page]);
  const member = initial.user?.id, authUrl = initial.config?.url, authKey = initial.config?.key;
  useEffect(() => {
    if (!member || !authUrl || !authKey) return;
    let live = true;
    let unsubscribe: (()=>void)|undefined;
    import("@/lib/realtime-alerts").then(({subscribeAlerts})=>{
      if(!live)return;
      unsubscribe=subscribeAlerts({url:authUrl,key:authKey},member,alert=>{
        set(old=>{
          if(old.user?.id!==member || old.alerts.some(x=>x.id===alert.id))return old;
          return {...old,alerts:[alert,...old.alerts].slice(0,100)};
        });
      });
    }).catch(()=>{});
    return()=>{live=false;unsubscribe?.()};
  },[member,authUrl,authKey]);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => msg(""), 3200);
      return () => clearTimeout(t);
    }
  }, [message]);
  async function list(x: Item, status: string) {
    try {
      const shelf = { ...s.shelf, [x.id]: status };
      if (me) await send("shelf", { id: x.id, status });
      else save("shelf", shelf);
      set({ ...s, shelf });
      msg(
        status
          ? "Kütüphanene eklendi" + (!me ? " · Bu cihazda" : "")
          : "Listeden çıkarıldı",
      );
    } catch {
      msg("Kaydedilemedi.");
    }
  }
  const add = (x: Item) => (
    <button
      className="btn ghost"
      onClick={() => list(x, s.shelf[x.id] ? "" : "Okuyacağım")}
    >
      {s.shelf[x.id] ? <Check /> : <Plus />}
      {s.shelf[x.id] ? "Listemde" : "Listeme Ekle"}
    </button>
  );
  const share = (
    <button
      className="btn ghost"
      onClick={async () => {
        try {
          if (navigator.share) await navigator.share({ url: location.origin + location.pathname });
          else {
            await navigator.clipboard.writeText(location.origin + location.pathname);
            msg("Bağlantı kopyalandı.");
          }
        } catch {
          msg("Paylaşım iptal edildi.");
        }
      }}
    >
      <Share2 />
      Paylaş
    </button>
  );
  function cards(data: Item[], mode = "", max = limit) {
    return data.length ? (
      <div className={"grid " + mode}>
        {data.slice(0, max).map((x, i) => {
          const c = mode === "latest"
            ? [...part(x)].sort((a,b)=>(b.created_at || "").localeCompare(a.created_at || "") || b.num-a.num)[0]
            : part(x).at(-1),
            p = progress(x);
          return (
            <div className="card" key={x.id + i}>
              <CatalogLink intent={mode !== "resume" && mode !== "latest"} href={mode === "resume" ? start(x) : mode === "latest" && c ? read(x.id,c.id) : link(x)}>
                <div className="cover">
                  <DeferredCover src={art(x.data.cover)} priority={!!page && i<2} news={mode==="news"}/>
                  {mode === "latest" && c && <b>Bölüm {c.num}</b>}
                  {!page && mode !== "latest" && mode !== "news" && c && (
                    <b>Bölüm {c.num}</b>
                  )}
                  {(x.stars || x.data.score) && (
                    <small title={x.stars ? "Moe üye puanı" : "MAL puanı"}>
                      <Star size={13} />
                      {x.stars ? Number(x.stars).toFixed(1) : x.data.score}
                      {!x.stars && <em>MAL</em>}
                    </small>
                  )}
                </div>
                <h3 title={x.data.title}>{x.data.title}</h3>
                <span>
                  {mode === "resume" && p
                    ? "Sayfa " + (p.page + 1)
                    : !page && x.kind === "manga"
                      ? [x.data.format, x.data.status].filter(Boolean).join(" · ") || split(x.data.genres).slice(0,2).join(" · ")
                      : x.data.category || split(x.data.genres).slice(0, 2).join(" · ")}
                </span>
              </CatalogLink>
              {x.kind === "manga" && (
                <button
                  className={"quick " + (s.shelf[x.id] ? "saved" : "")}
                  aria-label={x.data.title + " listemi düzenle"}
                  onClick={() => list(x, s.shelf[x.id] ? "" : "Okuyacağım")}
                >
                  <Bookmark size={18} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    ) : (
      <p className="empty">Burada henüz bir içerik yok.</p>
    );
  }
  function row(title: string, x: Item[], to = "mangalar", mode = "") {
    if (!x.length) return null;
    return (
      <MangaRail key={title} title={title} to={to} count={x.length}>
        {cards(x, mode, x.length)}
      </MangaRail>
    );
  }
  // Rankings come exclusively from cached server-side engagement aggregates.
  // Only currently published catalog entries can be rendered, even when a
  // previously cached recommendation refers to an unpublished item.
  const rankedBooks = (ids: readonly string[] = []) =>
    [...new Set(ids)].flatMap(id => {const book=bookMap.get(id);return book?[book]:[]});
  const popular = rankedBooks(s.algorithm?.popular);
  const trending = rankedBooks(s.algorithm?.trend);
  const recommendations = me ? rankedBooks(s.algorithm?.recommended) : [];
  const rated = [...books].filter((x) => Number(x.stars) > 0).sort((a,b)=>Number(b.stars)-Number(a.stars));
  const recentBooks = [...books].sort((a,b)=>(b.created_at || b.publish_at || "").localeCompare(a.created_at || a.publish_at || ""));
  const featured = books
    .filter((x) => x.data.featured === "Evet")
    .sort((a, b) => Number(a.data.order || 0) - Number(b.data.order || 0));
  const configuredSlides = parseHeroSlides(cfg.heroSlides);
  const slides: PublicHeroSlide[] = configuredSlides === null
    ? (featured.length ? featured : recentBooks.slice(0, 5)).map(legacyHero)
    : configuredSlides.filter((slide) => slide.enabled)
        .flatMap((slide) => {
          const item = books.find((x) => x.id === slide.book);
          // A removed or unpublished manga must not be exposed by its old slider.
          if (slide.book && !item) return [];
          return [{ slide, item }];
        });
  const similar = (items: Item[]) => {
    const chosen=new Set(items.map(x=>x.id));
    const tags=new Set(items.flatMap(x=>split(x.data.genres)));
    return books.filter(x=>!chosen.has(x.id)&&split(x.data.genres).some(g=>tags.has(g)));
  };
  const latest = Array.from(
    new Set(
      [...s.chapters]
        .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))
        .map((c) => c.book),
    ),
  ).flatMap((i) => {const book=bookMap.get(i);return book?[book]:[]});
  const all = [
    [],
    history,
    latest,
    popular,
    trending,
    recommendations,
    recentBooks,
    books.filter((x) => x.data.status === "Devam Ediyor"),
    books.filter((x) => x.data.status === "Tamamlandı"),
    books.filter((x) => x.data.choice === "Evet"),
    news,
    rated,
    recentBooks.filter((x)=>fold(x.data.format || "") === "manhwa"),
    recentBooks.filter((x)=>fold(x.data.format || "") === "manhua"),
  ];
  const configuredOrder = cfg.sections ? split(cfg.sections).map(Number) : [0,1,2,6,3,11,7,8,5,12,13,4,9,10];
  const home = [...new Set([...configuredOrder, ...[11,12,13].filter(i=>!configuredOrder.includes(i))])]
    .filter((i) => sections[i] && !split(cfg.hidden).includes(String(i)));
  const pool =
    page === "haberler"
      ? news
      : page === "kutuphanem"
        ? books.filter((x) => s.shelf[x.id])
        : page === "gecmis"
          ? history
          : page === "populer"
            ? popular
            : books;
  const isCatalog = ["mangalar", "turler", "populer"].includes(page);
  const formats = FORMATS;
  const demographics = [...new Set(books.flatMap((x) => split(x.data.demographic)))];
  const results = pool.filter(
    (x) =>
      (!isCatalog || !format || x.data.format === format) &&
      (!isCatalog || !demographic || split(x.data.demographic).includes(demographic)) &&
      (!genre ||
        (page === "kutuphanem"
          ? s.shelf[x.id] === genre
          : page === "haberler"
            ? x.data.category === genre
            : split(x.data.genres).includes(genre))) &&
      fold(
        [
          x.data.title,
          x.data.aliases,
          x.data.en,
          x.data.writer,
          x.data.ja,
          x.data.original,
          x.data.artist,
        ].join(" "),
      ).includes(fold(term)),
  );
  const searchBox = (
    <input
      type="search"
      placeholder="İsim veya yazar ara"
      value={term}
      onChange={(e) => search(e.target.value)}
    />
  );
  const options =
    page === "haberler"
      ? [...categories, ...split(cfg.categories)]
      : page === "kutuphanem"
        ? shelves
        : genres;
  const community = <Community s={s} subject={id || page} notify={msg} />;
  return (
    <>
      <header className={page ? "moe-site-header" : "moe-site-header moe-home-header"}>
        <div className="bar">
          {logo}
          <nav>
            {(menu.length ? ["", ...menu.filter(Boolean)] : nav).map((k) => (
              <Link
                key={k}
                className={k === page ? "active" : ""}
                href={"/" + k}
              >
                {routes[k]}
              </Link>
            ))}
            {random}
          </nav>
          <div className="tools">
            <button aria-label="Ara" onClick={() => open("search")}>
              <Search />
            </button>
            <Link aria-label="Bildirimler" href="/bildirimler">
              <Bell />
              {s.alerts.some((a) => !a.seen) && <i />}
            </Link>
            <Link className="avatar" aria-label="Profilim" href="/profil">
              {me?.profile.avatar ? (
                <img alt="" src={art(me.profile.avatar)} />
              ) : (
                <UserRound size={20} />
              )}
            </Link>
            <button
              className="hamb"
              aria-label="Menü"
              onClick={() => open("menu")}
            >
              <Menu />
            </button>
          </div>
        </div>
      </header>
      {overlay && (
        <div className="veil" onClick={() => open("")}>
          <div
            role="dialog"
            aria-modal="true"
            className={overlay === "menu" ? "drawer" : "finder"}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="head">
              {overlay === "menu" ? logo : <h2>Ara</h2>}
              <button aria-label="Kapat" onClick={() => open("")}>
                <X />
              </button>
            </div>
            {overlay === "menu" ? (
              <>
                {[
                  ...nav,
                  "talepler",
                  "magaza",
                  "liderler",
                  "ekip",
                  "basvuru",
                  ...(s.access.length ? ["yonetim"] : []),
                ].map((k) => (
                  <Link key={k} onClick={() => open("")} href={"/" + k}>
                    {routes[k]}
                  </Link>
                ))}
                {random}
              </>
            ) : (
              <>
                <input
                  autoFocus
                  value={q}
                  onChange={(e) => query(e.target.value)}
                  placeholder="Manga veya haber ara…"
                />
                {[...books, ...news]
                  .filter((x) =>
                    fold(
                      [
                        x.data.title,
                        x.data.aliases,
                        x.data.genres,
                        x.data.ja,
                      ].join(" "),
                    ).includes(fold(q)),
                  )
                  .slice(0, 12)
                  .map((x) => (
                    <Link
                      className="entry"
                      key={x.id}
                      onClick={() => open("")}
                      href={link(x)}
                    >
                      <img {...artImage(art(x.data.cover),"","80px",80,120)} alt="" loading="lazy" decoding="async"/>
                      {x.data.title}
                    </Link>
                  ))}
                {q &&
                  !s.items.some((x) =>
                    fold(Object.values(x.data).join(" ")).includes(fold(q)),
                  ) && <p>Sonuç bulunamadı.</p>}
              </>
            )}
          </div>
        </div>
      )}
      <main className={page ? "wrap" : "home"}>
        {!page &&
          home.map((i) =>
            i === 0 ? (
              slides.length ? (
                <Hero
                  key={0}
                  slides={slides}
                  add={add}
                  start={start}
                  part={part}
                  resume={(x) => !!progress(x)}
                />
              ) : configuredSlides === null || !books.length ? (
                <EmptyHero key={0} logoUrl={art(cfg.logo || "/moe-logo.svg")} />
              ) : null
            ) : !s.online && [6, 8].includes(i) && home.includes(2) ? null : (
              row(
                sections[i],
                all[i],
                i === 10
                  ? "haberler"
                  : i === 1
                    ? "gecmis"
                    : i === 3 || i === 4
                      ? "populer"
                      : "mangalar",
                i === 1
                  ? "resume"
                  : i === 2
                    ? "latest"
                    : i === 10
                      ? "news"
                      : "",
              )
            ),
          )}
        {!page && <HomeDiscover empty={!books.length} online={s.online} />}
        {page && page !== "manga" && page !== "oku" && !id && (
          <h1>{routes[page]}</h1>
        )}
        {[
          "mangalar",
          "turler",
          "populer",
          "kutuphanem",
          "gecmis",
          "haberler",
        ].includes(page) &&
          !id && (
            <>
              {!me && ["kutuphanem", "gecmis"].includes(page) && (
                <p>Bu tarayıcıda saklanan kayıtlar.</p>
              )}
              {page === "populer" && !pool.length ? (
                <p>
                  Henüz sıralama için yeterli okuma verisi yok.{" "}
                  <Link href="/mangalar">Tüm mangaları keşfet →</Link>
                </p>
              ) : (
                <>
                  <div className={"filters " + detailStyles.filters}>
                    {searchBox}
                    {isCatalog && (<>
                      <select aria-label="İçerik formatı" value={format} onChange={(e) => { chooseFormat(e.target.value); more(24); }}>
                        <option value="">Tüm formatlar</option>
                        {formats.map((f) => <option key={f}>{f}</option>)}
                      </select>
                      <select aria-label="Hedef kitle" value={demographic} onChange={(e) => { chooseDemographic(e.target.value); more(24); }}>
                        <option value="">Tüm hedef kitleler</option>
                        {demographics.map((d) => <option key={d}>{d}</option>)}
                      </select>
                    </>)}
                    {page !== "gecmis" && (
                      <select
                        aria-label={isCatalog ? "Tür" : "Filtre"}
                        value={genre}
                        onChange={(e) => { filter(e.target.value); more(24); }}
                      >
                        <option value="">{isCatalog ? "Tüm türler" : "Tümü"}</option>
                        {options.map((g) => (
                          <option key={g}>{g}</option>
                        ))}
                      </select>
                    )}
                  </div>
                  {page === "turler" && (
                    <div className="row">
                      {genres.map((g) => (
                        <button
                          className={"chip " + (genre === g ? "selected" : "")}
                          key={g}
                          onClick={() => { filter(genre === g ? "" : g); more(24); }}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  )}
                  {isCatalog && <div className={detailStyles.resultTools}><span>{results.length} seri</span>{(genre || format || demographic || term) && <button onClick={() => { filter(""); chooseFormat(""); chooseDemographic(""); search(""); more(24); }}>Filtreleri temizle</button>}</div>}
                  {cards(
                    results,
                    page === "gecmis"
                      ? "resume"
                      : page === "haberler"
                        ? "news"
                        : "",
                  )}
                  {results.length > limit && (
                    <button className="btn" onClick={() => more(limit + 24)}>
                      Daha fazla
                    </button>
                  )}
                </>
              )}
            </>
          )}
        {page === "manga" && item && (
          <div className={detailStyles.page}>
            <div className={"detail " + detailStyles.hero}>
              <div className={detailStyles.backdrop} aria-hidden="true"><img {...artImage(art(item.data.banner || item.data.cover),"","100vw",1280,720)} alt="" decoding="async"/></div>
              <img {...artImage(art(item.data.cover),item.data.title+" kapağı","(max-width:680px) 42vw, 260px",400,600)} alt={item.data.title+" kapağı"} className={"poster " + detailStyles.poster} fetchPriority="high" decoding="async"/>
              <div className={detailStyles.info}>
                <div className={detailStyles.status}><span>{item.data.format || "Seri"}</span>{item.data.status && <span>{item.data.status}</span>}{item.data.demographic && <span>{item.data.demographic}</span>}</div>
                <h1>{item.data.title}</h1>
                <p className={detailStyles.aliases}>{[...new Set([item.data.original,item.data.en,item.data.ja,...split(item.data.aliases)])].filter((x) => x && x !== item.data.title).join(" · ")}</p>
                <div className={detailStyles.ratings}>
                  {item.data.score && <span><Star size={17}/> <b>{item.data.score}/10</b> <small>MAL</small></span>}
                  <span><Star size={17}/> <b>{item.stars || "—"}{item.stars ? "/5" : ""}</b> <small>MOE kullanıcı puanı</small></span>
                  {item.views != null && <span>{item.views} okuma</span>}
                </div>
                <div className={detailStyles.genres}>{split(item.data.genres).map(g => <span className="chip" key={g}>{g}</span>)}</div>
                <dl className={detailStyles.facts}>
                  {[[ "Yazar",item.data.writer],["Çizer",item.data.artist],["Yayın yılı",item.data.year || item.data.start],["Çeviri",item.data.translation],["Ekip",item.data.team],["Bölüm",String(chapters.length)]].filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
                </dl>
                <div className={detailStyles.actions}>
                  {!!chapters.length && <Link className="btn" href={start(item)}><BookOpen /> {progress(item) ? "Kaldığın yerden devam et" : "İlk bölümü oku"}</Link>}
                  {!!chapters.length && progress(item) && <Link className="btn ghost" href={read(id,[...chapters].sort((a,b)=>a.num-b.num)[0].id)}>İlk bölüm</Link>}
                  {chapters.length > 1 && <Link className="btn ghost" href={read(id,[...chapters].sort((a,b)=>b.num-a.num)[0].id)}>Son bölüm</Link>}
                  <button className="btn ghost" aria-pressed={s.shelf[id] === "Favorilerim"} onClick={()=>list(item,s.shelf[id] === "Favorilerim" ? "" : "Favorilerim")}><Bookmark /> {s.shelf[id] === "Favorilerim" ? "Favorilerimde" : "Favorilere ekle"}</button>
                  <select aria-label="Okuma listesi" value={s.shelf[id] || ""} onChange={(e)=>list(item,e.target.value)}><option value="">{s.shelf[id] ? "Listeden çıkar" : "Okuma listesine ekle"}</option>{shelves.map(x=><option key={x}>{x}</option>)}</select>
                  {share}
                </div>
              </div>
            </div>
            {(item.data.description || item.data.synopsis) && <section className={detailStyles.about}><h2>Seri hakkında</h2><p>{item.data.description || item.data.synopsis}</p></section>}
            <section className={detailStyles.chapters}>
              <div className="head"><h2>Bölümler ({chapters.length})</h2><button onClick={()=>sort(!newest)} aria-label="Bölüm sırasını değiştir">{newest ? "Yeniden eskiye ↓" : "Eskiden yeniye ↑"}</button></div>
              <div className={"filters " + detailStyles.filters}>
                <input type="search" aria-label="Bölüm ara" placeholder="Bölüm ara" value={term} onChange={(e)=>search(e.target.value)}/>
                <select aria-label="Cilt" value={volume} onChange={(e)=>vol(e.target.value)}><option value="">Tüm ciltler</option>{[...new Set(chapters.map(c=>c.volume))].filter(Boolean).map(x=><option key={x} value={x}>Cilt {x}</option>)}</select>
              </div>
              {chapters.filter(c=>(!volume || c.volume === volume) && fold(c.num+" "+c.title).includes(fold(term))).sort((a,b)=>newest?b.num-a.num:a.num-b.num).map(c=><Link className={"entry "+detailStyles.chapter} key={c.id} href={read(id,c.id)}><BookOpen size={19}/><span><strong>Bölüm {c.num}</strong>{c.title && <small>{c.title}</small>}</span>{s.progress.some(p=>p.chapter===c.id) && <Check aria-label="Okuma kaydı"/>}<ChevronRight /></Link>)}
              {!chapters.filter(c=>(!volume || c.volume === volume) && fold(c.num+" "+c.title).includes(fold(term))).length && <p className="empty">{chapters.length ? "Aramana uygun bölüm bulunamadı." : "Henüz yayımlanmış bölüm yok."}</p>}
            </section>
            <ReviewsWhenVisible book={item.id} user={me}/>
            {row("Benzer Mangalar",similar([item]))}
          </div>
        )}
        {page === "oku" && (
          <Link href="/profil" className="btn">
            Okumak için oturum aç
          </Link>
        )}
        {page === "haberler" && item && (
          <>
            {children}
            {share}
            {row(
              "İlgili Manga",
              books.filter((x) => x.id === item.data.related),
            )}
            {row(
              "Benzer Haberler",
              news.filter(
                (x) => x.id !== id && x.data.category === item.data.category,
              ),
              "haberler",
              "news",
            )}
            {community}
          </>
        )}
        {page === "yonetim" &&
          (admin ? (
            <Admin s={s} rows={admin} />
          ) : (
            <p>
              {s.access.length
                ? "Profilinden iki aşamalı doğrulamayı tamamla."
                : "Bu sayfa yetkili ekip üyelerine açık."}{" "}
              <Link href="/profil">Profile git</Link>
            </p>
          ))}
        {["profil", "ekip", "magaza", "liderler", "bildirimler"].includes(
          page,
        ) && <Account s={s} page={page} id={id} notify={msg} />}
        {["talepler", "basvuru"].includes(page) && community}
        {informationPages.includes(page) && <SiteInformation page={page} settings={cfg}/>}
        {page === "yeni-bolumler" && (
          <section className="moe-latest-chapters" aria-label="Son yayımlanan bölümler">
            <p>Son yayımlanan bölümleri keşfet ve okumaya başla.</p>
            {[...s.chapters].sort((a,b)=>(b.created_at || "").localeCompare(a.created_at || "")).slice(0,limit).map(chapter => {
              const book = bookMap.get(chapter.book);
              return book ? <Link className="entry moe-chapter-link" key={chapter.book+chapter.id} href={read(chapter.book,chapter.id)}>
                <BookOpen aria-hidden="true" size={22}/><span><strong>{book.data.title}</strong><small>Bölüm {chapter.num}{chapter.title?" · "+chapter.title:""}</small></span><ChevronRight size={18}/>
              </Link> : null;
            })}
            {!s.chapters.length && <p className="empty">Henüz yayımlanmış bölüm yok. <Link href="/mangalar">Kataloğu keşfet.</Link></p>}
            {s.chapters.length > limit && <button className="btn" onClick={()=>more(limit+24)}>Daha fazla</button>}
          </section>
        )}
      </main>
      <SiteFooter logo={logo} signedIn={!!me} admin={!!s.access.length}/>
      <div className="dock">
        {mobile.slice(0, s.access.length ? 6 : 5).map(([k, Icon, label]) => (
          <Link className={k === page ? "active" : ""} key={k} href={"/" + k}>
            <Icon />
            {label}
          </Link>
        ))}
      </div>
      {!["oku","yonetim"].includes(page) && <SupportLauncher enabled={supportEnabled(cfg.supportConfig)} />}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </>
  );
}
function EmptyHero({ logoUrl }: { logoUrl: string }) {
  return (
    <section className="hero moe-empty-hero" aria-label="Manga Moe">
      <div className="moe-empty-copy">
        <div className="eyebrow"><i /> MANGA · MANHWA · MANHUA</div>
        <h1>Bir hikâyenin başlangıcı.</h1>
        <p>Henüz yayımlanmış seri yok. Yeni manga ve bölümler yayınlandıkça burada yer alacak.</p>
        <div className="row">
          <Link className="btn" href="/mangalar">Mangaları keşfet <ArrowUpRight size={18} /></Link>
          <Link className="btn ghost" href="/talepler">Çeviri talepleri</Link>
        </div>
      </div>
      <img className="moe-empty-brand" src={logoUrl} alt="Manga Moe" />
    </section>
  );
}

function HomeDiscover({ empty, online }: { empty: boolean; online: boolean }) {
  const links = [
    [BookOpen, "Kütüphanem", "Okuma listeni bir arada tut.", "/kutuphanem"],
    [MessageSquarePlus, "Çeviri talepleri", online ? "Okumak istediğin seriler için öneride bulun." : "Mevcut talepleri keşfet.", "/talepler"],
    [Newspaper, "Haberler", "Manga dünyasındaki gelişmeleri takip et.", "/haberler"],
  ] as const;
  return (
    <section className="moe-home-discover" aria-label="Manga Moe'yu keşfet">
      <div className="moe-discover-heading">
        <h2>{empty ? "Manga Moe'yu keşfet" : "Okuma araçları"}</h2>
      </div>
      <div className="moe-discover-links">
        {links.map(([Icon, title, text, href]) => (
          <Link className="moe-discover-link" key={href} href={href}>
            <span className="moe-discover-icon"><Icon size={22} /></span>
            <div><h3>{title}</h3><p>{text}</p></div>
            <ChevronRight size={18} className="moe-discover-arrow" />
          </Link>
        ))}
      </div>
    </section>
  );
}

function MangaRail({
  title,
  to,
  children,
  count,
}: {
  title: string;
  to: string;
  children: ReactNode;
  count:number;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const box = viewport.current;
    if (!box) return;
    const measure = () => {
      const left = box.scrollLeft > 2;
      const right = box.scrollLeft + box.clientWidth < box.scrollWidth - 2;
      setEdges((old) => old.left === left && old.right === right ? old : { left, right });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    if (box.firstElementChild) observer.observe(box.firstElementChild);
    box.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      box.removeEventListener("scroll", measure);
    };
  }, [count]);
  function shift(direction: number) {
    const box = viewport.current;
    const card = box?.querySelector<HTMLElement>(".card");
    if (!box || !card) return;
    const gap = Number.parseFloat(getComputedStyle(card.parentElement!).columnGap) || 0;
    const step = card.offsetWidth + gap;
    const count = Math.max(1, Math.floor((box.clientWidth + gap) / step));
    box.scrollBy({
      left: direction * count * step,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  return (
    <section className="manga-rail" aria-label={title}>
      <div className="head">
        <h2>{title}</h2>
        <div className="rail-actions">
          <div className="rail-arrows">
            <button disabled={!edges.left} aria-label={title + " önceki kartlar"} onClick={() => shift(-1)}>
              <ChevronLeft size={20} />
            </button>
            <button disabled={!edges.right} aria-label={title + " sonraki kartlar"} onClick={() => shift(1)}>
              <ChevronRight size={20} />
            </button>
          </div>
          <Link href={"/" + to}>
            Tümünü Gör <ChevronRight size={17} />
          </Link>
        </div>
      </div>
      <div className="rail-viewport" ref={viewport} tabIndex={0} aria-label={title + " kaydırılabilir liste"}>
        {children}
      </div>
    </section>
  );
}

type PublicHeroSlide = { slide: HeroSlide; item?: Item; desktopZoom?: number; mobileZoom?: number };
const focal = (value: string | undefined, fallback = 50) => {
  const n = value === undefined || value === "" ? fallback : Number(value);
  return Number.isFinite(n) ? Math.max(0,Math.min(100,n)) : fallback;
};
const zoom = (value?: string) => Math.min(3, Math.max(1, Number(value || 1) || 1));
function legacyHero(item: Item): PublicHeroSlide {
  const d = item.data;
  return {
    item,
    slide: {
      id:item.id, book:item.id, title:d.title, description:d.description || d.synopsis || "",
      desktop: validHeroImage(d.banner || d.cover || "") ? d.banner || d.cover || "" : "",
      mobile: validHeroImage(d.cover || "") ? d.cover || "" : "",
      desktopX:focal(d.desktopX),desktopY:focal(d.desktopY),
      mobileX:focal(d.mobileX),mobileY:focal(d.mobileY),
      duration: 9.5, enabled:true, order:0,
    },
    desktopZoom:zoom(d.desktopZoom), mobileZoom:zoom(d.mobileZoom),
  };
}

function Hero({
  slides,
  part,
  start,
  add,
  resume,
}: {
  slides: PublicHeroSlide[];
  part: (x: Item) => State["chapters"];
  start: (x: Item) => string;
  add: (x: Item) => ReactNode;
  resume: (x: Item) => boolean;
}) {
  const [index, go] = useState(0),
    [hover, setHover] = useState(false),
    [focused, setFocused] = useState(false),
    [manualPause, setManualPause] = useState(false),
    touch = useRef({ x: 0, y: 0 });
  const i = index % slides.length,
    {slide,item:x,desktopZoom=1,mobileZoom=1} = slides[i],
    d = x?.data || {},
    title = slide.title || d.title || "Manga Moe",
    description = slide.description || d.description || d.synopsis || "",
    n = x ? part(x).length : 0,
    desktop = art(slide.desktop || d.banner || d.cover || slide.mobile),
    mobile = art(slide.mobile || d.cover || slide.desktop || d.banner);
  const imageStyle = {
    "--hero-desktop-focus": slide.desktopX + "% " + slide.desktopY + "%",
    "--hero-mobile-focus": slide.mobileX + "% " + slide.mobileY + "%",
    "--hero-desktop-zoom": desktopZoom,
    "--hero-mobile-zoom": mobileZoom,
  } as CSSProperties;
  useEffect(() => {
    if (hover || focused || manualPause || slides.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => go((i + 1) % slides.length), slide.duration * 1000);
    return () => clearTimeout(timer);
  }, [i,hover,focused,manualPause,slides.length,slide.duration]);
  const step = (by: number) => go((i + slides.length + by) % slides.length);
  return (
    <section
      className="hero moe-featured-hero"
      aria-label="Öne çıkan mangalar"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(true); }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false); }}
      onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - touch.current.x;
        const dy = e.changedTouches[0].clientY - touch.current.y;
        if (slides.length > 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) step(dx > 0 ? -1 : 1);
      }}
    >
      <picture className="moe-hero-picture" key={slide.id} style={imageStyle}>
        <source media="(max-width: 680px)" srcSet={artImage(mobile,"","100vw",680,850).srcSet || mobile} sizes="100vw" />
        <img {...artImage(desktop,"","100vw",1920,1080)} alt="" loading="eager" fetchPriority="high" decoding="async" />
      </picture>
      <div className="copy" key={"t" + slide.id}>
        <div className="eyebrow"><i /> ÖNE ÇIKANLAR</div>
        <h1>{x ? <Link href={link(x)}>{title}</Link> : title}</h1>
        {x && (
          <div className="facts">
            {(x.stars || d.score) && <b title={x.stars ? "Moe üye puanı" : "MAL puanı"}><Star size={16} />{x.stars || d.score}{!x.stars && " MAL"}</b>}
            {d.format && <span>{d.format}</span>}
            <span><Layers3 size={16} />{n} Bölüm</span>
            {split(d.genres).slice(0,3).map((g)=><span key={g}>{g}</span>)}
          </div>
        )}
        {description && <p>{description}</p>}
        <div className="row">
          <Link href={x ? start(x) : "/mangalar"} className="btn">
            <BookOpen />
            {x ? resume(x) ? "Devam Et" : n ? "Okumaya Başla" : "Seriye Git" : "Mangaları keşfet"}
          </Link>
          {x ? add(x) : <Link href="/talepler" className="btn ghost">Çeviri talepleri</Link>}
        </div>
      </div>
      {slides.length > 1 && (
        <div className="slider">
          <button aria-label="Önceki manga" onClick={() => step(-1)}><ChevronLeft /></button>
          <div aria-label="Slayt seçimi">
            {slides.map(({slide:v,item},j)=>(
              <button key={v.id} aria-label={v.title || item?.data.title || "Slayt "+(j+1)}
                className={i===j?"now":""} aria-current={i===j?"true":undefined} onClick={()=>go(j)} />
            ))}
          </div>
          <button className="moe-slider-pause" aria-label={manualPause ? "Otomatik geçişi başlat" : "Otomatik geçişi duraklat"} onClick={()=>setManualPause(old=>!old)}>
            {manualPause?<Play size={17}/>:<Pause size={17}/>}
          </button>
          <button aria-label="Sonraki manga" onClick={()=>step(1)}><ChevronRight/></button>
        </div>
      )}
    </section>
  );
}
