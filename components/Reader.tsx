"use client";
import { useState, useRef, useEffect, useCallback } from "react";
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
  MessageSquare,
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
const ChapterComments=dynamic(()=>import("./CommunityFeedback").then(m=>m.ChapterComments),{ssr:false,loading:()=> <p role="status">Yorumlar yükleniyor…</p>});
import styles from "./Reader.module.css";
const modes = ["Dikey", "Tek sayfa", "Çift sayfa", "Webtoon"];
export default function Reader({
  state: s,
  book,
  cid,
  pages,
}: {
  state: State;
  book: Item;
  cid: string;
  pages: Panel[];
}) {
  const chapters = s.chapters.filter((x) => x.book === book.id).sort((a,b)=>a.num-b.num),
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
    [ready, setReady] = useState(false),
    [tools, show] = useState(true),
    [drawer, toggle] = useState(false),
    [zoom, magnify] = useState(1),
    [marked, mark] = useState<number[]>([]),
    [notice, msg] = useState(""),
    [comments, discuss] = useState(false);
  const area = useRef<HTMLDivElement>(null),
    gesture = useRef({ x: 0, y: 0, dist: 0, zoom: 1, multi: false }),
    tap = useRef(0),
    tapTimer = useRef(0),
    timer = useRef(0);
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
    const reset=()=>window.location.reload();
    window.addEventListener("moe:account-changed",reset);
    import("@/lib/client").then(({browser})=>browser({url,key})).catch(()=>{});
    return()=>window.removeEventListener("moe:account-changed",reset);
  },[member,url,key]);
  const vertical = opts.mode === 0 || opts.mode === 3,
    step = opts.mode === 2 ? 2 : 1;
  const persist = useCallback(
    (sync = false) => {
      const p = { ...record.current, time: Date.now() };
      if (!s.user)
        save(
          "progress",
          [
            p,
            ...local<Progress[]>("progress", []).filter(
              (x) => x.chapter !== cid,
            ),
          ].slice(0, 300),
        );
      else {
        save("recent:" + s.user.id + cid, p);
        if (sync)
          fetch("/api/mutate", {
            method: "POST",
            keepalive: true,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ op: "progress", data: p }),
          })
            .then((r) => {
              if (!r.ok) msg("Konum bu cihaza kaydedildi.");
            })
            .catch(() => msg("Konum bu cihaza kaydedildi."));
      }
    },
    [cid, s.user, msg],
  );
  const jump = useCallback(
    (n: number, offset = 0) => {
      const i = Math.min(last, Math.max(0, n)),
        a = area.current;
      if (!a) return;
      setPage(i);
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
        ? local<Progress | null>("recent:" + s.user.id + cid, null)
        : null;
    const old = saved.find((x) => x.chapter === cid);
    const p = recent && recent.time > (old?.time || 0) ? recent : old;
    if (p) {
      record.current = p;
      mark(p.marks);
      setPage(Math.min(p.page, last));
    }
    config((o) => ({ ...o, ...local("reader:" + book.data.format, {}) }));
    setReady(true);
    if (s.online) send("view", { id: book.id }).catch(() => {});
    return () => {
      clearTimeout(timer.current);
      clearTimeout(tapTimer.current);
    };
  }, [s, cid, book, last]);
  useEffect(() => {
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
    const p = record.current;
    p.seen = [
      ...new Set([
        ...p.seen,
        page,
        ...(step === 2 && page < last ? [page + 1] : []),
      ]),
    ];
    p.page = page;
    p.marks = marked;
    persist();
    const sync = () => persist(true);
    const delay = setTimeout(sync, 900);
    const interval = setInterval(() => {
      if (!document.hidden) {
        p.seconds += 5;
        persist(p.seconds % 30 === 0);
      }
    }, 5000);
    window.addEventListener("pagehide", sync);
    return () => {
      clearInterval(interval);
      clearTimeout(delay);
      window.removeEventListener("pagehide", sync);
    };
  }, [ready, page, marked, persist, last, step]);
  useEffect(() => () => { if (ready) persist(true); }, [persist, ready]);
  function scroll() {
    if (!vertical || !ready) return;
    const a = area.current!,
      y = a.scrollTop + 62;
    let best = 0;
    for (const el of a.querySelectorAll<HTMLElement>("[data-idx]")) {
      if (el.offsetTop <= y) best = Number(el.dataset.idx);
      else break;
    }
    if (a.scrollTop + a.clientHeight >= a.scrollHeight - 2) best = last;
    const el = a.querySelector<HTMLElement>('[data-idx="' + best + '"]')!;
    record.current.offset = Math.max(
      0,
      Math.min(1, (y - el.offsetTop) / el.offsetHeight),
    );
    setPage(best);
    record.current.page = best;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => persist(true), 400);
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
      if (drawer || comments) return;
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
  }, [opts.rtl, jump, page, step, full, drawer, comments]);
  const change = (part: Partial<typeof opts>) => config({ ...opts, ...part });
  const go = (n: number) => {
    const c = chapters[n];
    if (c) router.push(read(book.id, c.id));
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
    <div className={"reader " + styles.reader} style={{ background: opts.color }}>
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
          style={{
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
          <div className="readtop">
            <Link href={link(book)} prefetch={false} aria-label="Seriye dön">
              <ArrowLeft />
            </Link>
            <strong title={book.data.title}>{book.data.title}</strong>
            <select
              aria-label="Bölüm"
              value={cid}
              onChange={(e) => router.push(read(book.id, e.target.value))}
            >
              {chapters.map((c) => (
                <option key={c.id} value={c.id}>
                  Bölüm {c.num}
                </option>
              ))}
            </select>
            <button
              aria-label="Yer imi"
              aria-pressed={marked.includes(page)}
              className={marked.includes(page) ? "active" : ""}
              onClick={() =>
                mark(
                  marked.includes(page)
                    ? marked.filter((i) => i !== page)
                    : [...marked, page],
                )
              }
            >
              <Bookmark />
            </button>
            <button aria-label="Bölüm yorumları" onClick={()=>{toggle(false);discuss(true)}}><MessageSquare size={20}/></button>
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
      {comments && (
        <aside className={"options "+styles.comments} aria-label="Bölüm yorumları">
          <div className="head"><h2>Bölüm yorumları</h2><button aria-label="Yorumları kapat" onClick={() => discuss(false)}><X/></button></div>
          <ChapterComments chapter={cid} user={s.user} />
        </aside>
      )}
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
  return <div ref={frame} className={styles.image} style={{aspectRatio:ratio,maxHeight:fit==="Ekran"?"calc(100dvh - 155px)":undefined}} aria-busy={status==="loading"}>
    {status==="loading" && <div className={styles.placeholder} role="status">Sayfa {index+1} yükleniyor…</div>}
    {status==="error" && <div className={styles.placeholder} role="alert"><p>Sayfa {index+1} yüklenemedi.</p><button onClick={()=>{setStatus("loading");retry(n=>n+1)}}><RefreshCw size={17}/> Tekrar dene</button></div>}
    {requested && status!=="error" && <img key={attempt} src={panel.src} alt={"Sayfa "+(index+1)} width={panel.width} height={panel.height} loading="eager" fetchPriority={eager?"auto":"low"} decoding="async" onLoad={()=>setStatus("loaded")} onError={()=>setStatus("error")} style={{width:fit==="Orijinal"?"auto":"100%",maxHeight:fit==="Ekran"?"calc(100dvh - 155px)":undefined,visibility:status==="loaded"?"visible":"hidden"}} />}
  </div>;
}
