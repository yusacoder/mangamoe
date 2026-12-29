"use client";
import { useState, useEffect } from "react";
import { send } from "@/lib/client-data";
import { type Item } from "@/lib/model";
import styles from "./ContentEngine.module.css";
type Dashboard = {
  scheduled: boolean;
  versions: number;
  sources: {
    id: string;
    name: string;
    enabled: boolean;
    publish: boolean;
    url: string;
    entries: number | null;
    duration_ms: number;
    checked: string;
  }[];
  matches: {
    book: string;
    source: string;
    title: string;
    external: string;
    meta: { writer?: string; year?: string };
    decision: string;
    score: number;
    reasons: string[];
    found: number | null;
    gaps: number[];
  }[];
  jobs: {
    id: string;
    source: string;
    state: string;
    task: string;
    result: string;
    attempts: number;
    updated: string;
  }[];
};
const states: Record<string, string> = {
  waiting: "Bekliyor",
  running: "Çalışıyor",
  done: "Tamamlandı",
  error: "Hata",
  cancelled: "İptal edildi",
};
function ChapterLinks({ row }: { row: Dashboard["matches"][number] }) {
  const [links, set] = useState<string[]>(),
    [failed, fail] = useState(false);
  if (!links)
    return (
      <button
        onClick={() =>
          send(
            "links",
            { source: row.source, external: row.external, book: row.book },
            "engine",
          )
            .then(set)
            .catch(() => fail(true))
        }
      >
        {failed ? "Tekrar dene" : "Bölüm bağlantıları"}
      </button>
    );
  return (
    <div style={{ maxHeight: 200, overflowY: "auto" }}>
      {links.length
        ? links.map((link) => (
            <p key={link}>
              <a href={link} rel="noreferrer" target="_blank">
                {link.split("/").at(-1)}
              </a>
            </p>
          ))
        : "Kaynak bağlantısı bulunamadı."}
    </div>
  );
}
export default function ContentEngine({ books }: { books: Item[] }) {
  const [data, set] = useState<Dashboard>(),
    [error, message] = useState(""),
    [tab, select] = useState("Kaynaklar"),
    [search, filter] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    let active = true;
    function load() {
      send("status", {}, "engine")
        .then((x) => {
          if (active) set(x);
        })
        .catch(() => {
          if (active) message("İçerik verileri alınamadı.");
        });
    }
    load();
    const id = setInterval(load, 15000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);
  async function act(op: string, body: object = {}) {
    lock(true);
    message("");
    try {
      set(await send(op, body, "engine"));
    } catch {
      message("İşlem kaydedilemedi. Kaynağı ve erişim ayarlarını kontrol et.");
    } finally {
      lock(false);
    }
  }
  if (!data)
    return <p role="status">{error || "İçerik verileri yükleniyor…"}</p>;
  const source = (id: string) => data.sources.find((s) => s.id === id)?.name;
  return (
    <section className={styles.center}>
      <div className={styles.row}>
        <div>
          <strong>
            {books.length} seri · {data.versions} çeviri sürümü
          </strong>
          <small>
            {data.scheduled
              ? "Günlük tarama yapılandırıldı"
              : "Zamanlayıcı anahtarı eksik"}
          </small>
        </div>
        <button disabled={busy} onClick={() => act("scan")}>
          Tüm mangaları tara
        </button>
      </div>
      <nav>
        {["Kaynaklar", "Eşleştirmeler", "İş kuyruğu"].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => select(t)}>
            {t}
          </button>
        ))}
      </nav>
      {error && <p role="alert">{error}</p>}
      {tab === "Kaynaklar" && (
        <>
          {data.sources.map((s) => (
            <div className={styles.row} key={s.id}>
              <div>
                <strong>{s.name}</strong>
                <small>
                  {s.publish ? "Yayın" : "Katalog"} · {s.entries ?? "—"} seri ·{" "}
                  {s.checked
                    ? new Date(s.checked).toLocaleString("tr-TR") +
                      " · " +
                      s.duration_ms +
                      " ms"
                    : "Henüz taranmadı"}
                </small>
                <small title={s.url}>{s.url}</small>
              </div>
              <button
                disabled={busy || !s.enabled}
                onClick={() => act("scan", { id: s.id })}
              >
                Tara
              </button>
              <button
                disabled={busy}
                onClick={() => act("toggle", { id: s.id, enabled: !s.enabled })}
              >
                {s.enabled ? "Duraklat" : "Sürdür"}
              </button>
            </div>
          ))}
          <details>
            <summary>Kaynak ekle</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                act("add", {
                  name: f.get("name"),
                  url: f.get("url"),
                  publish: f.has("publish"),
                  hosts: String(f.get("hosts"))
                    .split(",")
                    .map((x) => x.trim())
                    .filter(Boolean),
                });
              }}
            >
              <input required name="name" placeholder="Ekip adı" />
              <input
                required
                type="url"
                name="url"
                placeholder="HTTPS katalog veya manifest adresi"
              />
              <label>
                <input type="checkbox" name="publish" /> Yayın yetkisi olan
                partner
              </label>
              <input
                name="hosts"
                placeholder="İzinli görsel alan adları, virgülle ayır"
              />
              <button disabled={busy}>Ekle ve tara</button>
            </form>
          </details>
        </>
      )}
      {tab === "Eşleştirmeler" && (
        <>
          <input
            value={search}
            onChange={(e) => filter(e.target.value)}
            placeholder="Seri ara"
          />
          {data.matches.length === 0 && <p>Henüz eşleşme bulunmadı.</p>}
          {data.matches
            .filter((m) =>
              (m.title + " " + m.book)
                .toLocaleLowerCase("tr")
                .includes(search.toLocaleLowerCase("tr")),
            )
            .map((m) => {
              const book = books.find((b) => b.id === m.book);
              const change = (decision: string) =>
                act("decide", {
                  book: m.book,
                  source: m.source,
                  external: m.external,
                  decision,
                });
              return (
                <div
                  className={styles.row}
                  key={JSON.stringify([m.book, m.source, m.external])}
                >
                  <div>
                    <strong>
                      {book?.data.title || m.book} · {m.score}/100
                    </strong>
                    <small>
                      {source(m.source)} · {m.title} · {m.found ?? "?"} bölüm
                    </small>
                    <small>
                      {m.reasons.join(", ")} ·{" "}
                      {m.decision === "yes"
                        ? "Onaylandı"
                        : m.decision === "no"
                          ? "Reddedildi"
                          : "Aday"}
                    </small>
                    <details>
                      <summary>Karşılaştır</summary>
                      <p>
                        {book?.data.writer} {book?.data.year} /{" "}
                        {m.meta.writer || "Yazar bilinmiyor"} {m.meta.year}
                      </p>
                      <p>{book?.data.aliases}</p>
                      {m.external.startsWith("https://") && (
                        <a href={m.external} target="_blank" rel="noreferrer">
                          Kaynaktaki kaydı aç
                        </a>
                      )}
                      {Boolean(m.found) && <ChapterLinks row={m} />}
                      {!!m.gaps?.length && (
                        <p>
                          Listede eksik görünenler ·{" "}
                          {m.gaps.slice(0, 20).join(", ")}
                        </p>
                      )}
                    </details>
                  </div>
                  <button disabled={busy} onClick={() => change("yes")}>
                    Eşleştir
                  </button>
                  <button disabled={busy} onClick={() => change("no")}>
                    Reddet
                  </button>
                </div>
              );
            })}
        </>
      )}
      {tab === "İş kuyruğu" &&
        (data.jobs.length ? (
          data.jobs.map((j) => (
            <div className={styles.row} key={j.id}>
              <div>
                <strong>
                  {source(j.source)} ·{" "}
                  {j.task === "catalog" ? "Katalog" : "Bölüm"}
                </strong>
                <small>
                  {states[j.state]} · {j.attempts} deneme · {j.result} ·{" "}
                  {new Date(j.updated).toLocaleString("tr-TR")}
                </small>
              </div>
              {j.state === "error" && (
                <button
                  disabled={busy}
                  onClick={() => act("retry", { id: j.id })}
                >
                  Yeniden dene
                </button>
              )}
              {["waiting", "running"].includes(j.state) && (
                <button
                  disabled={busy}
                  onClick={() => act("cancel", { id: j.id })}
                >
                  İptal
                </button>
              )}
            </div>
          ))
        ) : (
          <p>Henüz işlem yok.</p>
        ))}
    </section>
  );
}
