"use client";
import {chapterOrder} from "@/lib/model";
import Journal, {NewsCard} from "./Journal"
import Loading from "./Loading";
import { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo, type ReactNode, type CSSProperties, type ComponentProps } from "react";
import NextLink from "next/link";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BookOpen,
  ChevronRight,
  ChevronLeft,
  Plus,
  Check,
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
const ProjectReaders=dynamic(()=>import("./ReaderSocial").then(m=>m.ProjectReaders),{ssr:false});
const Community = dynamic(() => import("./Community"), { loading: () => <p role="status">Yorumlar yükleniyor…</p> });
const MangaReviews = dynamic(() => import("./CommunityFeedback").then(m=>m.MangaReviews), { ssr: false, loading: () => <p role="status">Değerlendirmeler yükleniyor…</p> });
import detailStyles from "./MangaDetail.module.css";
import { useGlobalActions, useGlobalInbox } from "./GlobalProviders";
import { makeShellSnapshot, searchDescription } from "@/lib/shell-state";
import SiteInformation, { informationPages } from "./SiteInformation";
import { FORMATS } from "@/lib/catalog";
import { heroAsset } from "@/lib/hero-assets";
import { parseHeroSlides, validHeroImage, type HeroSlide } from "@/lib/hero";
const Desk = dynamic(()=>import("./Desk"),{loading:Loading});
const Admin = dynamic(() => import("./Admin"), { loading: Loading });
const Account = dynamic(() => import("./Account"), { loading: Loading });
type Props = {
  initial: State;
  page: string;
  id: string;
  admin: Record<string, Record<string, unknown>[]> | null;
  children: ReactNode;
};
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
function DeferredCover({src,priority=false}:{src:string;priority?:boolean}){
  const [visible,setVisible]=useState(priority);
  const host=useRef<HTMLSpanElement>(null);
  useEffect(()=>{
    if(visible)return;
    if(!host.current||!("IntersectionObserver" in window)){setVisible(true);return;}
    const observer=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){setVisible(true);observer.disconnect()}},{rootMargin:"180px"});
    observer.observe(host.current);
    return()=>observer.disconnect();
  },[visible]);
  const props=artImage(src,"",coverSizes,400,600);
  return <span ref={host} className="moe-cover-loader">
    {visible&&<img {...props} alt="" loading="eager" fetchPriority={priority?"auto":"low"} decoding="async"/>}
    <noscript><img {...props} loading="lazy" alt=""/></noscript>
  </span>;
}
function readingAgo(time:number){
  const minutes=Math.max(0,Math.floor((Date.now()-time)/60000));
  if(minutes<1)return "Az önce";
  if(minutes<60)return minutes+" dk önce";
  const hours=Math.floor(minutes/60);
  return hours<24?hours+" saat önce":Math.floor(hours/24)+" gün önce";
}
function ReviewsWhenVisible({book,user,canModerate}:{book:string;user?:State["user"];canModerate?:boolean}){
  const [ready,setReady]=useState(false);
  const host=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(ready)return;
    if(location.hash.startsWith("#yorum-")){setReady(true);return;}
    if(!host.current||!("IntersectionObserver" in window)){setReady(true);return;}
    const observer=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){setReady(true);observer.disconnect()}},{rootMargin:"250px"});
    observer.observe(host.current);
    return()=>observer.disconnect();
  },[ready]);
  useEffect(()=>{const reveal=()=>{if(location.hash.startsWith("#yorum-"))setReady(true)};window.addEventListener("hashchange",reveal);return()=>window.removeEventListener("hashchange",reveal)},[]);
  return <div ref={host} style={{minHeight:1}}>{ready?<MangaReviews book={book} user={user} canModerate={canModerate}/>:null}</div>;
}

export default function Site({ initial, page, id, admin, children }: Props) {
  const params = useSearchParams();
  const trendPage = page==="populer"&&params.get("trend")==="1";
  const { publish, notify:msg }=useGlobalActions();
  const inbox=useGlobalInbox();
  const requestedFormat = page === "mangalar" && FORMATS.includes(params.get("format") || "") ? params.get("format") || "" : "";
  const [s, set] = useState(initial),
    [genre, filter] = useState(""),
    [format, chooseFormat] = useState(requestedFormat),
    [demographic, chooseDemographic] = useState(""),
    [limit, more] = useState(24),
    [newest, sort] = useState(true),
    [volume, vol] = useState(""),
    [term, search] = useState("");
  useEffect(() => { chooseFormat(requestedFormat); more(24); }, [requestedFormat]);
  const cfg = s.settings,
    me = s.user?.id===initial.user?.id ? s.user : undefined;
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
    if(s.user?.id===initial.user?.id)for(const p of s.progress)if((validChapters.has(p.chapter)||(!!s.user?.id&&p.readerType==="panel"&&p.label))&&!map.has(p.id))map.set(p.id,p);
    return map;
  },[s.progress,validChapters,s.user?.id,initial.user?.id]);
  const item = page==="haberler" ? news.find(x=>x.id===id) : bookMap.get(id);
  const chapters = chapterMap.get(id) || [];
  const panels=s.externalReaders?.find(r=>r.name==="Toontaku")?.links;
  const genres = useMemo(()=>[...new Set([...split(cfg.genres),...books.flatMap(i=>split(i.data.genres))])],[cfg.genres,books]);
  const history = useMemo(()=>[...progressMap.keys()].flatMap(i=>{const book=bookMap.get(i);return book?[book]:[]}),[progressMap,bookMap]);
  const continueBooks=me?history.filter(x=>!progressMap.get(x.id)?.hidden).slice(0,15):[];
  const progress = (x:Item)=>progressMap.get(x.id);
  const part = (x:Item)=>chapterMap.get(x.id)||[];
  const nextChapter=(x:Item)=>{
    const p=(me||page==="gecmis")?progress(x):undefined,cs=[...part(x)].sort((a,b)=>chapterOrder(a)-chapterOrder(b));
    if(p?.readerType==="panel")return p.completed&&p.nextLabel?{id:"panel:"+p.nextLabel,variant:p.nextLabel,num:p.nextLabel}:undefined;
    const idx=cs.findIndex(c=>c.id===p?.chapter);
    return p?.completed&&idx>=0?cs[idx+1]:undefined;
  };
  const progressLabel=(x:Item,p:State["progress"][number])=>p.readerType==="panel"?p.label:(part(x).find(c=>c.id===p.chapter)?.variant||part(x).find(c=>c.id===p.chapter)?.num);
  const progressHref=(x:Item,p:State["progress"][number],restart=false)=>(p.readerType==="panel"?"/paneller/"+x.id+"/"+encodeURIComponent(p.label||""):read(x.id,p.chapter))+(restart?"?restart=1":"");
  const start = (x: Item) => {
    const p=me||page==="gecmis"?progress(x):undefined;
    if(p?.readerType==="panel"){
      if(p.completed&&p.nextLabel)return "/paneller/"+x.id+"/"+encodeURIComponent(p.nextLabel)+"?restart=1";
      return progressHref(x,p,!!p.completed);
    }
    const c = nextChapter(x)?.id || p?.chapter || [...part(x)].sort((a,b)=>chapterOrder(a)-chapterOrder(b))[0]?.id;
    return c ? read(x.id, c)+(p?.completed?"?restart=1":"") : x.id===id&&panels?.length ? "/paneller/"+x.id+"/"+encodeURIComponent(panels[0].label):link(x);
  };
  async function manageProgress(x:Item,remove:boolean){
    if(remove&&!window.confirm("Bu manganın okuma geçmişi silinsin mi?"))return;
    try{
      if(me)await send(remove?"deleteProgress":"hideProgress",{id:x.id,expectedMember:me.id});
      else if(remove)save("progress",local<State["progress"]>("progress",[]).filter(p=>p.id!==x.id));
      if(me&&remove){
        for(const c of part(x))localStorage.removeItem("moe:recent:"+me.id+c.id);
        const prefix="moe:recent:panel:"+me.id+":"+x.id+":";
        for(let i=localStorage.length-1;i>=0;i--){const key=localStorage.key(i);if(key?.startsWith(prefix))localStorage.removeItem(key);}
      }
      set(old=>old.user?.id!==me?.id?old:{...old,progress:remove?old.progress.filter(p=>p.id!==x.id):old.progress.map(p=>p.id===x.id?{...p,hidden:true}:p)});
      msg(remove?"Okuma geçmişi silindi.":"Devam listesinden kaldırıldı.");
    }catch{msg("İşlem tamamlanamadı.");}
  }
  useEffect(() => {
    if (initial.user) set(initial);
    else set({ ...initial, shelf: local("shelf", {}), progress: local("progress", []) });
  }, [initial]);
  useLayoutEffect(()=>{
    publish(makeShellSnapshot(initial),initial.items.filter(x=>x.kind==="manga"||x.kind==="haber").map(x=>({
      id:x.id,kind:x.kind,title:x.data.title||"",cover:x.data.cover||"",description:searchDescription(x.data),
      search:fold([x.data.title,x.data.aliases,x.data.genres,x.data.ja,x.data.en,x.data.original,x.data.writer,x.data.artist].join(" ")),href:link(x),
    })));
  },[initial,publish]);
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
  const shelfPending = useRef(new Set<string>());
  async function list(x: Item, status: string) {
    if(shelfPending.current.has(x.id))return;
    shelfPending.current.add(x.id);
    try {
      if (me) await send("shelf", { id: x.id, status, expectedMember: me.id });
      else {
        // Guest lists are local; merge with the latest stored list to avoid
        // losing a second quick change on a different manga.
        save("shelf", {...local<State["shelf"]>("shelf",{}),[x.id]:status});
      }
      set(old => old.user?.id !== me?.id ? old : {...old,shelf:{...old.shelf,[x.id]:status}});
      msg(status ? "Kütüphanene eklendi" + (!me ? " · Bu cihazda" : "") : "Listeden çıkarıldı");
    } catch {
      msg("Kaydedilemedi.");
    } finally {
      shelfPending.current.delete(x.id);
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
      <div className={mode==="news"?"newsGrid":"grid " + mode}>
        {data.slice(0, max).map((x, i) => {
          if(mode==="news") return <NewsCard key={x.id} item={x}/>;
          const c = mode === "latest"
            ? [...part(x)].sort((a,b)=>(b.created_at || "").localeCompare(a.created_at || "") || chapterOrder(b)-chapterOrder(a))[0]
            : part(x).at(-1),
            p = progress(x);
          return (
            <div className="card" key={x.id + i}>
              <CatalogLink intent={mode !== "resume" && mode !== "latest"} href={mode === "resume" ? start(x) : mode === "latest" && c ? read(x.id,c.id) : link(x)}>
                <div className="cover">
                  <DeferredCover src={art(x.data.cover)} priority={!!page && i<2}/>
                  {mode === "latest" && c && <b>Bölüm {c.variant||c.num}</b>}
                  {!page && mode !== "latest" && c && (
                    <b>Bölüm {c.variant||c.num}</b>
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
                  {mode === "resume" && p && <BookOpen size={12} aria-hidden="true" />}
                  {mode === "resume" && p
                    ? nextChapter(x) ? "Bölüm "+(nextChapter(x)?.variant||nextChapter(x)?.num)+" · Sıradaki bölüm" : "Bölüm "+(progressLabel(x,p)||"")+" · Sayfa " + (p.page + 1)+(p.totalPages?"/"+p.totalPages:"")
                    : !page && x.kind === "manga"
                      ? [x.data.format, x.data.status].filter(Boolean).join(" · ") || split(x.data.genres).slice(0,2).join(" · ")
                      : x.data.category || split(x.data.genres).slice(0, 2).join(" · ")}
                </span>
                  {mode==="resume" && p && <div className="resume-meta"><small suppressHydrationWarning>{p.completed&&!nextChapter(x)?"Güncelsin":readingAgo(p.time)}{p.totalPages&&!nextChapter(x)?" · %"+Math.min(100,Math.round((p.page+1)*100/p.totalPages)):""}</small>{p.totalPages&&<progress aria-label="Okuma ilerlemesi" value={nextChapter(x)?0:(p.completed?p.totalPages:p.page+1)} max={p.totalPages}/>}</div>}
              </CatalogLink>
              {mode==="resume"&&p&&<details className="resume-menu"><summary aria-label="Okuma işlemleri">⋯</summary><div><Link href={link(x)}>Manga detayına git</Link><Link href={progressHref(x,p,true)}>Bölümü baştan oku</Link>{!page&&me&&<button onClick={()=>manageProgress(x,false)}>Devam listesinden kaldır</button>}<button onClick={()=>manageProgress(x,true)}>Okuma geçmişini sil</button></div></details>}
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
    continueBooks,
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
  const configuredHome = [...new Set([...configuredOrder, ...[11,12,13].filter(i=>!configuredOrder.includes(i))])]
    .filter((i) => i!==1 && sections[i] && !split(cfg.hidden).includes(String(i)));
  const home=continueBooks.length?[...configuredHome.slice(0,configuredHome.includes(0)?configuredHome.indexOf(0)+1:0),1,...configuredHome.slice(configuredHome.includes(0)?configuredHome.indexOf(0)+1:0)]:configuredHome;
  const pool =
    page === "haberler"
      ? news
      : page === "kutuphanem"
        ? books.filter((x) => s.shelf[x.id])
        : page === "gecmis"
          ? history
          : page === "populer"
            ? (trendPage?trending:popular)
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
                  resume={(x) => !!me && !!progress(x)}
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
                      ? (i===4?"populer?trend=1":"populer")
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
          <h1>{trendPage?"Trend Mangalar":routes[page]}</h1>
        )}
        {page==="haberler"&&!id&&<Journal news={news}/>}
        {page!=="haberler"&&[
          "mangalar",
          "turler",
          "populer",
          "kutuphanem",
          "gecmis",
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
                  {[[ "Yazar",item.data.writer],["Çizer",item.data.artist],["Yayın yılı",item.data.year || item.data.start],["Çeviri",item.data.translation],["Ekip",item.data.team],["Bölüm",String(chapters.length||panels?.length||0)]].filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
                </dl>
                <div className={detailStyles.actions}>
                  { (!!chapters.length || !!panels?.length) && <Link className="btn" href={start(item)}><BookOpen /> {me&&progress(item)?nextChapter(item)?"Sonraki bölümü oku":progress(item)?.completed?"Son bölümü tekrar oku":"Kaldığın yerden devam et":"İlk bölümü oku"}</Link>}
                  {me&&progress(item)&&<small>Bölüm {progress(item)&&progressLabel(item,progress(item)!)} · Sayfa {(progress(item)?.page??0)+1}{progress(item)?.totalPages?"/"+progress(item)?.totalPages:""}</small>}
                  {me&&progress(item)?.totalPages&&<div className="resume-meta"><progress aria-label="Okuma ilerlemesi" max={progress(item)?.totalPages} value={(progress(item)?.page??0)+1}/></div>}
                  {(!!chapters.length||!!panels?.length) && me && progress(item) && <Link className="btn ghost" href={chapters.length?read(id,[...chapters].sort((a,b)=>chapterOrder(a)-chapterOrder(b))[0].id):"/paneller/"+id+"/"+panels![0].label}>İlk bölüm</Link>}
                  {chapters.length > 1 && <Link className="btn ghost" href={read(id,[...chapters].sort((a,b)=>chapterOrder(b)-chapterOrder(a))[0].id)}>Son bölüm</Link>}
                  <button className="btn ghost" aria-pressed={s.shelf[id] === "Favorilerim"} onClick={()=>list(item,s.shelf[id] === "Favorilerim" ? "" : "Favorilerim")}><Bookmark /> {s.shelf[id] === "Favorilerim" ? "Favorilerimde" : "Favorilere ekle"}</button>
                  <select aria-label="Okuma listesi" value={s.shelf[id] || ""} onChange={(e)=>list(item,e.target.value)}><option value="">{s.shelf[id] ? "Listeden çıkar" : "Okuma listesine ekle"}</option>{shelves.map(x=><option key={x}>{x}</option>)}</select>
                  {share}
                </div>
              </div>
            </div>
            {me && <ProjectReaders member={me.id} book={item.id} title={item.data.title} config={s.config}/>}
            {(item.data.description || item.data.synopsis) && <section className={detailStyles.about}><h2>Seri hakkında</h2><p>{item.data.description || item.data.synopsis}</p></section>}
            {(!!chapters.length || !panels?.length) && <section className={detailStyles.chapters}>
              <div className="head"><h2>Bölümler ({chapters.length})</h2><button onClick={()=>sort(!newest)} aria-label="Bölüm sırasını değiştir">{newest ? "Yeniden eskiye ↓" : "Eskiden yeniye ↑"}</button></div>
              <div className={"filters " + detailStyles.filters}>
                <input type="search" aria-label="Bölüm ara" placeholder="Bölüm ara" value={term} onChange={(e)=>search(e.target.value)}/>
                <select aria-label="Cilt" value={volume} onChange={(e)=>vol(e.target.value)}><option value="">Tüm ciltler</option>{[...new Set(chapters.map(c=>c.volume))].filter(Boolean).map(x=><option key={x} value={x}>Cilt {x}</option>)}</select>
              </div>
              {chapters.filter(c=>(!volume || c.volume === volume) && fold((c.variant||c.num)+" "+c.title).includes(fold(term))).sort((a,b)=>newest?chapterOrder(b)-chapterOrder(a):chapterOrder(a)-chapterOrder(b)).map(c=><Link className={"entry "+detailStyles.chapter} key={c.id} href={read(id,c.id)}><BookOpen size={19}/><span><strong>Bölüm {c.variant||c.num}</strong>{c.title && <small>{c.title}</small>}</span>{me&&s.user?.id===initial.user?.id&&s.progress.some(p=>p.chapter===c.id)&&(s.progress.find(p=>p.chapter===c.id)?.completed?<small><Check size={14}/> Okundu</small>:<small>Sayfa {(s.progress.find(p=>p.chapter===c.id)?.page??0)+1}{s.progress.find(p=>p.chapter===c.id)?.totalPages?"/"+s.progress.find(p=>p.chapter===c.id)?.totalPages:""}</small>)}<ChevronRight /></Link>)}
              {!chapters.filter(c=>(!volume || c.volume === volume) && fold((c.variant||c.num)+" "+c.title).includes(fold(term))).length && <p className="empty">{chapters.length ? "Aramana uygun bölüm bulunamadı." : s.externalReaders?.length?"Harici bölümler aşağıda listeleniyor.":"Henüz yayımlanmış bölüm yok."}</p>}
            </section>}
            {s.externalReaders?.map(r=><ExternalReader book={id} key={r.name} {...r} progress={me?s.progress.filter(p=>p.id===id&&p.readerType==="panel"):[]}/>)}
            {s.online&&<ReviewsWhenVisible book={item.id} user={me} canModerate={!!me&&s.canModerate}/>}
            {row("Benzer Mangalar",similar([item]))}
          </div>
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
            admin.stats ? <><Link href="/yonetim" className="chip">Yetkili Yönetimi ve Onay Merkezi</Link><Admin s={s} rows={admin} /></> : <Desk s={s} />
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
        ) && <Account s={page==="bildirimler"&&inbox.member===s.user?.id?{...s,alerts:inbox.alerts}:s} page={page} id={id} notify={msg} />}
        {["talepler", "basvuru"].includes(page) && community}
        {informationPages.includes(page) && <SiteInformation page={page} settings={cfg}/>}
        {page === "yeni-bolumler" && (
          <section className="moe-latest-chapters" aria-label="Son yayımlanan bölümler">
            <p>Son yayımlanan bölümleri keşfet ve okumaya başla.</p>
            {[...s.chapters].sort((a,b)=>(b.created_at || "").localeCompare(a.created_at || "")).slice(0,limit).map(chapter => {
              const book = bookMap.get(chapter.book);
              return book ? <Link className="entry moe-chapter-link" key={chapter.book+chapter.id} href={read(chapter.book,chapter.id)}>
                <BookOpen aria-hidden="true" size={22}/><span><strong>{book.data.title}</strong><small>Bölüm {chapter.variant||chapter.num}{chapter.title?" · "+chapter.title:""}</small></span><ChevronRight size={18}/>
              </Link> : null;
            })}
            {!s.chapters.length && <p className="empty">Henüz yayımlanmış bölüm yok. <Link href="/mangalar">Kataloğu keşfet.</Link></p>}
            {s.chapters.length > limit && <button className="btn" onClick={()=>more(limit+24)}>Daha fazla</button>}
          </section>
        )}
      </main>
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
    const card = box?.querySelector<HTMLElement>(".card, .newsCard");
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
      duration: 7, enabled:true, order:0,
    },
    desktopZoom:zoom(d.desktopZoom), mobileZoom:zoom(d.mobileZoom),
  };
}

function heroArt({slide, item}: PublicHeroSlide) {
  const d = item?.data || {};
  const desktop = heroAsset(art(slide.desktop || d.banner || d.cover || slide.mobile));
  const mobile = heroAsset(art(slide.mobile || d.cover || slide.desktop || d.banner));
  return {
    desktop: artImage(desktop, "", "100vw", 1920, 1080),
    mobile: artImage(mobile, "", "100vw", 680, 850),
  };
}

type HeroMove = { to: number; direction: "next" | "previous"; automatic: boolean };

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
    [manualPause, setManualPause] = useState(false),
    [visible, setVisible] = useState(true),
    [reduced, setReduced] = useState(false),
    [loaded, setLoaded] = useState(false),
    [request, setRequest] = useState<HeroMove | null>(null),
    [motion, setMotion] = useState<{from:number; direction: HeroMove["direction"]} | null>(null),
    currentImage = useRef<HTMLImageElement>(null),
    pending = useRef<HTMLImageElement>(null),
    touch = useRef<{x:number;y:number}|null>(null),
    blockClick = useRef(false),
    timer = useRef<number | undefined>(undefined);
  const count = slides.length, i = index % count,
    {slide,item:x} = slides[i], d = x?.data || {},
    title = slide.title || d.title || "Manga Moe",
    description = slide.description || d.description || d.synopsis || "",
    n = x ? part(x).length : 0,
    paused = manualPause || !visible,
    next = (i + 1) % count;
  const first = heroArt(slides[0]);

  useEffect(() => {
    if (currentImage.current?.complete) setLoaded(true);
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      setVisible(!document.hidden);
      setReduced(media.matches);
    };
    sync();
    media.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      media.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  const navigate = useCallback((direction: HeroMove["direction"], automatic = false, destination?: number) => {
    const to = destination ?? (i + count + (direction === "next" ? 1 : -1)) % count;
    if (to === i) {
      setRequest(null);
      return;
    }
    clearTimeout(timer.current);
    setRequest({to, direction, automatic});
  }, [i, count]);

  // Start the next interval when the new slide becomes current, including its entry animation.
  useLayoutEffect(() => {
    if (paused || !loaded || count < 2 || request) return;
    timer.current = window.setTimeout(() => {
      if (document.hidden) return;
      navigate("next", true);
    }, 7000);
    return () => clearTimeout(timer.current);
  }, [paused,loaded,count,request,navigate]);

  // Keep the same keyed picture mounted from warm-up through display and exit.
  // The browser selects only the correct mobile/desktop source.
  const warm = loaded && visible;
  const target = request ? request.to % count : warm ? next : i;
  const targetArt = heroArt(slides[target]);
  useLayoutEffect(() => {
    if (!request || motion) return;
    const image = pending.current;
    if (!image || target === i || (request.automatic && paused)) {
      setRequest(null);
      return;
    }
    let cancelled = false;
    const finish = () => {
      if (cancelled || (request.automatic && document.hidden)) return;
      cancelled = true;
      if (image.complete && image.naturalWidth) {
        setMotion(reduced ? null : {from:i,direction:request.direction});
        go(target);
        setRequest(null);
      } else {
        // Don't replace the current art with a broken frame.
        const after = (target + count + (request.direction === "next" ? 1 : -1)) % count;
        setRequest(after !== i ? {...request,to:after} : null);
      }
    };
    const decode = () => image.decode ? image.decode().then(finish, finish) : finish();
    if (image.complete) decode();
    else {
      image.addEventListener("load",decode);
      image.addEventListener("error",finish);
    }
    const timeout = setTimeout(finish, 15000);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      image.removeEventListener("load",decode);
      image.removeEventListener("error",finish);
    };
  }, [request,motion,i,target,targetArt.desktop.src,targetArt.mobile.src,paused,count,reduced]);

  useEffect(() => {
    if (!motion) return;
    const cleanup = setTimeout(() => setMotion(null), 800);
    return () => clearTimeout(cleanup);
  }, [motion]);

  const layers = [i];
  if (motion && slides[motion.from] && motion.from !== i) layers.push(motion.from);
  if (target !== i && !layers.includes(target)) layers.push(target);
  if (warm) for (const j of [next, (i + count - 1) % count]) {
    if (!layers.includes(j)) layers.push(j);
  }

  return (
    <section
      className="hero moe-featured-hero"
      data-motion={motion?.direction}
      aria-label="Öne çıkan mangalar"
      onPointerDown={() => { blockClick.current = false; }}
      onTouchStart={(e) => {
        blockClick.current = false;
        const t = e.touches[0];
        touch.current = e.touches.length === 1 ? {x:t.clientX,y:t.clientY} : null;
      }}
      onTouchCancel={() => {touch.current = null;}}
      onClickCapture={(e) => {
        if (blockClick.current && e.detail) {
          e.preventDefault();
          e.stopPropagation();
          blockClick.current = false;
        }
      }}
      onTouchEnd={(e) => {
        const origin = touch.current;
        touch.current = null;
        if (!origin || e.touches.length || e.changedTouches.length !== 1) return;
        const dx = e.changedTouches[0].clientX - origin.x;
        const dy = e.changedTouches[0].clientY - origin.y;
        if (count > 1 && Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy)) {
          blockClick.current = true;
          navigate(dx < 0 ? "next" : "previous");
        }
      }}
    >
      <link rel="preload" as="image" media="(max-width: 680px)" href={first.mobile.src}
        imageSrcSet={first.mobile.srcSet} imageSizes="100vw" fetchPriority="high" />
      <link rel="preload" as="image" media="(min-width: 681px)" href={first.desktop.src}
        imageSrcSet={first.desktop.srcSet} imageSizes="100vw" fetchPriority="high" />
      {layers.map(j => {
        const entry = slides[j], s = entry.slide, {desktop,mobile} = heroArt(entry);
        const layer = j === i ? "current" : j === motion?.from ? "leaving" : "pending";
        const imageStyle = {
          "--hero-desktop-focus": s.desktopX + "% " + s.desktopY + "%",
          "--hero-mobile-focus": s.mobileX + "% " + s.mobileY + "%",
          "--hero-desktop-zoom": entry.desktopZoom ?? 1,
          "--hero-mobile-zoom": entry.mobileZoom ?? 1,
        } as CSSProperties;
        return (
          <picture className="moe-hero-picture" key={s.id} data-layer={layer} style={imageStyle}
            onAnimationEnd={layer === "current" ? (event) => {
              if (event.target === event.currentTarget) setMotion(null);
            } : undefined}>
            <source media="(max-width: 680px)" srcSet={mobile.srcSet || mobile.src} sizes="100vw" />
            <img {...desktop} ref={layer === "pending" && j === target ? pending : layer === "current" ? currentImage : undefined}
              alt="" loading="eager" fetchPriority={layer === "pending" && (!request || j !== target) ? "low" : "high"}
              decoding="async" onLoad={j === i ? () => setLoaded(true) : undefined}
              onError={j === i ? () => setLoaded(true) : undefined} />
          </picture>
        );
      })}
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
          <button aria-label="Önceki manga" onClick={() => navigate("previous")}><ChevronLeft /></button>
          <div aria-label="Slayt seçimi">
            {slides.map(({slide:v,item},j)=>(
              <button key={v.id} aria-label={v.title || item?.data.title || "Slayt "+(j+1)}
                className={i===j?"now":""} aria-current={i===j?"true":undefined} onClick={()=>navigate((j - i + count) % count <= count / 2 ? "next" : "previous", false, j)} />
            ))}
          </div>
          <button className="moe-slider-pause" aria-label={manualPause ? "Otomatik geçişi başlat" : "Otomatik geçişi duraklat"} onClick={()=>{
            clearTimeout(timer.current);
            setRequest(old => old?.automatic ? null : old);
            setManualPause(old=>!old);
          }}>
            {manualPause?<Play size={17}/>:<Pause size={17}/>}
          </button>
          <button aria-label="Sonraki manga" onClick={()=>navigate("next")}><ChevronRight/></button>
        </div>
      )}
    </section>
  );
}

function ExternalReader({book,name,links,progress=[]}:{book:string;name:string;links:{label:string,url:string}[];progress?:State["progress"]}){
 const [query,setQuery]=useState("")
 const [limit,more]=useState(20)
 const direct=name==="Toontaku"
 const rows=links.filter(l=>l.label.includes(query.trim())).reverse()
 return <section className={detailStyles.chapters}>
 <div className="head"><h2>{direct?"Bölümler":"Harici bölümler"} ({links.length})</h2></div>
 {!direct&&<p>Bağlantılar yeni sekmede açılır.</p>}
 <div className={"filters "+detailStyles.filters}>
 <input type="search" aria-label="Harici bölüm ara" placeholder="Bölüm numarası" value={query} onChange={e=>{setQuery(e.target.value);more(20)}}/>
 </div>
 {rows.slice(0,limit).map(l=>direct?<Link key={l.url} href={"/paneller/"+book+"/"+l.label} className={"entry "+detailStyles.chapter}><BookOpen size={19}/><span>Bölüm {l.label}</span>{progress.find(p=>p.label===l.label)&&<small>{progress.find(p=>p.label===l.label)?.completed?"Okundu":"Sayfa "+((progress.find(p=>p.label===l.label)?.page??0)+1)+"/"+progress.find(p=>p.label===l.label)?.totalPages}</small>}<ChevronRight size={18}/></Link>:<a key={l.url} href={l.url} className={"entry "+detailStyles.chapter} target="_blank" rel="noopener noreferrer"><BookOpen size={19}/><span>Bölüm {l.label}</span><ArrowUpRight size={18}/></a>)}
 {!rows.length&&<p>Bu numarayla eşleşen bölüm yok.</p>}
 {rows.length>limit&&<button className="chip" onClick={()=>more(limit+40)}>Daha fazla göster</button>}
 </section>
}
