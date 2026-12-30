"use client";
import {chapterOrder} from "@/lib/model";
import { useState, useRef, useEffect, useLayoutEffect, useCallback } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  Bookmark,
  Settings2,
  Flag,
  ArrowLeft,
  X,
  RefreshCw,
  Share2,
} from "lucide-react";
import {
  link,
  read,
  type State,
  type Item,
  type Progress,
  type Panel,
} from "@/lib/model";
import { local, save, send } from "@/lib/client-data";
import { accountMarker } from "@/lib/client-session";
import {ReaderDiscussionButton} from "./ReaderDiscussion";
const ReaderSocial=dynamic(()=>import("./ReaderSocial"),{ssr:false});
const ReaderDiscussion=dynamic(()=>import("./ReaderDiscussion"),{ssr:false,loading:()=> <p role="status">Yorumlar yükleniyor…</p>});
import styles from "./Reader.module.css";
const modes = ["Dikey", "Tek sayfa", "Çift sayfa", "Webtoon"];
export default function Reader({
  teams=[],team="",
  state: s,
  book,
  cid,
  pages,
}: {
  teams?:string[];team?:string;
  state: State;
  book: Item;
  cid: string;
  pages: Panel[];
}) {
  const chapters = s.chapters.filter((x) => x.book === book.id).sort((a,b)=>chapterOrder(a)-chapterOrder(b)),
    ci = chapters.findIndex((x) => x.id === cid),
    last = pages.length - 1;
  const router = useRouter(),
    web = book.data.direction === "Dikey" || (!book.data.direction && ["Manhwa", "Webtoon", "Manhua"].includes(book.data.format)),
    initial = {
      mode: web ? 3 : 0,
      rtl: book.data.direction ? book.data.direction === "Sağdan sola" : ["Manga", "One-shot", "Doujinshi"].includes(book.data.format),
      fit: "Genişlik",
      gap: 10,
      color: "#08090c",
      light: 100,
      width: 880,
    };
  const [opts, config] = useState(initial),
    [page, setPage] = useState(0),
    [discussionPage,setDiscussionPage]=useState(0),
    [ready, setReady] = useState(false),
    [tools, show] = useState(true),
    [drawer, toggle] = useState(false),
    [zoom, magnify] = useState(1),
    [marked, mark] = useState<number[]>([]),
    [notice, msg] = useState(""),
    [comments, discuss] = useState(false),
    [socialOpen,setSocialOpen]=useState(false);
  const socialToolbar=useRef<HTMLDivElement>(null);
  const socialChanged=useCallback((open:boolean)=>{setSocialOpen(open);if(open){toggle(false);discuss(false);}},[]);
  const area = useRef<HTMLDivElement>(null),
    gesture = useRef({ x: 0, y: 0, dist: 0, zoom: 1, multi: false }),
    tap = useRef(0),
    tapTimer = useRef(0),
    timer = useRef(0);
  const accountInvalidated = useRef(false);
  const progressFingerprint = useRef("");
  const remoteFingerprint = useRef("");
  const progressPending = useRef(false);
  const observed = useRef(false);
  const queuedExit = useRef(false);
  const analytics = useRef({opened:false, lastSend:0, seconds:0, seen:new Set<number>(), sentSeen:0, pending:false});
  const lastInteraction = useRef(0);
  const readingPaused = useRef(false);
  const visiblePanels = useRef(new Set<HTMLElement>());
  const record = useRef<Progress>({
    id: book.id,
    chapter: cid,
    page: 0,
    offset: 0,
    time: 0,
    seen: [],
    seconds: 0,
    marks: [],
  });
  const [saveData,setSaveData]=useState(false);
  useEffect(()=>{
    const connection=(navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection;
    setSaveData(!!connection?.saveData || ["slow-2g","2g"].includes(connection?.effectiveType||""));
  },[]);
  const member=s.user?.id, url=s.config?.url, key=s.config?.key;
  useEffect(()=>{
    if(!member||!url||!key)return;
    const reset=()=>{
      if(accountInvalidated.current)return;
      accountInvalidated.current=true;
      window.location.reload();
    };
    const storageChanged=(e:StorageEvent)=>{
      if(e.key===accountMarker && e.newValue!==member)reset();
    };
    window.addEventListener("moe:account-changed",reset);
    window.addEventListener("storage",storageChanged);
    import("@/lib/client").then(({browser})=>browser({url,key})).catch(()=>{});
    return()=>{
      window.removeEventListener("moe:account-changed",reset);
      window.removeEventListener("storage",storageChanged);
    };
  },[member,url,key]);
  const vertical = opts.mode === 0 || opts.mode === 3,
    step = opts.mode === 2 ? 2 : 1;
  // Local bookmarks/position remain responsive. Only changed snapshots sync,
  // on the periodic batch or lifecycle exit, never on every scroll event.
  const persist = useCallback(function persistSnapshot(sync = false) {
    if (accountInvalidated.current) return;
    if(member && !observed.current && !record.current.marks.length) return;
    const value = record.current;
    const fingerprint = JSON.stringify([value.page, value.offset, value.seen, value.seconds, value.marks]);
    if (progressFingerprint.current !== fingerprint) {
      progressFingerprint.current = fingerprint;
      const p = { ...value, time: Date.now() };
      record.current.time = p.time;
      if (member) save("recent:" + member + cid, {...p,pending:true});
      else save("progress", [p, ...local<Progress[]>("progress", []).filter(x => x.chapter !== cid)].slice(0,300));
    }
    if(sync && progressPending.current) queuedExit.current=true;
    if (sync && member && (observed.current||value.marks.length>0) && !progressPending.current && remoteFingerprint.current !== fingerprint) {
      progressPending.current = true;
      remoteFingerprint.current = fingerprint;
      const data = { ...value };
      fetch("/api/mutate", {
        method:"POST", keepalive:true, headers:{"Content-Type":"application/json"},
        body:JSON.stringify({op:"progress",data,expectedMember:member}),
      }).then(async r=>{
        if (!r.ok) throw Error("progress");
        await r.json();
        const latest=local<(Progress&{pending?:boolean})|null>("recent:"+member+cid,null);
        if(latest?.time===data.time)save("recent:"+member+cid,{...latest,pending:false});
      }).catch(()=>{
        if (remoteFingerprint.current === fingerprint) remoteFingerprint.current = "";
        msg("Konum bu cihaza kaydedildi.");
      }).finally(()=>{progressPending.current=false;if(queuedExit.current){queuedExit.current=false;persistSnapshot(true);}});
    }
  },[cid,member,msg]);

  const flushEngagement = useCallback((force = false) => {
    if (!s.online || accountInvalidated.current) return;
    const a = analytics.current;
    const now = Date.now();
    if (!a.opened && document.visibilityState !== "visible") return;
    if (a.pending || (a.opened && !force && now - a.lastSend < 30000)) return;
    if (a.opened && a.seconds < 1 && a.sentSeen === a.seen.size) return;
    const opened = !a.opened;
    const seconds = Math.min(45, Math.floor(a.seconds));
    const seen = a.seen.size;
    a.pending = true;
    a.lastSend = now;
    // Never replay uncertain time increments after a network failure. The
    // cumulative observed panel count and deduplicated open can be resent.
    a.seconds -= seconds;
    fetch("/api/algorithm", {
      method:"POST", keepalive:true, headers:{"Content-Type":"application/json"},
      body:JSON.stringify({book:book.id,chapter:cid,opened,activeSeconds:seconds,seen,expectedMember:member??null}),
    }).then(r=>{
      if (!r.ok) throw Error("engagement");
      a.opened = true;
      a.sentSeen = Math.max(a.sentSeen, seen);
    }).catch(()=>{}).finally(()=>{a.pending=false;});
  },[s.online,book.id,cid,member]);
  const jump = useCallback(
    (n: number, offset = 0) => {
      const i = Math.min(last, Math.max(0, n)),
        a = area.current;
      if (!a) return;
      setPage(i);
      setDiscussionPage(i);
      record.current.page = i;
      record.current.offset = offset;
      const el = a.querySelector<HTMLElement>('[data-idx="' + i + '"]');
      a.scrollTop =
        vertical && el ? el.offsetTop + el.offsetHeight * offset - 60 : 0;
      a.scrollLeft = 0;
    },
    [last, vertical],
  );
  useEffect(() => {
    const saved = s.user ? s.progress : local<Progress[]>("progress", []),
      recent = s.user
        ? local<(Progress&{pending?:boolean}) | null>("recent:" + s.user.id + cid, null)
        : null;
    const old = saved.find((x) => x.chapter === cid);
    const p = recent?.pending && recent.time > Math.max(old?.time || 0,s.progressCutoff||0) ? recent : old;
    const restart=new URLSearchParams(window.location.search).get("restart")==="1";
    if(restart){record.current={...record.current,time:Date.now(),totalPages:pages.length};}
    else if (p) {
      record.current = {...p,page:Math.min(Math.max(0,p.page),last),seen:p.seen.filter(i=>i>=0 && i<=last),marks:p.marks.filter(i=>i>=0 && i<=last)};
      mark(record.current.marks);
      setPage(record.current.page);
    }
    const panelId=new URLSearchParams(window.location.search).get("panel");
    if(panelId){
      const target=pages.findIndex(x=>x.discussion?.id===panelId);
      if(target>=0){record.current.page=target;record.current.offset=0;setPage(target);}
      else msg("Bağlantıdaki sayfa bu sürümde bulunamadı.");
    }
    setDiscussionPage(record.current.page);
    if(/^#yorum-[a-f0-9-]{36}/.test(location.hash))discuss(true);
    config((o) => ({ ...o, ...local("reader:" + book.data.format, {}) }));
    setReady(true);
    lastInteraction.current = performance.now();
    return () => {
      clearTimeout(timer.current);
      clearTimeout(tapTimer.current);
    };
  }, [s, cid, book, last, pages]);
  useLayoutEffect(() => {
    if (!ready) return;
    save("reader:" + book.data.format, opts);
    const restore = () => jump(record.current.page, record.current.offset);
    restore();
    const resize = () => requestAnimationFrame(restore);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [opts, book, ready, jump]);
  useEffect(() => {
    if (!ready) return;
    record.current.page = page;
    record.current.marks = marked;
    const delay = setTimeout(() => persist(), 220);
    return () => clearTimeout(delay);
  },[ready,page,marked,persist]);

  useEffect(()=>{readingPaused.current=drawer || comments || socialOpen;},[drawer,comments,socialOpen]);

  // Observe only mounted reader panels; the tick inspects the small visible
  // set rather than iterating every loaded page on every touch or scroll.
  const mountedPages = vertical ? "all" : page + ":" + step;
  useEffect(()=>{
    if (!ready || !area.current) return;
    const target = area.current;
    const visible = visiblePanels.current;
    visible.clear();
    if (!("IntersectionObserver" in window)) {
      for(const node of target.querySelectorAll<HTMLElement>("[data-idx]")) visible.add(node);
      return ()=>visible.clear();
    }
    const observer=new IntersectionObserver(entries=>{
      for(const entry of entries){
        const el=entry.target as HTMLElement;
        if(entry.isIntersecting)visible.add(el);else visible.delete(el);
      }
    },{root:target,threshold:0});
    for(const node of target.querySelectorAll<HTMLElement>("[data-idx]")) observer.observe(node);
    return()=>{observer.disconnect();visible.clear();};
  },[ready,mountedPages]);

  useEffect(()=>{
    if (!ready) return;
    lastInteraction.current = performance.now();
    let lastTick=performance.now();
    const interact = () => { lastInteraction.current=performance.now(); };
    let currentVisible = document.visibilityState === "visible";
    const tick = () => {
      const now=performance.now();
      const elapsed=Math.min(2,Math.max(0,(now-lastTick)/1000));
      lastTick=now;
      if (!currentVisible || document.visibilityState!=="visible" || readingPaused.current || now-lastInteraction.current > 120000) return;
      const visible:number[]=[];
      for(const figure of visiblePanels.current){
        if(!figure.isConnected || !figure.querySelector('[data-page-loaded="true"]'))continue;
        const rect=figure.getBoundingClientRect();
        const height=Math.max(0,Math.min(rect.bottom,window.innerHeight-60)-Math.max(rect.top,60));
        if(height>=Math.min(120,rect.height*0.25))visible.push(Number(figure.dataset.idx));
      }
      if(!visible.length || elapsed<0.75)return;
      observed.current=true;
      // Keep the scroll anchor paired with its offset. The observer counts
      // visible loaded panels without changing the saved viewport position.
      record.current.totalPages=pages.length;
      record.current.hidden=false;
      const a=analytics.current;
      for(const index of visible) if(Number.isInteger(index) && index>=0 && index<=last)a.seen.add(index);
      const p=record.current;
      p.seen=[...new Set([...p.seen,...a.seen])].sort((x,y)=>x-y);
      if(elapsed>=1){ p.seconds+=Math.round(elapsed); a.seconds+=elapsed; }
      persist();
    };
    const batch=()=>{ if(currentVisible && !accountInvalidated.current){ persist(true); flushEngagement(); } };
    const sample=setInterval(tick,2000);
    const flush=setInterval(batch,8000);
    window.addEventListener("online",batch);
    const lifecycle=()=>{
      // Visibility and pagehide end a foreground session, and do not
      // count time spent waiting in a background/frozen tab.
      currentVisible=document.visibilityState==="visible";
      lastTick=performance.now();
      if(currentVisible){interact();flushEngagement();}
      else {persist(true);flushEngagement(true);}
    };
    const exit=()=>{persist(true);flushEngagement(true);};
    for(const event of ["pointerdown","touchstart","keydown","wheel","scroll"]){
      window.addEventListener(event,interact,{passive:true,capture:true});
    }
    document.addEventListener("visibilitychange",lifecycle);
    window.addEventListener("pagehide",exit);
    if(currentVisible)flushEngagement();
    return ()=>{
      clearInterval(sample);clearInterval(flush);window.removeEventListener("online",batch);
      for(const event of ["pointerdown","touchstart","keydown","wheel","scroll"])window.removeEventListener(event,interact,true);
      document.removeEventListener("visibilitychange",lifecycle);
      window.removeEventListener("pagehide",exit);
      exit();
    };
  },[ready,persist,flushEngagement,last,pages.length]);
  function scroll() {
    if (!vertical || !ready) return;
    const a = area.current!,
      y = a.scrollTop + 62;
    const center=a.getBoundingClientRect().top+a.clientHeight/2;
    let nearest:number|undefined, distance=Infinity;
    for(const el of visiblePanels.current){
      if(!el.isConnected)continue;
      const rect=el.getBoundingClientRect();
      const d=Math.max(rect.top-center,center-rect.bottom,0);
      if(d<distance){distance=d;nearest=Number(el.dataset.idx);}
    }
    if(nearest!==undefined&&nearest>=0&&nearest<=last)setDiscussionPage(nearest);
    let best = 0;
    for (const el of a.querySelectorAll<HTMLElement>("[data-idx]")) {
      if (el.offsetTop <= y) best = Number(el.dataset.idx);
      else break;
    }
    if (a.scrollTop + a.clientHeight >= a.scrollHeight - 2) best = last;
    const el = a.querySelector<HTMLElement>('[data-idx="' + best + '"]')!;
    if(!el || (member&&!el.querySelector('[data-page-loaded="true"]')))return;
    record.current.offset = Math.max(
      0,
      Math.min(1, (y - el.offsetTop) / el.offsetHeight),
    );
    setPage(best);
    record.current.page = best;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => persist(), 250);
  }
  const full = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen)
        await document.documentElement.requestFullscreen();
      else show(false);
    } catch {
      show(false);
    }
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches("input,textarea,select,button,[contenteditable=true]")) return;
      if (e.key === "Escape") {
        toggle(false);
        show(true);
        discuss(false);
      }
      if (drawer || comments || socialOpen) return;
      if (e.key.toLowerCase() === "f") full();
      const dir = (
        {
          ArrowLeft: opts.rtl ? 1 : -1,
          ArrowRight: opts.rtl ? -1 : 1,
          ArrowUp: -1,
          ArrowDown: 1,
        } as Record<string, number>
      )[e.key];
      if (dir) {
        e.preventDefault();
        jump(page + dir * step);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [opts.rtl, jump, page, step, full, drawer, comments,socialOpen]);
  const change = (part: Partial<typeof opts>) => config({ ...opts, ...part });
  const go = (n: number) => {
    const c = chapters[n];
    if (c) { persist(true); flushEngagement(true); router.push(read(book.id, c.id)); }
  };
  const scale = (n: number) => magnify(Math.max(1, Math.min(4, n)));
  const distance = (t: React.TouchList) =>
    Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  function click() {
    if (Date.now() - tap.current < 280) {
      clearTimeout(tapTimer.current);
      scale(zoom > 1 ? 1 : 2);
    } else {
      tap.current = Date.now();
      tapTimer.current = window.setTimeout(() => show((v) => !v), 280);
    }
  }
  return (
    <div className={"reader " + styles.reader} style={{ background: opts.color }} data-discussion-shift={(comments||socialOpen)&&opts.width*zoom*(step===2?2:1)<=900}>
      <div
        className="canvas"
        ref={area}
        onScroll={scroll}
        onClick={(e) => { if (!(e.target as HTMLElement).closest("button,a,input,select")) click(); }}
        onWheel={(e) => {
          if (e.ctrlKey || e.altKey) scale(zoom - e.deltaY / 350);
        }}
        onTouchStart={(e) => {
          const t = e.touches;
          gesture.current = {
            x: t[0].clientX,
            y: t[0].clientY,
            multi: t.length > 1,
            dist: t.length > 1 ? distance(t) : 0,
            zoom,
          };
        }}
        onTouchMove={(e) => {
          const g = gesture.current;
          if (g.multi && e.touches.length === 2 && g.dist)
            scale((g.zoom * distance(e.touches)) / g.dist);
        }}
        onTouchEnd={(e) => {
          const g = gesture.current,
            dx = e.changedTouches[0].clientX - g.x,
            dy = e.changedTouches[0].clientY - g.y;
          if (!g.multi && zoom === 1 && Math.abs(dx) > 65 && Math.abs(dy) < 60)
            jump(page + (dx > 0 ? 1 : -1) * (opts.rtl ? 1 : -1) * step);
        }}
      >
        <div
          className={"paper " + (vertical ? "stack" : "spread")}
          aria-hidden={!ready}
          style={{
            visibility: ready ? "visible" : "hidden",
            filter: "brightness(" + opts.light + "%)",
            width: zoom * 100 + "%",
            maxWidth: opts.width * zoom * (step === 2 ? 2 : 1),
            gap: opts.mode === 3 ? 0 : opts.gap,
            flexDirection: vertical
              ? "column"
              : opts.rtl
                ? "row-reverse"
                : "row",
          }}
        >
          {pages.map((p, i) =>
            vertical || (i >= page && i < page + step) ? (
              <figure
                key={i}
                data-idx={i}
                style={{ flex: vertical ? "none" : 1 }}
              >
                <PageImage panel={p} index={i} eager={i>=page && i<page+step} fit={opts.fit} />
                {p.text && <figcaption>{p.text}</figcaption>}
              </figure>
            ) : null,
          )}
        </div>
        {!vertical && !saveData && pages[page + step] && (
          <img hidden src={pages[page + step].src} alt="" fetchPriority="low" decoding="async"/>
        )}
      </div>
      {!tools && <button aria-label="Okuma araçlarını göster" className={styles.restore} onClick={()=>show(true)}><Settings2 size={20}/></button>}
      {tools && (
        <>
          <div className="readtop" ref={socialToolbar}>
            <Link href={link(book)} prefetch={false} aria-label="Seriye dön">
              <ArrowLeft />
            </Link>
            <strong title={book.data.title}>{book.data.title}</strong>
            <select
              aria-label="Bölüm"
              value={cid}
              onChange={(e) => {persist(true);flushEngagement(true);router.push(read(book.id,e.target.value));}}
            >
              {chapters.map((c) => (
                <option key={c.id} value={c.id}>
                  Bölüm {c.variant||c.num}
                </option>
              ))}
            </select>
            {!!teams.length&&<select aria-label="Çeviri ekibi" value={teams.includes(team)?team:teams[0]} onChange={e=>{persist(true);router.push(read(book.id,cid)+"?ekip="+encodeURIComponent(e.target.value))}}>
              {teams.map(name=><option key={name} value={name}>{name}</option>)}
            </select>}
            <button
              aria-label="Yer imi"
              aria-pressed={marked.includes(page)}
              className={marked.includes(page) ? "active" : ""}
              onClick={() => {
                const next = marked.includes(page) ? marked.filter(i=>i!==page) : [...marked,page];
                record.current.marks=next;
                mark(next);
                persist();
              }}
            >
              <Bookmark />
            </button>
            {s.online&&<ReaderDiscussionButton book={book.id} open={comments} onClick={()=>{toggle(false);discuss(v=>!v)}}/>}
            <button aria-label="Tam ekran" onClick={full}>
              <Maximize />
            </button>
            <button aria-label="Okuma ayarları" onClick={() => toggle(!drawer)}>
              <Settings2 />
            </button>
          </div>
          <div className="readbottom">
            <button disabled={!ci} onClick={() => go(ci - 1)}>
              Önceki <span>bölüm</span>
            </button>
            <button
              aria-label="Önceki sayfa"
              disabled={page === 0}
              onClick={() => jump(page - step)}
            >
              {opts.rtl && !vertical ? <ChevronRight /> : <ChevronLeft />}
            </button>
            <input
              aria-label="Sayfa"
              type="range"
              min={0}
              max={last}
              value={page}
              onChange={(e) => jump(+e.target.value)}
            />
            <b>
              {page + 1} / {last + 1}
            </b>
            <button
              aria-label="Sonraki sayfa"
              disabled={page + step > last}
              onClick={() => jump(page + step)}
            >
              {opts.rtl && !vertical ? <ChevronLeft /> : <ChevronRight />}
            </button>
            <button
              disabled={ci === chapters.length - 1}
              onClick={() => go(ci + 1)}
            >
              Sonraki <span>bölüm</span>
            </button>
          </div>
        </>
      )}
      {drawer && (
        <aside className={"options "+styles.options} aria-label="Okuma ayarları">
          <div className="head">
            <h2>Okuma ayarları</h2>
            <button aria-label="Okuma ayarlarını kapat" onClick={() => toggle(false)}>
              <X />
            </button>
          </div>
          <label>
            Okuma modu
            <select
              value={opts.mode}
              onChange={(e) => change({ mode: +e.target.value })}
            >
              {modes.map((x, i) => (
                <option value={i} key={x}>
                  {x}
                </option>
              ))}
            </select>
          </label>
          <button className="chip" onClick={() => change({ rtl: !opts.rtl })}>
            {opts.rtl ? "Sağdan sola ←" : "Soldan sağa →"}
          </button>
          <label>
            Boyut
            <select
              value={opts.fit}
              onChange={(e) => change({ fit: e.target.value })}
            >
              {["Genişlik", "Ekran", "Orijinal"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          {(["width", "light", "gap"] as const).map((k, i) => (
            <label key={k}>
              {["Genişlik", "Parlaklık", "Boşluk"][i]} · {opts[k]}
              <input
                type="range"
                min={[320, 25, 0][i]}
                max={[1800, 140, 60][i]}
                value={opts[k]}
                onChange={(e) => change({ [k]: +e.target.value })}
              />
            </label>
          ))}
          <div className="row">
            {["#08090c", "#555", "#fff"].map((v, i) => (
              <button
                className="chip"
                key={v}
                onClick={() => change({ color: v })}
              >
                {["Siyah", "Gri", "Beyaz"][i]}
              </button>
            ))}
          </div>
          <div className="row">
            Yer imleri{" "}
            {marked.map((n) => (
              <button
                key={n}
                className="chip"
                onClick={() => {
                  jump(n);
                  toggle(false);
                }}
              >
                {n + 1}
              </button>
            ))}
          </div>
          <button
            onClick={() => {
              toggle(false);
              discuss(true);
            }}
          >
            Bölüm yorumları
          </button>
          <button onClick={async()=>{ try {const url=location.origin + location.pathname;if(navigator.share) await navigator.share({url});else {await navigator.clipboard.writeText(url);msg("Bölüm bağlantısı kopyalandı.");}}catch{ msg("Paylaşım iptal edildi.");}}}><Share2/> Bölümü paylaş</button>
          <button
            disabled={!s.user}
            onClick={() => {
              const body = prompt("Sayfadaki sorun nedir?");
              if (body)
                send("activity", {
                  kind: "report",
                  subject: cid,
                  body: "Sayfa " + (page + 1) + " " + body,
                })
                  .then(() => msg("Bildirildi."))
                  .catch(() => msg("Gönderilemedi."));
            }}
          >
            <Flag />
            Hatalı sayfa bildir
          </button>
          {!s.user && <small>Bildirim göndermek için oturum gerekli.</small>}
        </aside>
      )}
      {s.online&&<ReaderSocial member={member} book={book.id} title={book.data.title} chapter={chapters[ci]?.variant||String(chapters[ci]?.num??"")} cid={cid} config={s.config} toolbarRef={socialToolbar} controlsVisible={tools} forceClose={comments||drawer} onOpenChange={socialChanged}/>}
      {comments&&s.online&&<ReaderDiscussion book={book.id} chapter={{kind:"native",ref:cid,label:chapters[ci]?.variant||String(chapters[ci]?.num??"")}} pages={pages.map(p=>p.discussion)} index={vertical?discussionPage:page} user={s.user} canModerate={s.access.includes("moderasyon")} onClose={()=>discuss(false)} onJump={i=>jump(i)}/>}
      {notice && (
        <button onClick={() => msg("")} className="toast">
          {notice}
        </button>
      )}
    </div>
  );
}


function PageImage({panel,index,eager,fit}: {panel:Panel;index:number;eager:boolean;fit:string}) {
  const [status,setStatus]=useState<"loading"|"loaded"|"error">("loading");
  const [attempt,retry]=useState(0);
  const [requested,setRequested]=useState(eager);
  const frame=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(requested)return;
    if(eager || !frame.current || !("IntersectionObserver" in window)){setRequested(true);return;}
    const observer=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){setRequested(true);observer.disconnect()}},{rootMargin:"350px 0px"});
    observer.observe(frame.current);
    return()=>observer.disconnect();
  },[eager,requested]);
  const ratio=panel.width>0&&panel.height>0?panel.width/panel.height:2/3;
  return <div ref={frame} className={styles.image} style={{aspectRatio:ratio,maxHeight:fit==="Ekran"?"calc(100dvh - 155px)":undefined}} aria-busy={status==="loading"} data-page-loaded={status==="loaded"}>
    {status==="loading" && <div className={styles.placeholder} role="status">Sayfa {index+1} yükleniyor…</div>}
    {status==="error" && <div className={styles.placeholder} role="alert"><p>Sayfa {index+1} yüklenemedi.</p><button onClick={()=>{setStatus("loading");retry(n=>n+1)}}><RefreshCw size={17}/> Tekrar dene</button></div>}
    {requested && status!=="error" && <img key={attempt} src={panel.src} alt={"Sayfa "+(index+1)} width={panel.width} height={panel.height} loading="eager" fetchPriority={eager?"auto":"low"} decoding="async" onLoad={()=>setStatus("loaded")} onError={()=>setStatus("error")} style={{width:fit==="Orijinal"?"auto":"100%",maxHeight:fit==="Ekran"?"calc(100dvh - 155px)":undefined,visibility:status==="loaded"?"visible":"hidden"}} />}
  </div>;
}
