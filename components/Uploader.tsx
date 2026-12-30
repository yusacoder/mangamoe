"use client";
import { useRef, useState } from "react";
import { send, save, local } from "@/lib/client";
import { type Fields, type Item, art } from "@/lib/model";
import { Upload } from "tus-js-client";
import { ext, max, unpack, orderFiles } from "@/lib/archive";
import { localDate } from "@/lib/model";
type FileRow = {
  name: string;
  src: string;
  bytes: number;
  file?: File;
  url?: string;
  copy?: boolean;
  path?: string;
  error?: boolean;
  pct: number;
};
async function upload(file: File, onProgress: (n: number) => void) {
  const key = "tus:" + file.name + file.lastModified + file.size;
  let token = local<{
    endpoint: string;
    token: string;
    path: string;
    until: number;
  } | null>(key, null);
  if (!token || token.until < Date.now()) {
    token = {
      ...(await send("sign", {}, "media")),
      until: Date.now() + 6500000,
    };
    save(key, token);
  }
  const data = token!;
  await new Promise<void>((resolve, reject) => {
    const task = new Upload(file, {
      endpoint: data.endpoint,
      headers: { "x-signature": data.token },
      metadata: {
        bucketName: "moe-incoming",
        objectName: data.path,
        contentType: file.type,
        cacheControl: "3600",
      },
      chunkSize: 6 * 1024 ** 2,
      retryDelays: [0, 1500, 3000, 7000],
      removeFingerprintOnSuccess: true,
      fingerprint: async () => data.path,
      uploadDataDuringCreation: true,
      onError: reject,
      onProgress: (n, total) => onProgress(Math.round((n / total) * 95)),
      onSuccess: () => resolve(),
    });
    task
      .findPreviousUploads()
      .then((prev) => {
        if (prev.length) task.resumeFromPreviousUpload(prev[0]);
        task.start();
      })
      .catch(reject);
  });
  save(key, null);
  return send("finish", { path: data.path }, "media");
}
type Row = Record<string, unknown>;
export default function Uploader({
  items,
  rows,
  remove,
  commit,
  initial,
}: {
  initial?: { fields: Fields; files: string[]; sources: string[] };
  items: Item[];
  rows: Record<string, Row[]>;
  remove: (id: string) => Promise<void>;
  commit: (v: Fields, files: string[]) => Promise<void>;
}) {
  const [list, set] = useState<FileRow[]>(
      () =>
        initial?.files.map((path, i) => ({
          path,
          name: "Sayfa " + (i + 1),
          src: initial.sources[i],
          bytes: 0,
          pct: 100,
        })) || [],
    ),
    [preview, show] = useState<number | null>(null),
    [urls, input] = useState(""),
    [copy, setCopy] = useState(false),
    [busy, lock] = useState(false),
    [err, warn] = useState(""),
    [data, edit] = useState<Fields>(
      initial?.fields || {
        state: "Taslak",
        book: items[0]?.id || "",
      },
    );
  const drag = useRef(-1);
  const patch = (i: number, part: Partial<FileRow>) =>
    set((old) => old.map((v, j) => (j === i ? { ...v, ...part } : v)));
  async function add(files: File[], at = list.length, replace = false) {
    lock(true);
    warn("");
    try {
      const group: File[] = [];
      if (
        files.length > 500 ||
        files.reduce((total, f) => total + f.size, 0) > 600 * 1024 ** 2
      )
        throw Error();
      for (const f of files) {
        group.push(...(await unpack(f)));
        if (
          group.length > 500 ||
          group.reduce((t, x) => t + x.size, 0) > 600 * 1024 ** 2
        )
          throw Error();
      }
      if (
        !group.length ||
        list.length + group.length > 500 ||
        group.some((f) => f.size > max || !ext.test(f.name))
      )
        throw Error();
      const next = [...list];
      next.splice(
        at,
        replace ? 1 : 0,
        ...group.sort(orderFiles).map((file) => ({
          file,
          name: file.name,
          src: URL.createObjectURL(file),
          bytes: file.size,
          pct: 0,
        })),
      );
      set(next);
    } catch {
      warn("Dosya türü, arşiv yapısı veya boyut sınırı uygun değil.");
    } finally {
      lock(false);
    }
  }
  async function process() {
    lock(true);
    for (const [i, x] of list.entries())
      if (!x.path)
        try {
          const result = x.file
            ? await upload(x.file, (pct) => patch(i, { pct }))
            : await send(x.copy ? "import" : "link", { url: x.url }, "media");
          patch(i, { ...result, pct: 100, error: false });
        } catch {
          patch(i, { error: true });
        }
    lock(false);
  }
  async function stored(path: string) {
    const { signedUrl } = await send("preview", { path }, "media");
    return {
      name: path.startsWith("link:")
        ? "Harici · " + new URL(signedUrl).hostname
        : path.slice(0, 10),
      path,
      src: signedUrl,
      pct: 100,
      bytes: Number(rows.media?.find((x) => x.path === path)?.bytes || 0),
    };
  }
  const paths = list.map((x) => x.path).filter(Boolean) as string[],
    duplicate = paths.length !== new Set(paths).size;
  const numbers = list
    .map((x) => x.name.split(/[?#]/)[0].match(/(\d+)\.[a-z]+$/i)?.[1])
    .map(Number);
  const wrongOrder = numbers.some((n, i) => i > 0 && n <= numbers[i - 1]);
  const missing = numbers.some((n, i) => i > 0 && n > numbers[i - 1] + 1);
  const control = (k: string) => ({
    value: data[k] || "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      edit({ ...data, [k]: e.target.value }),
  });
  return (
    <fieldset disabled={busy} style={{ minWidth: 0, border: 0, padding: 0 }}>
      <div className="row">
        {rows.chapters?.map((c) => (
          <button
            key={String(c.id)}
            className="chip"
            onClick={async () => {
              try {
                set(
                  await Promise.all(
                    rows.pages
                      .filter((x) => x.chapter === c.id)
                      .sort((a, b) => Number(a.position) - Number(b.position))
                      .map((x) => stored(String(x.path))),
                  ),
                );
                edit({
                  book: String(c.book),
                  title: String(c.title),
                  num: String(c.num),
                  volume: String(c.volume),
                  date: c.publish_at ? localDate(String(c.publish_at)) : "",
                  state: !c.publish_at
                    ? "Taslak"
                    : new Date(String(c.publish_at)).getTime() > Date.now()
                      ? "Zamanlı"
                      : "Yayında",
                });
              } catch {
                warn("Bölüm yüklenemedi.");
              }
            }}
          >
            {String(c.book)} · {String(c.num)}
          </button>
        ))}
      </div>
      {rows.chapters
        ?.filter(
          (c) =>
            c.book === data.book &&
            data.num &&
            Number(c.num) === Number(data.num),
        )
        .map((c) => (
          <button
            type="button"
            key={String(c.id)}
            className="chip"
            onClick={() => remove(String(c.id))}
          >
            Seçili bölümü sil
          </button>
        ))}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            (missing || wrongOrder) &&
            !confirm(
              "Sayfa numaralarında boşluk veya sıra farkı var. Önizlemedeki sıra doğru mu?",
            )
          )
            return;
          lock(true);
          try {
            if (data.state === "Zamanlı" && Date.parse(data.date) <= Date.now())
              throw Error("Gelecekteki bir tarih seç.");
            if (data.state !== "Taslak")
              for (let i = 0; i < list.length; i += 6) {
                await Promise.all(
                  list.slice(i, i + 6).map(async (x, j) => {
                    const img = new Image();
                    img.src = x.src;
                    try {
                      await img.decode();
                    } catch {
                      throw Error(
                        i + j + 1 + ". sayfa açılamadı. Görseli yenile.",
                      );
                    }
                  }),
                );
              }
            if (
              !rows.chapters?.some(
                (c) => c.book === data.book && Number(c.num) === +data.num,
              ) ||
              confirm("Aynı numaralı bölümün sayfaları değiştirilsin mi?")
            )
              await commit(
                {
                  ...data,
                  date: data.date ? new Date(data.date).toISOString() : "",
                },
                paths,
              );
          } catch (e) {
            warn(e instanceof Error ? e.message : "Bölüm kaydedilemedi.");
          } finally {
            lock(false);
          }
        }}
      >
        <select required disabled={!!initial} {...control("book")}>
          <option value="">Seri seç</option>
          {items.map((x) => (
            <option key={x.id} value={x.id}>
              {x.data.title}
            </option>
          ))}
        </select>
        <input
          type="number"
          min="0"
          step=".01"
          required
          disabled={!!initial}
          placeholder="Bölüm numarası"
          {...control("num")}
        />
        <input placeholder="Cilt" {...control("volume")} />
        <input placeholder="Bölüm başlığı" {...control("title")} />
        <textarea
          placeholder="Bölüm açıklaması"
          maxLength={3000}
          value={data.description || ""}
          onChange={(e) => edit({ ...data, description: e.target.value })}
        />
        <label
          className="panel"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            add([...e.dataTransfer.files]);
          }}
        >
          Dosyaları veya ZIP arşivini buraya bırak
          <input
            type="file"
            multiple
            accept=".png,.jpg,.jpeg,.webp,.avif,.zip"
            onChange={(e) => add([...(e.target.files || [])])}
          />
        </label>
        <h3>Bağlantıdan sayfa ekle</h3>
        <select
          aria-label="Görsel kaynağı"
          value={copy ? "copy" : "direct"}
          onChange={(e) => setCopy(e.target.value === "copy")}
        >
          <option value="direct">Doğrudan bağlantı · 0 MB Storage</option>
          <option value="copy">Supabase Storage’a kopyala</option>
        </select>
        <small>
          {copy
            ? "Görseller doğrulanır ve özel depolama alanına kaydedilir."
            : "Yalnızca kalıcı, herkese açık görsel adreslerini kullan. Okuyucu kaynak siteye bağlanır. Kaynak silinirse sayfa açılmaz."}
        </small>
        <textarea
          placeholder="İzinli HTTPS görselleri · her satıra bir URL"
          value={urls}
          onChange={(e) => input(e.target.value)}
        />
        <button
          type="button"
          onClick={() => {
            set(
              [
                ...list,
                ...urls
                  .split(/\s+/)
                  .filter(Boolean)
                  .sort((a, b) =>
                    a
                      .split("?")[0]
                      .localeCompare(b.split("?")[0], "tr", { numeric: true }),
                  )
                  .map((url) => ({
                    name: (copy ? "Kopya · " : "Bağlantı · ") + url,
                    copy,
                    url,
                    src: "",
                    pct: 0,
                    bytes: 0,
                  })),
              ].slice(0, 500),
            );
            input("");
          }}
        >
          URL listesini ekle
        </button>
        {!!rows.media?.length && (
          <select
            value=""
            onChange={(e) =>
              stored(e.target.value)
                .then((x) => set([...list, x]))
                .catch(() => warn("Görsel açılamadı."))
            }
          >
            <option value="" disabled>
              Kayıtlı sayfalardan ekle
            </option>
            {rows.media?.map((m) => (
              <option key={String(m.path)} value={String(m.path)}>
                {m.source_url
                  ? "Bağlantı · " + new URL(String(m.source_url)).hostname
                  : String(m.path).slice(0, 12)}{" "}
                · {String(m.width)}×{String(m.height)}
              </option>
            ))}
          </select>
        )}
        {list.length > 0 && (
          <>
            <progress
              max={100}
              value={list.reduce((a, x) => a + x.pct, 0) / list.length}
            />
            <button type="button" onClick={() => show(-1)}>
              Mobil okuyucu önizlemesi
            </button>
          </>
        )}
        {preview !== null && (
          <div
            style={{
              width: preview === -1 ? 390 : "100%",
              maxWidth: "100%",
              maxHeight: "70dvh",
              overflow: "auto",
              margin: "auto",
            }}
          >
            <button
              type="button"
              style={{ position: "sticky", top: 0 }}
              onClick={() => show(null)}
            >
              Önizlemeyi kapat
            </button>
            {list.map((x, i) =>
              (preview === -1 || preview === i) && x.src ? (
                <img
                  key={i}
                  src={x.src}
                  loading="lazy"
                  style={{ display: "block", width: "100%", height: "auto" }}
                  alt={"Sayfa " + (i + 1)}
                />
              ) : null,
            )}
          </div>
        )}
        {list.map((x, i) => (
          <div
            key={i}
            className="entry"
            draggable
            onDragStart={() => (drag.current = i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (drag.current < 0) return;
              const a = [...list];
              a.splice(i, 0, a.splice(drag.current, 1)[0]);
              drag.current = -1;
              set(a);
            }}
          >
            {x.src && (
              <button
                type="button"
                aria-label={"Sayfa " + (i + 1)}
                onClick={() => show(i)}
              >
                <img loading="lazy" alt="" src={art(x.src)} />
              </button>
            )}
            <small style={{ overflowWrap: "anywhere" }}>
              {i + 1}. {x.name} ·{" "}
              {x.error
                ? "Başarısız · Kaynağı ve izinli alan adlarını kontrol edip tekrar dene"
                : x.pct + "%"}
            </small>
            <button
              type="button"
              disabled={i === 0}
              onClick={() => {
                const next = [...list];
                next.splice(i - 1, 0, next.splice(i, 1)[0]);
                set(next);
              }}
            >
              ↑
            </button>
            <label>
              Değiştir
              <input
                hidden
                type="file"
                onChange={(e) => add([...(e.target.files || [])], i, true)}
              />
            </label>
            <label>
              Araya ekle
              <input
                hidden
                multiple
                type="file"
                onChange={(e) => add([...(e.target.files || [])], i)}
              />
            </label>
            <button
              type="button"
              onClick={() => set(list.filter((_, j) => j !== i))}
            >
              ×
            </button>
          </div>
        ))}
        <p>
          {list.length} sayfa ·{" "}
          {(list.reduce((a, x) => a + x.bytes, 0) / 1048576).toFixed(1)} MB · %
          {Math.round(list.reduce((a, x) => a + x.pct, 0) / (list.length || 1))}
        </p>
        {wrongOrder && <small>Sayfa sırasını doğrula.</small>}
        {missing && <small>Numaralandırmada eksik sayfalar olabilir.</small>}
        {duplicate && <p>Aynı görsel iki kez kullanılmış.</p>}
        {err}
        <button className="chip" type="button" onClick={process}>
          {list.some((x) => x.error)
            ? "Başarısız yüklemeleri yeniden dene"
            : "Bağlantıları doğrula ve dosyaları yükle"}
        </button>
        <select {...control("state")}>
          <option>Taslak</option>
          <option>Zamanlı</option>
          <option>Yayında</option>
        </select>
        {data.state === "Zamanlı" && (
          <input type="datetime-local" required {...control("date")} />
        )}
        <button
          className="btn"
          disabled={duplicate || !paths.length || paths.length !== list.length}
        >
          Bölümü kaydet
        </button>
      </form>
    </fieldset>
  );
}
