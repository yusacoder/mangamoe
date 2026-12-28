"use client";
import { useState, useEffect, useMemo } from "react";
import { art, fold, type Fields, type State } from "@/lib/model";
import { formats, stages, unpack, same } from "@/lib/requests";
import { formatLabel } from "@/lib/catalog";
import { send } from "@/lib/client-data";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronUp, Plus } from "lucide-react";
export default function Requests({
  s,
  notify,
}: {
  s: State;
  notify: (v: string) => void;
}) {
  const [open, toggle] = useState(false),
    [query, search] = useState(""),
    [choices, show] = useState<Fields[]>([]),
    [picked, pick] = useState<Fields>({}),
    [hint, tell] = useState(""),
    [term, filter] = useState(""),
    [format, type] = useState(""),
    [sort, order] = useState("Oy"),
    [page, go] = useState(0),
    [busy, lock] = useState(""),
    [changes, change] = useState<Record<string, boolean>>({}),
    [focus, select] = useState("");
  const router = useRouter();
  useEffect(() => {
    const locate = () => {
      const id = location.hash.slice(1);
      if (id && s.actions.some((x) => x.id === id && x.kind === "request"))
        select(id);
    };
    window.addEventListener("hashchange", locate);
    const timer = setTimeout(locate, 0);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("hashchange", locate);
    };
  }, [s.actions]);
  useEffect(() => {
    if (hint || query.trim().length < 3 || picked.mal_id) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const rows = await send("suggest", { q: query.trim() }, "mal");
        if (active) {
          show(rows);
          tell(rows.length ? "" : "Sonuç yok. Bilgileri elle girebilirsin.");
        }
      } catch {
        if (active)
          tell("Arama şu anda kullanılamıyor. Bilgileri elle girebilirsin.");
      }
    }, 450);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, picked.mal_id, hint]);
  const [week] = useState(() => Date.now() - 604800000);
  const posts = useMemo(() => {
    const counts = new Map<
      string,
      { total: number; mine: boolean; recent: number }
    >();

    for (const a of s.actions)
      if (a.kind === "vote") {
        const c = counts.get(a.subject) || { total: 0, mine: false, recent: 0 };
        c.total++;
        if (a.member === s.user?.id) c.mine = true;
        if (Date.parse(a.created_at) > week) c.recent++;
        counts.set(a.subject, c);
      }
    return s.actions
      .filter((a) => a.kind === "request")
      .map((p) => {
        const c = counts.get(p.id) || { total: 0, mine: false, recent: 0 },
          mine = changes[p.id] ?? c.mine,
          delta = Number(mine) - Number(c.mine);
        return {
          p,
          d: unpack(p.body),
          mine,
          total: c.total + delta,
          recent: c.recent + delta,
        };
      });
  }, [s.actions, s.user, changes, week]);
  const rows = posts
    .filter(
      ({ d, p }) =>
        (!focus || focus === p.id) &&
        (!format || format === d.format) &&
        fold(d.title + " " + (p.username || "")).includes(fold(term)) &&
        (!stages.some((x) => x === sort) || d.stage === sort),
    )
    .sort((a, b) =>
      sort === "Yeni"
        ? 0
        : sort === "Trend"
          ? b.recent - a.recent
          : b.total - a.total,
    );
  function reveal(id: string) {
    toggle(false);
    go(0);
    filter("");
    type("");
    order("Oy");
    select(id);
  }
  const existing = s.items.find(
    (x) => x.kind === "manga" && same(x.data, { ...picked, title: query }),
  );
  const prior = posts.find((x) => same(x.d, { ...picked, title: query }));
  return (
    <section className="requests">
      <div className="row">
        <strong>
          {posts.length} talep · {posts.reduce((n, x) => n + x.total, 0)} oy
        </strong>
        <button className="btn" onClick={() => toggle(!open)}>
          <Plus size={18} />
          {open ? "Kapat" : "Yeni talep"}
        </button>
      </div>
      {open &&
        (s.user ? (
          <form
            className="panel"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              lock("new");
              try {
                const res = await send("suggest", {
                  expectedMember: s.user?.id,
                  data: {
                    title: query,
                    format: f.get("format"),
                    note: f.get("note"),
                    mal_id: picked.mal_id,
                  },
                });
                if (res.url) return router.push(res.url);
                router.refresh();
                reveal(res.id);
                search("");
                pick({});
                change({});
              } catch {
                notify(
                  "Talep kaydedilemedi. Bilgileri kontrol et veya elle dene.",
                );
              } finally {
                lock("");
              }
            }}
          >
            <label>
              Seri adı
              <input
                required
                maxLength={130}
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  pick({});
                  show([]);
                  tell("");
                }}
              />
            </label>
            {hint}
            {picked.mal_id && (
              <button
                type="button"
                onClick={() => {
                  pick({});
                  tell("Bilgileri elle tamamlayabilirsin.");
                }}
              >
                Elle gir
              </button>
            )}
            {choices.map((x) => (
              <button
                type="button"
                className="choice"
                key={x.mal_id}
                onClick={() => {
                  pick(x);
                  search(x.title);
                  show([]);
                }}
              >
                <img src={art(x.cover)} alt="" />
                <span>
                  {x.title} {x.en && x.en !== x.title && "· " + x.en}
                  <small>
                    {formatLabel(x.format)} · {x.start?.slice(0, 4)} ·{" "}
                    {x.status}
                  </small>
                </span>
              </button>
            ))}
            {picked.mal_id && (
              <div className="choice">
                <img src={art(picked.cover)} alt="" />
                <span>
                  {[picked.writer, picked.genres, picked.status]
                    .filter(Boolean)
                    .join(" · ")}{" "}
                  <a href={"https://myanimelist.net/manga/" + picked.mal_id}>
                    MyAnimeList ↗
                  </a>
                </span>
              </div>
            )}
            {existing ? (
              <Link className="btn" href={"/manga/" + existing.id}>
                Seriyi oku
              </Link>
            ) : prior ? (
              <button
                type="button"
                className="btn"
                onClick={() => reveal(prior.p.id)}
              >
                Mevcut talebi gör
              </button>
            ) : (
              <>
                <select
                  key={picked.mal_id || "manual"}
                  name="format"
                  aria-label="İçerik tipi"
                  defaultValue={
                    formats.some((x) => x === formatLabel(picked.format))
                      ? formatLabel(picked.format)
                      : "Diğer"
                  }
                >
                  {formats.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
                <textarea
                  required
                  maxLength={1500}
                  name="note"
                  placeholder="Bu seriyi neden okumak istiyorsun?"
                />
                <button disabled={!!busy} className="btn">
                  Talep oluştur
                </button>
              </>
            )}
          </form>
        ) : (
          <Link href="/profil">Talep oluşturmak için oturum aç</Link>
        ))}
      {focus ? (
        <button onClick={() => select("")}>← Tüm talepler</button>
      ) : (
        <div className="requestFilters">
          <input
            placeholder="Manga veya kullanıcı ara"
            value={term}
            onChange={(e) => {
              filter(e.target.value);
              go(0);
            }}
          />
          <select
            aria-label="Tür"
            value={format}
            onChange={(e) => {
              type(e.target.value);
              go(0);
            }}
          >
            <option value="">Tüm türler</option>
            {formats.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <select
            aria-label="Sıralama"
            value={sort}
            onChange={(e) => {
              order(e.target.value);
              go(0);
            }}
          >
            <option value="Oy">En çok oy alanlar</option>
            <option value="Yeni">En yeni</option>
            <option value="Trend">Yükselişte · 7 gün</option>
            {stages.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
      )}
      <div className="requestGrid">
        {rows.slice(page * 12, page * 12 + 12).map(({ p, d, mine, total }) => {
          const avatar = s.people.find((x) => x.id === p.member)?.profile
            .avatar;
          return (
            <div className="petition" key={p.id} id={p.id}>
              <img alt="" src={art(d.cover)} loading="lazy" />
              <div>
                <small data-stage={d.stage}>
                  {d.format} · {d.stage}
                </small>
                <h3>{d.title}</h3>
                <p>{d.note}</p>
                {d.admin && <p>Yönetim · {d.admin}</p>}
                <small>
                  {avatar && (
                    <img width="22" height="22" alt="" src={art(avatar)} />
                  )}{" "}
                  @{p.username || "Üye"} ·{" "}
                  {new Date(p.created_at).toLocaleDateString("tr-TR")}
                </small>
                <div className="row">
                  <button
                    className="vote"
                    aria-pressed={mine}
                    disabled={!!busy}
                    onClick={async () => {
                      if (!s.user) return router.push("/profil");
                      lock(p.id);
                      try {
                        await send("activity", {
                          expectedMember: s.user.id,
                          kind: "vote",
                          subject: p.id,
                        });
                        change({ ...changes, [p.id]: !mine });
                      } catch {
                        notify("Oy kaydedilemedi.");
                      } finally {
                        lock("");
                      }
                    }}
                  >
                    <ChevronUp size={16} />
                    {total} · {mine ? "Geri çek" : "Oy ver"}
                  </button>
                  {s.user && (
                    <button
                      onClick={async () => {
                        const body = prompt("Şikâyet nedeni");
                        if (body)
                          try {
                            await send("activity", {
                              kind: "report",
                              subject: p.id,
                              body,
                            });
                            notify("İletildi.");
                          } catch {
                            notify("Gönderilemedi.");
                          }
                      }}
                    >
                      Bildir
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {!rows.length && (
        <p>{posts.length ? "Eşleşen talep yok." : "Henüz talep yok."}</p>
      )}
      {page > 0 && <button onClick={() => go(page - 1)}>← Önceki</button>}{" "}
      {rows.length > (page + 1) * 12 && (
        <button onClick={() => go(page + 1)}>Sonraki →</button>
      )}
    </section>
  );
}
