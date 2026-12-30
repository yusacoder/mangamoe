"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Heart, MessageCircle, MoreHorizontal, Pin, Star } from "lucide-react";
import { art, type Person } from "@/lib/model";
import styles from "./CommunityFeedback.module.css";
type Row = {
  id: string;
  member: string;
  person?: Person;
  body: string;
  stars?: number;
  parent?: string;
  root?: string;
  deleted: boolean;
  spoiler: boolean;
  pinned: boolean;
  created_at: string;
  updated_at: string;
  likes: number;
  replies: number;
  reacted: boolean;
};
type Result = {
  rows: Row[];
  more: boolean;
  summary?: {
    count: number;
    stars: number;
    five: number;
    four: number;
    three: number;
    two: number;
    one: number;
  };
  mine?: { stars: number; hidden: boolean };
  count?: number;
};
async function api(url: string, body?: object, signal?: AbortSignal) {
  const r = await fetch(
    url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store", signal },
  );
  if (!r.ok)
    throw Error(
      r.status === 429
        ? "Çok sık işlem yaptın. Biraz bekle."
        : "İşlem tamamlanamadı. Tekrar dene.",
    );
  return r.json();
}
function Avatar({ person, size = 36 }: { person?: Person; size?: number }) {
  return person?.profile.avatar ? (
    <img
      src={art(person.profile.avatar)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
    />
  ) : (
    <span className={styles.avatar}>
      {person?.username?.slice(0, 1).toUpperCase() || "?"}
    </span>
  );
}
function Composer({
  user,
  initial = "",
  initialSpoiler = false,
  placeholder,
  onSend,
  onCancel,
}: {
  user: Person;
  initial?: string;
  initialSpoiler?: boolean;
  placeholder: string;
  onSend: (body: string, spoiler: boolean, id: string) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [body, setBody] = useState(initial),
    [spoiler, setSpoiler] = useState(initialSpoiler),
    [busy, setBusy] = useState(false);
  const pending = useRef(false),
    id = useRef("");
  async function submit() {
    if (pending.current || !body.trim()) return;
    pending.current = true;
    setBusy(true);
    try {
      if (await onSend(body, spoiler, (id.current ||= crypto.randomUUID()))) {
        setBody("");
        setSpoiler(false);
        id.current = "";
      }
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }
  return (
    <form
      className={styles.composer}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className={styles.person}>
        <Avatar person={user} />
      </div>
      <div className={styles.composeFields}>
        <textarea
          aria-label={placeholder}
          placeholder={placeholder}
          value={body}
          required
          maxLength={2500}
          rows={2}
          onChange={(e) => {
            setBody(e.target.value);
            id.current = "";
          }}
          onKeyDown={(e) => {
            if (e.ctrlKey && e.key === "Enter") {
              e.preventDefault();
              void submit();
            }
          }}
        />
        <div className={styles.controls}>
          <label>
            <input
              type="checkbox"
              checked={spoiler}
              onChange={(e) => setSpoiler(e.target.checked)}
            />{" "}
            Spoiler
          </label>
          <small>{body.length}/2500</small>
          {onCancel && (
            <button type="button" onClick={onCancel}>
              İptal
            </button>
          )}
          <button className="btn" disabled={busy || !body.trim()}>
            {busy ? "Gönderiliyor…" : "Gönder"}
          </button>
        </div>
      </div>
    </form>
  );
}
export default function MangaDiscussion({
  book,
  user,
  canModerate,
}: {
  book: string;
  user?: Person | null;
  canModerate?: boolean;
}) {
  const [focus, setFocus] = useState<{ root: string; answer?: string } | null>(
    null,
  );
  useEffect(() => {
    const readHash=()=>{const p = location.hash.match(
      /^#yorum-([0-9a-f-]{36})(?:-([0-9a-f-]{36}))?$/,
    );
    setFocus(p?{root:p[1],answer:p[2]}:null);};
    readHash();window.addEventListener("hashchange",readHash);return()=>window.removeEventListener("hashchange",readHash);
  }, [book]);
  return (
    <Discussion
      key={book + ":" + (user?.id || "guest")}
      book={book}
      user={user}
      focus={focus}
      canModerate={canModerate}
    />
  );
}
function Discussion({
  book,
  user,
  root,
  focus,
  onPosted,
  canModerate,
}: {
  book: string;
  user?: Person | null;
  root?: string;
  focus?: { root: string; answer?: string } | null;
  onPosted?: () => void;
  canModerate?: boolean;
}) {
  const [data, setData] = useState<Result>({ rows: [], more: false }),
    [page, setPage] = useState(0),
    [sort, setSort] = useState("popular"),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [version, reload] = useState(0),
    [open, setOpen] = useState<Set<string>>(new Set()),
    [reply, setReply] = useState<string>(),
    [edit, setEdit] = useState<string>(),
    [expanded, setExpanded] = useState<Set<string>>(new Set()),
    [ratingBusy, setRatingBusy] = useState(false),
    [threadRefresh, setThreadRefresh] = useState<Record<string, number>>({});
  const refresh = useCallback(() => {
    setPage(0);
    reload((n) => n + 1);
  }, []);
  const focusId = root ? focus?.answer : focus?.root;
  const focused = useRef("");
  useEffect(() => {
    const controller = new AbortController();
    let live = true;
    setLoading(true);
    setError("");
    const q = new URLSearchParams({
      book,
      sort,
      page: String(page),
      ...(root ? { root } : {}),
      ...(focusId ? { focus: focusId } : {}),
    });
    api("/api/discussion?" + q, undefined, controller.signal)
      .then((x: Result) => {
        if (!live) return;
        setData((old) => ({
          ...x,
          rows:
            page === 0
              ? x.rows
              : [
                  ...old.rows,
                  ...x.rows.filter((r) => !old.rows.some((a) => a.id === r.id)),
                ],
        }));
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
      controller.abort();
    };
  }, [book, root, page, sort, version, focusId]);
  useEffect(() => {
    if (
      !root &&
      focus?.root &&
      focused.current !== focus.root &&
      data.rows.some((r) => r.id === focus.root)
    )
      setOpen((s) => new Set([...s, focus.root]));
    if (
      focusId &&
      focused.current !== focusId &&
      data.rows.some((r) => r.id === focusId)
    ) {
      focused.current = focusId;
      const el = document.getElementById("yorum-" + focusId);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [focus, root, focusId, data.rows]);
  async function act(action: string, extra: object, update = true) {
    setError("");
    try {
      await api("/api/discussion", {
        book,
        action,
        expectedMember: user?.id,
        ...extra,
      });
      if (update) refresh();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "İşlem tamamlanamadı.");
      return false;
    }
  }
  async function submit(
    body: string,
    spoiler: boolean,
    id: string,
    parent?: string,
  ) {
    const ok = await act(
      "save",
      { body, spoiler, id, parent },
      !parent || !!root,
    );
    if (ok) {
      if (parent && !root) {
        setThreadRefresh((t) => ({ ...t, [parent]: (t[parent] || 0) + 1 }));
        setData((d) => ({
          ...d,
          count: (d.count || 0) + 1,
          rows: d.rows.map((r) =>
            r.id === parent ? { ...r, replies: r.replies + 1 } : r,
          ),
        }));
      }
      setReply(undefined);
      onPosted?.();
    }
    return ok;
  }
  async function react(row: Row) {
    setData((d) => ({
      ...d,
      rows: d.rows.map((r) =>
        r.id === row.id
          ? { ...r, reacted: !r.reacted, likes: r.likes + (r.reacted ? -1 : 1) }
          : r,
      ),
    }));
    if (!(await act("react", { id: row.id, selected: !row.reacted }, false)))
      setData((d) => ({
        ...d,
        rows: d.rows.map((r) => (r.id === row.id ? row : r)),
      }));
  }
  function linkTo(row: Row) {
    return (
      location.origin +
      "/manga/" +
      book +
      "#yorum-" +
      (row.root ? row.root + "-" + row.id : row.id)
    );
  }
  function toggle(id: string) {
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  async function moderate(action: string, id: string) {
    try {
      await api("/api/community/admin", { action, id, kind: "discussion", expectedMember: user?.id });
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Yetkin bulunmuyor.");
    }
  }
  const summary = data.summary;
  return (
    <section
      className={root ? styles.replyList : styles.section}
      aria-label={root ? "Yanıtlar" : "Yorumlar ve Değerlendirmeler"}
    >
      {!root && (
        <>
          <header className={styles.header}>
            <h2>Yorumlar ve Değerlendirmeler ({data.count ?? 0})</h2>
            <label>
              Sırala{" "}
              <select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  setPage(0);
                }}
              >
                <option value="popular">En Popüler</option>
                <option value="newest">En Yeni</option>
                <option value="oldest">En Eski</option>
                <option value="replies">En Çok Yanıt Alan</option>
              </select>
            </label>
          </header>
          <div className={styles.summary}>
            <div>
              <strong>
                {summary?.count
                  ? Number(summary.stars).toLocaleString("tr-TR", {
                      maximumFractionDigits: 1,
                    })
                  : "—"}
                <small> / 5</small>
              </strong>
              <div>{summary?.count || 0} değerlendirme</div>
              <span className={styles.stars}>
                {"★".repeat(Math.round(Number(summary?.stars || 0)))}
                {"☆".repeat(5 - Math.round(Number(summary?.stars || 0)))}
              </span>
            </div>
            <div>
              {(["five", "four", "three", "two", "one"] as const).map(
                (k, i) => (
                  <div className={styles.bar} key={k}>
                    <span>{5 - i} ★</span>
                    <progress
                      max={Math.max(1, summary?.count || 0)}
                      value={summary?.[k] || 0}
                    />
                    <span>
                      {summary?.count
                        ? Math.round((summary[k] / summary.count) * 100)
                        : 0}
                      %
                    </span>
                  </div>
                ),
              )}
            </div>
          </div>
          {user && !data.mine?.hidden && (
            <div className={styles.rating}>
              <span>Puanın</span>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  aria-label={n + " yıldız"}
                  aria-pressed={data.mine?.stars === n}
                  disabled={ratingBusy}
                  onClick={async () => {
                    setRatingBusy(true);
                    await act("rate", { stars: n });
                    setRatingBusy(false);
                  }}
                >
                  <Star
                    size={24}
                    fill={
                      (data.mine?.stars || 0) >= n ? "currentColor" : "none"
                    }
                  />
                </button>
              ))}
              {!!data.mine?.stars && (
                <button disabled={ratingBusy} onClick={() => act("unrate", {})}>
                  Puanı kaldır
                </button>
              )}
            </div>
          )}
          {user ? (
            <Composer
              user={user}
              placeholder="Bu manga hakkında ne düşünüyorsun?"
              onSend={(b, s, id) => submit(b, s, id)}
            />
          ) : (
            <p>
              Yorum yapmak için <Link href="/profil">oturum aç.</Link>
            </p>
          )}
        </>
      )}
      {error && (
        <p className={styles.status} role="alert">
          {error} <button onClick={refresh}>Tekrar dene</button>
        </p>
      )}
      {loading && !data.rows.length ? (
        <p role="status">Yükleniyor…</p>
      ) : (
        !error &&
        !data.rows.length && (
          <p>{root ? "Henüz yanıt yok." : "Henüz yorum yok."}</p>
        )
      )}
      {data.rows.map((row) => (
        <article
          key={row.id}
          id={"yorum-" + row.id}
          className={styles.discussionCard}
          data-highlight={row.id === focusId}
        >
          {row.pinned && (
            <small className={styles.pinned}>
              <Pin size={14} /> Sabitlenmiş yorum
            </small>
          )}
          <div className={styles.person}>
            <Link
              prefetch={false}
              href={
                row.person
                  ? "/profil/" + encodeURIComponent(row.person.username)
                  : "#"
              }
            >
              <Avatar person={row.person} />
            </Link>
            <div>
              {row.person ? (
                <Link
                  href={"/profil/" + encodeURIComponent(row.person.username)}
                >
                  @{row.person.username}
                </Link>
              ) : (
                "Üye"
              )}
              {row.person?.role && row.person.role !== "Üye" && (
                <small> · {row.person.role}</small>
              )}
              {row.person?.profile.badge && (
                <small> · {row.person.profile.badge}</small>
              )}
              <time>
                {new Date(row.created_at).toLocaleString("tr-TR", {
                  dateStyle: "short",
                  timeStyle: "short",
                })}
                {row.updated_at !== row.created_at && !row.deleted
                  ? " · Düzenlendi"
                  : ""}
              </time>
            </div>
          </div>
          {!row.deleted && row.stars && (
            <span className={styles.stars} aria-label={row.stars + " yıldız"}>
              {"★".repeat(row.stars)}
              {"☆".repeat(5 - row.stars)}
            </span>
          )}
          {row.deleted ? (
            <p>Bu yorum silindi.</p>
          ) : edit === row.id && user ? (
            <Composer
              user={user}
              initial={row.body}
              initialSpoiler={row.spoiler}
              placeholder="Yorumunu düzenle"
              onCancel={() => setEdit(undefined)}
              onSend={async (body, spoiler) => {
                const ok = await act("edit", { id: row.id, body, spoiler });
                if (ok) setEdit(undefined);
                return ok;
              }}
            />
          ) : row.spoiler ? (
            <details>
              <summary>Bu yorum spoiler içeriyor. Spoiler&apos;ı göster</summary>
              <p>{row.body}</p>
            </details>
          ) : (
            <>
              <p className={expanded.has(row.id) ? "" : styles.clamped}>
                {row.body}
              </p>
              {row.body.length > 300 && (
                <button
                  className={styles.textButton}
                  onClick={() =>
                    setExpanded((s) => {
                      const n = new Set(s);
                      if (n.has(row.id)) n.delete(row.id);
                      else n.add(row.id);
                      return n;
                    })
                  }
                >
                  {expanded.has(row.id) ? "Daralt" : "Devamını oku"}
                </button>
              )}
            </>
          )}
          <div className={styles.discussionActions}>
            {!row.deleted && (
              <>
                <button
                  disabled={!user || row.member === user.id}
                  aria-pressed={row.reacted}
                  onClick={() => void react(row)}
                >
                  <Heart
                    size={17}
                    fill={row.reacted ? "currentColor" : "none"}
                  />{" "}
                  {row.likes}
                </button>
                <button
                  disabled={!user}
                  onClick={() => {
                    setReply(row.id);
                    if (!root) setOpen((s) => new Set([...s, row.id]));
                  }}
                >
                  <MessageCircle size={17} /> Yanıtla
                </button>
                <details className={styles.menu}>
                  <summary aria-label="Yorum işlemleri">
                    <MoreHorizontal size={19} />
                  </summary>
                  <div>
                    <button
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(linkTo(row));
                        } catch {
                          setError("Bağlantı kopyalanamadı.");
                        }
                      }}
                    >
                      Bağlantıyı kopyala
                    </button>
                    {user?.id === row.member ? (
                      <>
                        <button onClick={() => setEdit(row.id)}>Düzenle</button>
                        <button
                          onClick={() =>
                            confirm("Yorum silinsin mi?") &&
                            act("delete", { id: row.id })
                          }
                        >
                          Sil
                        </button>
                      </>
                    ) : (
                      user && (
                        <button
                          onClick={() => {
                            const reason = prompt("Şikayet nedeni");
                            if (reason)
                              void act("report", { id: row.id, reason });
                          }}
                        >
                          Şikayet et
                        </button>
                      )
                    )}
                    {user && canModerate && (
                      <>
                        <button onClick={() => moderate("hide", row.id)}>
                          Yorumu gizle
                        </button>
                        {!root && (
                          <button
                            onClick={() =>
                              moderate(row.pinned ? "unpin" : "pin", row.id)
                            }
                          >
                            {row.pinned ? "Sabitlemeyi kaldır" : "Sabitle"}
                          </button>
                        )}
                        <button
                          onClick={() =>
                            confirm("Yorum silinsin mi?") &&
                            moderate("delete", row.id)
                          }
                        >
                          Yorumu sil
                        </button>
                      </>
                    )}
                  </div>
                </details>
              </>
            )}
            {!root && (row.replies > 0 || open.has(row.id)) && (
              <button onClick={() => toggle(row.id)}>
                {open.has(row.id)
                  ? "Yanıtları gizle"
                  : row.replies + " yanıtı görüntüle"}
              </button>
            )}
          </div>
          {reply === row.id && user && (
            <Composer
              user={user}
              placeholder={
                "@" +
                (row.person?.username || "üye") +
                " kullanıcısına yanıt ver"
              }
              onSend={(b, s, id) => submit(b, s, id, row.id)}
              onCancel={() => setReply(undefined)}
            />
          )}
          {!root && open.has(row.id) && (
            <Discussion
              key={row.id + ":" + (threadRefresh[row.id] || 0)}
              book={book}
              user={user}
              root={row.id}
              canModerate={canModerate}
              focus={focus?.root === row.id ? focus : undefined}
              onPosted={() => {
                setData((d) => ({
                  ...d,
                  count: (d.count || 0) + 1,
                  rows: d.rows.map((r) =>
                    r.id === row.id ? { ...r, replies: r.replies + 1 } : r,
                  ),
                }));
              }}
            />
          )}
        </article>
      ))}
      {data.more && (
        <button disabled={loading} onClick={() => setPage((n) => n + 1)}>
          {root ? "Daha fazla yanıt göster" : "Daha fazla yorum göster"}
        </button>
      )}
    </section>
  );
}
