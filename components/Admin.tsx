"use client";
import { localDate } from "@/lib/model";
import { useState, useRef } from "react";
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
const groups: Fields = {
  overview: "Genel bakış ve istatistikler",
  manga: "Manga yönetimi · MAL · Slider",
  bolum: "Bölümler · Toplu yükleme · Depolama",
  haber: "Haber yönetimi",
  gorunum: "Ana sayfa · Navbar · Footer · Türler",
  moderasyon: "Yorumlar · Talepler · Şikâyetler · Yaptırımlar",
  basvuru: "Başvuru merkezi",
  magaza: "Mağaza ve hediyeler",
  bildirim: "Bildirim gönder",
  kayit: "Güvenlik ve işlem kayıtları",
  owner: "Kullanıcılar · Ekip · Roller · Rozetler",
  settings: "Site · SEO · Logo · Bakım · Okuma",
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
    genres: "Türler (virgülle ayır)",
    themes: "Temalar",
    format: "Manga / Manhwa / Manhua",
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
    featured: "Slider",
    order: "Slider sırası",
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
    nav: "Menü sırası (mangalar,turler,populer,haberler)",
    footer: "Alt metin",
    social: "Sosyal URL listesi",
    genres: "Türler",
    categories: "Haber kategorileri",
  },
  settings: {
    logo: "MOE logo URL",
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
    [q, search] = useState(""),
    [d, set] = useState<Fields>({}),
    [id, key] = useState(""),
    [notice, msg] = useState(""),
    [mal, results] = useState<Fields[]>([]),
    [mobile, switchMode] = useState(false),
    [busy, lock] = useState(false);
  const router = useRouter(),
    origin = useRef({ x: 0, y: 0 }),
    all = (rows.items || []) as unknown as Item[],
    mode = mobile ? "mobile" : "desktop";
  const items = all.filter((x) => x.kind === tab),
    setting = ["gorunum", "settings"].includes(tab);
  async function run(op: string, body: object = {}) {
    if (busy) return;
    lock(true);
    try {
      await send(op, body);
      msg("Kaydedildi.");
      router.refresh();
    } catch {
      msg(
        "İşlem başarısız. İzinleri, zorunlu alanları ve mükerrer kayıtları kontrol et.",
      );
    } finally {
      lock(false);
    }
  }
  const put = (k: string, v: string) => set({ ...d, [k]: v });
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
      type: ["Banner", "Çerçeve"],
      state: ["Taslak", "Zamanlı", "Yayında"],
      category: [...categories, ...split(s.settings.categories)],
      ...Object.fromEntries(
        ["daily", "pin", "members", "maintenance", "featured", "choice"].map(
          (k) => [k, ["Hayır", "Evet"]],
        ),
      ),
    };
    return (
      <label key={k}>
        {label}
        {Object.hasOwn(options, k) ? (
          <select {...props}>
            <option value="">Seç</option>
            {options[k].map((v) => (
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
      ? split(d.sections).map(Number)
      : sections.map((_, i) => i),
    hidden = split(d.hidden);
  return (
    <div className="admin">
      <aside>
        <input
          placeholder="Panelde ara"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        {Object.entries(groups)
          .filter(
            ([k, v]) =>
              (k === "overview" ||
                s.access.includes(k === "settings" ? "owner" : k)) &&
              fold(v).includes(fold(q)),
          )
          .map(([k, v]) => (
            <button
              className={tab === k ? "active" : ""}
              key={k}
              onClick={() => {
                select(k);
                key("");
                msg("");
                results([]);
                set(["gorunum", "settings"].includes(k) ? s.settings : {});
              }}
            >
              {v}
            </button>
          ))}
      </aside>
      <div>
        <h2>{groups[tab]}</h2>
        <p role="status">{notice}</p>
        {tab === "overview" && (
          <p>
            {s.items.filter((i) => i.kind === "manga").length} yayımlanmış seri
            · {s.chapters.length} bölüm · {s.people.length} aktif hesap ·{" "}
            {s.items.reduce((a, x) => a + (x.views || 0), 0)} görüntüleme
          </p>
        )}
        {tab === "bolum" && (
          <Uploader
            remove={async (id) => {
              if (confirm("Bu bölüm kalıcı olarak silinsin mi?"))
                await run("removeChapter", { id });
            }}
            items={(rows.items ? all : s.items).filter(
              (x) => x.kind === "manga",
            )}
            rows={rows}
            commit={(data, files) => run("chapter", { data, files })}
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
                      { q: new FormData(e.currentTarget).get("q") },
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
            </form>
            {mal.map((x) => (
              <button
                className="entry"
                key={x.mal_id}
                onClick={() => {
                  set(x);
                  key("");
                  results([]);
                }}
              >
                <img src={art(x.cover)} alt="" />
                {x.title}
              </button>
            ))}
          </>
        )}
        {fields[tab] && (
          <>
            <div className="row">
              {items.map((x) => (
                <button
                  className="chip"
                  key={x.id}
                  onClick={() => {
                    set({
                      ...x.data,
                      date: x.data.date ? localDate(x.data.date) : "",
                    });
                    key(x.id);
                  }}
                >
                  {x.data.title} · {x.data.state || "Taslak"}
                </button>
              ))}
              {!setting && (
                <button
                  onClick={() => {
                    set({});
                    key("");
                  }}
                >
                  + Yeni kayıt
                </button>
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (setting) {
                  const data = Object.fromEntries(
                    [
                      ...Object.keys(fields[tab]),
                      ...(tab === "gorunum" ? ["sections", "hidden"] : []),
                    ].map((k) => [k, d[k] || ""]),
                  );
                  run(tab === "settings" ? "settings" : "appearance", { data });
                } else
                  run("item", {
                    id,
                    kind: tab,
                    data: {
                      ...d,
                      date: d.date ? new Date(d.date).toISOString() : "",
                    },
                  });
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
                      onChange={(e) => key(e.target.value)}
                    />
                  </label>
                  {input("title", "Türkçe başlık")}
                  {input("cover", "Kapak URL")}
                  {input("description", "Türkçe açıklama")}
                </>
              )}
              {Object.entries(fields[tab]).map(([k, label]) => input(k, label))}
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
                      onClick={() => put("body", (d.body || "") + "\n\n" + v)}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              )}
              {tab === "manga" && (
                <>
                  <button type="button" onClick={() => switchMode(!mobile)}>
                    {mobile ? "Mobil" : "Masaüstü"} · görünümü değiştir
                  </button>
                  <div
                    style={{
                      aspectRatio: mobile ? "4/5" : "2.7",
                      width: mobile ? "250px" : "100%",
                      overflow: "hidden",
                      touchAction: "none",
                    }}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      origin.current = { x: e.clientX, y: e.clientY };
                    }}
                    onPointerMove={(e) => {
                      if (!e.currentTarget.hasPointerCapture(e.pointerId))
                        return;
                      const bound = (x: number) =>
                        String(Math.max(0, Math.min(100, x)));
                      set({
                        ...d,
                        [mode + "X"]: bound(
                          Number(d[mode + "X"] || 50) +
                            (origin.current.x - e.clientX) / 2,
                        ),
                        [mode + "Y"]: bound(
                          Number(d[mode + "Y"] || 50) +
                            (origin.current.y - e.clientY) / 2,
                        ),
                      });
                      origin.current = { x: e.clientX, y: e.clientY };
                    }}
                  >
                    <img
                      alt=""
                      draggable={false}
                      src={art(d.banner || d.cover)}
                      style={{
                        height: "100%",
                        width: "100%",
                        objectFit: "cover",
                        objectPosition:
                          (d[mode + "X"] || 50) +
                          "% " +
                          (d[mode + "Y"] || 50) +
                          "%",
                        transform: "scale(" + (d[mode + "Zoom"] || 1) + ")",
                      }}
                    />
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.05}
                    value={d[mode + "Zoom"] || 1}
                    onChange={(e) => put(mode + "Zoom", e.target.value)}
                  />
                </>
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
              {!setting && input("state", "Yayın durumu")}
              {d.state === "Zamanlı" && input("date", "Yerel yayın tarihi")}
              <button disabled={busy} className="btn">
                Kaydet
              </button>
              {items.some((x) => x.id === id) && (
                <button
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
          </>
        )}
        {["moderasyon", "basvuru"].includes(tab) &&
          rows.activity
            ?.filter((x) => (x.kind === "application") === (tab === "basvuru"))
            .map((a) => (
              <div className="panel" key={String(a.id)}>
                {String(a.kind)} · {String(a.subject)} · {String(a.body)}
                {tab === "moderasyon" && (
                  <div className="row">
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
                    <button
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
        {tab === "kayit" &&
          rows.audit
            ?.slice()
            .reverse()
            .map((x) => (
              <p key={String(x.id)}>
                {String(x.created_at)} · {String(x.actor)} · {String(x.action)}{" "}
                · {String(x.resource)}
              </p>
            ))}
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
        {["owner", "moderasyon", "magaza", "bildirim"].includes(tab) &&
          (rows.members || s.people).map((p) => (
            <div className="entry" key={String(p.id)}>
              {String(p.username)} · {String(p.role)}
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
              {tab === "moderasyon" && p.role !== "Kurucu" && (
                <button
                  onClick={() => run("ban", { id: p.id, banned: !p.banned })}
                >
                  {p.banned ? "Yasağı kaldır" : "Yasakla"}
                </button>
              )}
              {tab === "magaza" && (
                <button onClick={() => run("give", { id: p.id, item: id })}>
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
      </div>
    </div>
  );
}
