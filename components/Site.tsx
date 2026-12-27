"use client";
import Loading from "./Loading";
import { useState, useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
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
  type Fields,
  type Item,
  art,
  read,
  link,
  routes,
  info,
  split,
  fold,
  shelves,
  categories,
  sections,
  safeUrl,
} from "@/lib/model";
import { local, save, send, browser } from "@/lib/client";
import Community from "./Community";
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
export default function Site({ initial, page, id, admin, children }: Props) {
  const [s, set] = useState(initial),
    [overlay, open] = useState(""),
    [q, query] = useState(""),
    [genre, filter] = useState(""),
    [limit, more] = useState(24),
    [message, msg] = useState(""),
    [newest, sort] = useState(true),
    [volume, vol] = useState(""),
    [term, search] = useState("");
  const router = useRouter(),
    cfg = s.settings,
    me = s.user;
  const books = s.items.filter((x) => x.kind === "manga"),
    news = s.items
      .filter((x) => x.kind === "haber")
      .sort(
        (a, b) => Number(b.data.pin === "Evet") - Number(a.data.pin === "Evet"),
      );
  const item = (page === "haberler" ? news : books).find((x) => x.id === id),
    chapters = s.chapters.filter((c) => c.book === id);
  const genres = [
    ...new Set([
      ...split(cfg.genres),
      ...books.flatMap((i) => split(i.data.genres)),
    ]),
  ];
  const history = Array.from(new Set(s.progress.map((p) => p.id))).flatMap(
    (i) => books.filter((b) => b.id === i),
  );
  const progress = (x: Item) =>
    s.progress.find(
      (p) => p.id === x.id && s.chapters.some((c) => c.id === p.chapter),
    );
  const part = (x: Item) => s.chapters.filter((c) => c.book === x.id);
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
    set({
      ...initial,
      ...(!initial.user
        ? { shelf: local("shelf", {}), progress: local("progress", []) }
        : {}),
    });
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") open("");
    };
    window.addEventListener("keydown", esc);
    if (id && initial.online && ["manga", "haberler"].includes(page))
      send("view", { id }).catch(() => {});
    if (initial.user && initial.config) {
      const db = browser(initial.config),
        sub = db
          .channel("inbox")
          .on(
            "postgres_changes",
            {
              event: "INSERT",
              schema: "public",
              table: "alerts",
              filter: "member=eq." + initial.user.id,
            },
            () => router.refresh(),
          )
          .subscribe();
      return () => {
        db.removeChannel(sub);
        window.removeEventListener("keydown", esc);
      };
    }
    return () => window.removeEventListener("keydown", esc);
  }, [initial, id, page, router]);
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
          if (navigator.share) await navigator.share({ url: location.href });
          else {
            await navigator.clipboard.writeText(location.href);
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
          const c = part(x).at(-1),
            p = progress(x);
          return (
            <div className="card" key={x.id + i}>
              <Link href={mode === "resume" ? start(x) : link(x)}>
                <div className="cover">
                  <img
                    src={art(x.data.cover)}
                    alt=""
                    loading={i < 6 && page ? "eager" : "lazy"}
                    decoding="async"
                  />
                  {mode === "latest" && c && <b>Bölüm {c.num}</b>}
                  {!page && mode !== "latest" && mode !== "news" && x.data.status && (
                    <b className="card-status">{x.data.status}</b>
                  )}
                  {x.data.score && (
                    <small>
                      <Star size={13} />
                      {x.data.score}
                    </small>
                  )}
                </div>
                <h3 title={x.data.title}>{x.data.title}</h3>
                <span>
                  {mode === "resume" && p
                    ? "Sayfa " + (p.page + 1)
                    : x.data.category ||
                      split(x.data.genres).slice(0, 2).join(" · ")}
                </span>
              </Link>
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
      <MangaRail key={title} title={title} to={to}>
        {cards(x, mode, x.length)}
      </MangaRail>
    );
  }
  const ranked = (index: number) =>
    books
      .filter((x) => s.trend?.[x.id]?.[index])
      .sort((a, b) => s.trend![b.id][index] - s.trend![a.id][index]);
  const featured = books
    .filter((x) => x.data.featured === "Evet")
    .sort((a, b) => Number(a.data.order || 0) - Number(b.data.order || 0));
  const similar = (items: Item[]) =>
    books.filter(
      (x) =>
        !items.includes(x) &&
        items.some((a) =>
          split(a.data.genres).some((g) => split(x.data.genres).includes(g)),
        ),
    );
  const latest = Array.from(
    new Set(
      [...s.chapters]
        .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))
        .map((c) => c.book),
    ),
  ).flatMap((i) => books.filter((b) => b.id === i));
  const all = [
    [],
    history,
    latest,
    ranked(0),
    ranked(1),
    similar([...history, ...books.filter((x) => s.shelf[x.id])]),
    books,
    books.filter((x) => x.data.status === "Devam Ediyor"),
    books.filter((x) => x.data.status === "Tamamlandı"),
    books.filter((x) => x.data.choice === "Evet"),
    news,
  ];
  const home = (
    cfg.sections ? split(cfg.sections).map(Number) : sections.map((_, i) => i)
  ).filter((i) => sections[i] && !split(cfg.hidden).includes(String(i)));
  const pool =
    page === "haberler"
      ? news
      : page === "kutuphanem"
        ? books.filter((x) => s.shelf[x.id])
        : page === "gecmis"
          ? history
          : page === "populer"
            ? ranked(1)
            : books;
  const results = pool.filter(
    (x) =>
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
  const footerText: Fields = {
    hakkimizda:
      "Manga Moe, Türkçe çizgi öyküleri okuyabileceğin ve beğendiğin serileri takip edebileceğin bir platform. İlk seçkideki kısa öyküler ve çizimler yapay zekâ desteğiyle hazırlandı.",
    iletisim: "İletişim adresi henüz paylaşılmadı.",
    gizlilik:
      "Misafir okuma konumu, kitaplık ve görünüm tercihlerin bu tarayıcıda saklanır. Bunları tarayıcının site verileri bölümünden silebilirsin.",
    kvkk: "Veri sorumlusu ve iletişim bilgileri doğrulandığında aydınlatma metni burada yayımlanacak.",
    kosullar:
      "İçerikleri yalnızca izin verilen kapsamda kullan. Başkalarının kişisel bilgilerini paylaşma. Yorumlarda spoiler içeren kısımları işaretle.",
    telif:
      "Kaldırma talebinde eser adını, ilgili sayfanın adresini ve hak sahipliğini gösteren bilgileri belirt. " +
      (cfg.iletisim || "İletişim kanalı henüz açıklanmadı."),
  };
  return (
    <>
      <header className={page ? undefined : "moe-home-header"}>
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
                      <img src={art(x.data.cover)} alt="" />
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
              books.length ? (
                <Hero
                  key={0}
                  items={featured.length ? featured : books.slice(0, 5)}
                  add={add}
                  start={start}
                  part={part}
                  resume={(x) => !!progress(x)}
                />
              ) : (
                <EmptyHero key={0} logoUrl={art(cfg.logo || "/moe-logo.svg")} />
              )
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
                  <div className="filters">
                    {searchBox}
                    {page !== "gecmis" && (
                      <select
                        value={genre}
                        onChange={(e) => filter(e.target.value)}
                      >
                        <option value="">Tümü</option>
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
                          onClick={() => filter(g)}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  )}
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
          <>
            <div className="detail">
              <img
                className="backdrop"
                alt=""
                src={art(item.data.banner || item.data.cover)}
              />
              <img className="poster" alt="" src={art(item.data.cover)} />
              <div>
                <span className="eyebrow">
                  {item.data.format} · {item.data.status}
                </span>
                <h1>{item.data.title}</h1>
                <p>
                  {[
                    ...new Set([
                      item.data.original,
                      item.data.en,
                      item.data.ja,
                      item.data.aliases,
                    ]),
                  ]
                    .filter((x) => x && x !== item.data.title)
                    .join(" · ")}
                </p>
                <div className="row">
                  {split(item.data.genres).map((g) => (
                    <span className="chip" key={g}>
                      {g}
                    </span>
                  ))}
                </div>
                <p>{item.data.description || item.data.synopsis}</p>
                <p>
                  {[
                    item.data.writer && "Yazar " + item.data.writer,
                    item.data.artist && "Çizer " + item.data.artist,
                    item.data.translation,
                    item.data.team,
                    item.data.score && "MAL ★ " + item.data.score,
                    item.stars && "MOE ★ " + item.stars,
                    item.views != null && item.views + " okuma",
                    item.fans != null && item.fans + " favori",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <div className="row">
                  {!!chapters.length && (
                    <>
                      <Link className="btn" href={start(item)}>
                        <BookOpen />
                        {progress(item) ? "Devam Et" : "İlk Bölümü Oku"}
                      </Link>
                      {progress(item) && chapters.length > 1 && (
                        <Link
                          className="btn ghost"
                          href={read(id, chapters[0].id)}
                        >
                          İlk Bölüm
                        </Link>
                      )}
                      {chapters.length > 1 && (
                        <Link
                          className="btn ghost"
                          href={read(id, chapters.at(-1)!.id)}
                        >
                          Son Bölüm
                        </Link>
                      )}
                    </>
                  )}
                  <select
                    aria-label="Kütüphane"
                    value={s.shelf[id] || ""}
                    onChange={(e) => list(item, e.target.value)}
                  >
                    <option value="">
                      {s.shelf[id] ? "Listeden çıkar" : "Kütüphaneye Ekle"}
                    </option>
                    {shelves.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  {share}
                  {me && (
                    <select
                      defaultValue=""
                      aria-label="Puan"
                      onChange={(e) =>
                        send("stars", { id, stars: +e.target.value })
                          .then(() => router.refresh())
                          .catch(() => msg("Kaydedilemedi."))
                      }
                    >
                      <option disabled value="">
                        Puan ver
                      </option>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n} ★
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            </div>
            <section>
              <div className="head">
                <h2>Bölümler ({chapters.length})</h2>
                <button onClick={() => sort(!newest)}>
                  {newest ? "Yeniden eskiye ↓" : "Eskiden yeniye ↑"}
                </button>
              </div>
              <div className="filters">
                <input
                  placeholder="Bölüm ara"
                  value={term}
                  onChange={(e) => search(e.target.value)}
                />
                <select value={volume} onChange={(e) => vol(e.target.value)}>
                  <option value="">Tüm ciltler</option>
                  {[...new Set(chapters.map((c) => c.volume))].map((x) => (
                    <option key={x} value={x}>
                      Cilt {x}
                    </option>
                  ))}
                </select>
              </div>
              {chapters
                .filter(
                  (c) =>
                    (!volume || c.volume === volume) &&
                    fold(c.num + " " + c.title).includes(fold(term)),
                )
                .sort((a, b) => (newest ? b.num - a.num : a.num - b.num))
                .map((c) => (
                  <Link className="entry" key={c.id} href={read(id, c.id)}>
                    <BookOpen size={17} />
                    Bölüm {c.num} · {c.title}
                    {s.progress.some((p) => p.chapter === c.id) && <Check />}
                    <ChevronRight />
                  </Link>
                ))}
            </section>
            {row("Benzer Mangalar", similar([item]))}
            {community}
          </>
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
        {Object.hasOwn(footerText, page) && (
          <article>{cfg[page] || footerText[page]}</article>
        )}
      </main>
      <footer>
        <div>
          {logo}
          <div className="footlinks">
            {Object.entries({
              ...info,
              talepler: routes.talepler,
              magaza: "Mağaza",
              liderler: routes.liderler,
              kutuphanem: "Kütüphanem",
              gecmis: "Geçmiş",
              ...(s.access.length ? { yonetim: "Yönetim" } : {}),
            }).map(([k, label]) => (
              <Link key={k} href={"/" + k}>
                {label}
              </Link>
            ))}
          </div>
        </div>
        <div>
          <span>{cfg.footer || "Manga Moe"}</span>
          {split(cfg.social)
            .filter((x) => safeUrl(x))
            .map((x) => (
              <a key={x} href={x}>
                {x.split("/")[2]}
              </a>
            ))}
          {!cfg.social && (
            <a href="https://www.instagram.com/eternalproductiontr/">
              Eternal Instagram
            </a>
          )}
          <a href="https://eternalproduction.net">
            Eternal Production <ArrowUpRight size={14} />
          </a>
        </div>
      </footer>
      <div className="dock">
        {mobile.slice(0, s.access.length ? 6 : 5).map(([k, Icon, label]) => (
          <Link className={k === page ? "active" : ""} key={k} href={"/" + k}>
            <Icon />
            {label}
          </Link>
        ))}
      </div>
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
      <div className="moe-empty-art" aria-hidden="true">
        <div className="moe-panel-art moe-panel-art-one" />
        <div className="moe-panel-art moe-panel-art-two" />
        <div className="moe-panel-art moe-panel-art-three" />
        <div className="moe-art-mark"><BookOpen strokeWidth={1} /></div>
      </div>
      <div className="copy moe-empty-copy">
        <img className="moe-hero-brand" src={logoUrl} alt="MOE" />
        <div className="eyebrow"><i /> MANGA · MANHWA · MANHUA</div>
        <h1>Hikâyenin<br />bir sonraki sayfası<span className="moe-accent">.</span></h1>
        <p>Manga Moe&apos;da yeni dünyaları keşfet, okuma listeni oluştur ve sevdiğin serileri takip et.</p>
        <div className="moe-empty-notice"><span /> Katalog hazırlanıyor. Henüz yayımlanmış seri yok.</div>
        <div className="row">
          <Link className="btn" href="/mangalar"><BookOpen /> Mangaları keşfet</Link>
          <Link className="btn ghost" href="/talepler"><MessageSquarePlus /> Çeviri talepleri</Link>
        </div>
      </div>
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
        <span className="eyebrow"><i /> MANGA MOE</span>
        <h2>{empty ? "Keşfedilecek daha çok şey var." : "Okumaya devam et"}</h2>
        {empty && <p>Yayınlar başladığında manga serileri ve yeni bölümler burada yer alacak.</p>}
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
}: {
  title: string;
  to: string;
  children: ReactNode;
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
  }, [children]);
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

function Hero({
  items,
  part,
  start,
  add,
  resume,
}: {
  items: Item[];
  part: (x: Item) => State["chapters"];
  start: (x: Item) => string;
  add: (x: Item) => ReactNode;
  resume: (x: Item) => boolean;
}) {
  const [index, go] = useState(0),
    [pause, stop] = useState(false),
    [manualPause, setManualPause] = useState(false),
    touch = useRef({ x: 0, y: 0 });
  const i = index % items.length,
    x = items[i],
    d = x.data,
    n = part(x).length;
  useEffect(() => {
    if (
      pause ||
      manualPause ||
      items.length < 2 ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const timer = setTimeout(() => go((i + 1) % items.length), 9500);
    return () => clearTimeout(timer);
  }, [i, pause, manualPause, items.length]);
  const step = (by: number) => go((i + items.length + by) % items.length);
  return (
    <div
      className="hero moe-featured-hero"
      role="region"
      aria-label="Öne çıkan mangalar"
      onMouseEnter={() => stop(true)}
      onMouseLeave={() => stop(false)}
      onFocus={() => stop(true)}
      onBlur={() => stop(false)}
      onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - touch.current.x;
        const dy = e.changedTouches[0].clientY - touch.current.y;
        if (items.length > 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) step(dx > 0 ? -1 : 1);
      }}
    >
      <div
        className={"scene " + ((!d.banner || d.banner === d.cover) ? "vertical" : "")}
        key={x.id}
      >
        {["desktop", "mobile"].map((mode) => (
          <img
            key={mode}
            fetchPriority="high"
            className={mode}
            src={art(d.banner || d.cover)}
            alt=""
            style={{
              objectPosition:
                (d[mode + "X"] || 50) + "% " + (d[mode + "Y"] || 50) + "%",
              transform: "scale(" + Math.max(1, Number(d[mode + "Zoom"] || 1) || 1) + ")",
            }}
          />
        ))}
      </div>
      <div className="copy" key={"t" + x.id}>
        <div className="eyebrow">
          <i />
          ÖNE ÇIKAN MANGA
        </div>
        <h1>
          <Link href={link(x)}>{d.title}</Link>
        </h1>
        <div className="facts">
          {(x.stars || d.score) && (
            <b>
              <Star size={16} />
              {x.stars || d.score}
            </b>
          )}
          <span>
            <Layers3 size={16} />
            {n} Bölüm
          </span>
          {split(d.genres)
            .slice(0, 3)
            .map((g) => (
              <span key={g}>{g}</span>
            ))}
        </div>
        <p>{d.description || d.synopsis}</p>
        <div className="row">
          <Link href={start(x)} className="btn">
            <BookOpen />
            {resume(x) ? "Devam Et" : n ? "Okumaya Başla" : "Seriye Git"}
          </Link>
          {add(x)}
        </div>
      </div>
      {items.length > 1 && (
        <div className="slider">
          <button aria-label="Önceki manga" onClick={() => step(-1)}>
            <ChevronLeft />
          </button>
          <div>
            {items.map((v, j) => (
              <button
                key={v.id}
                aria-label={v.data.title}
                className={i === j ? "now" : ""}
                aria-current={i === j ? "true" : undefined}
                onClick={() => go(j)}
              />
            ))}
          </div>
          <button className="moe-slider-pause" aria-label={manualPause ? "Otomatik geçişi başlat" : "Otomatik geçişi duraklat"} onClick={() => setManualPause((old) => !old)}>
            {manualPause ? <Play size={17} /> : <Pause size={17} />}
          </button>
          <button aria-label="Sonraki manga" onClick={() => step(1)}>
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  );
}
