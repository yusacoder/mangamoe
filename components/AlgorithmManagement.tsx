"use client";
import { useState, useEffect, useCallback } from "react";
import { RefreshCw, Flame, BarChart3, SlidersHorizontal } from "lucide-react";
import { send } from "@/lib/client-data";
import { fold, art, type Item } from "@/lib/model";
type Weights = {
  readers: number;
  complete: number;
  seconds: number;
  favorite: number;
  views: number;
  community: number;
};
type Config = {
  weights: Weights;
  trendHours: number;
  popularityDays: number;
  personalized: boolean;
};
type Stat = {
  readers: number;
  guestReaderDays: number;
  opened: number;
  completed: number;
  seconds: number;
  favorites: number;
  views: number;
  community: number;
};
type Snapshot = {
  settings: Config;
  trend: string[];
  popular: string[];
  stats: Record<string, Stat>;
};
const weights: [keyof Weights, string][] = [
  ["readers", "Benzersiz okuyucular"],
  ["complete", "Tamamlanan bölümler"],
  ["seconds", "Etkin okuma süresi"],
  ["favorite", "Favoriler"],
  ["views", "Benzersiz ziyaretler"],
  ["community", "Topluluk etkileşimleri"],
];
const metrics: [keyof Stat, string][] = [
  ["readers", "Benzersiz üyeler"],
  ["guestReaderDays", "Misafir okuyucu-gün"],
  ["opened", "Okunan bölümler"],
  ["completed", "Tamamlanan bölümler"],
  ["seconds", "Okuma süresi"],
  ["favorites", "Favoriler"],
  ["views", "Ziyaretler"],
  ["community", "Etkileşimler"],
];
function display(value: unknown, key: keyof Stat) {
  return typeof value !== "number" || !Number.isFinite(value)
    ? "—"
    : key === "seconds"
      ? Math.floor(value / 3600) +
        " sa " +
        Math.floor((value % 3600) / 60) +
        " dk"
      : value.toLocaleString("tr-TR");
}
export default function AlgorithmManagement({ items }: { items: Item[] }) {
  const [data, setData] = useState<Snapshot | null>(null),
    [config, setConfig] = useState<Config | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(0),
    [sort, setSort] = useState<keyof Stat>("readers");
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const r = await fetch("/api/algorithm/admin", {
        cache: "no-store",
        signal,
      });
      if (!r.ok)
        throw Error(
          r.status === 403
            ? "Bu işlem yalnızca doğrulanmış kurucuya açıktır."
            : "Algoritma verileri yüklenemedi.",
        );
      const x = (await r.json()) as Snapshot;
      if (
        !x.settings?.weights ||
        !x.stats ||
        !Array.isArray(x.trend) ||
        !Array.isArray(x.popular)
      )
        throw Error("İstatistik hizmeti hazır değil.");
      if (signal?.aborted) return false;
      setData(x);
      setConfig(x.settings);
      setError("");
      setPage(0);
      return true;
    } catch (e) {
      if (!signal?.aborted)
        setError(e instanceof Error ? e.message : "Veriler yüklenemedi.");
      return false;
    }
  }, []);
  useEffect(() => {
    const c = new AbortController();
    void load(c.signal);
    return () => c.abort();
  }, [load]);
  const names = new Map(
    items.filter((i) => i.kind === "manga").map((i) => [i.id, i]),
  );
  const total = config
    ? Object.values(config.weights).reduce((a, b) => a + b, 0)
    : 0;
  const rows = Object.entries(data?.stats || {})
    .filter(([id]) =>
      fold(names.get(id)?.data.title || id).includes(fold(query)),
    )
    .sort(([, a], [, b]) => (b[sort] ?? 0) - (a[sort] ?? 0));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!config || busy) return;
    if (
      total <= 0 ||
      Object.values(config.weights).some(
        (x) => !Number.isFinite(x) || x < 0 || x > 100,
      ) ||
      ![24, 48].includes(config.trendHours) ||
      !Number.isInteger(config.popularityDays) ||
      config.popularityDays < 7 ||
      config.popularityDays > 30
    ) {
      setError(
        "Ağırlıkların toplamı pozitif olmalı; zaman aralıklarını kontrol et.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await send("settings", { data: { algorithm: JSON.stringify(config) } });
      const refreshed = await load();
      setNotice(
        refreshed
          ? "Ayarlar kaydedildi."
          : "Ayarlar kaydedildi; güncel istatistikler yüklenemedi.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ayarlar kaydedilemedi.");
    } finally {
      setBusy(false);
    }
  }
  function rank(title: string, ids: string[], Icon: typeof Flame) {
    return (
      <section className="moe-admin-panel">
        <div className="moe-admin-panel-head">
          <h3>
            <Icon size={18} /> {title}
          </h3>
          <small>{ids.length} seri</small>
        </div>
        {ids.length ? (
          <ol className="moe-admin-rank">
            {ids.slice(0, 20).map((id, i) => (
              <li key={id}>
                <span>{i + 1}</span>
                {names.get(id)?.data.cover && (
                  <img src={art(names.get(id)?.data.cover)} alt="" />
                )}
                <strong>{names.get(id)?.data.title || id}</strong>
              </li>
            ))}
          </ol>
        ) : (
          <p>Henüz sıralamaya girecek gerçek etkileşim bulunmuyor.</p>
        )}
      </section>
    );
  }
  return (
    <div className="moe-admin-feature">
      <section className="moe-admin-panel">
        <div className="moe-admin-panel-head">
          <h3>İçerik performansı</h3>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setNotice("");
              void load();
            }}
          >
            <RefreshCw size={16} /> Yenile
          </button>
        </div>
        <p>
          Trend ve popülerlik ölçülen gerçek etkileşimlere dayanır. Kişisel
          okuma geçmişleri, kullanıcı kimlikleri ve IP adresleri gösterilmez.
        </p>
        {error && (
          <p role="alert" className="moe-admin-notice">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="moe-admin-notice">
            {notice}
          </p>
        )}
        {!data && !error && <p role="status">İstatistikler yükleniyor…</p>}
      </section>
      {data && (
        <>
          <div className="moe-admin-rank-grid">
            {rank(
              "Trend · " + data.settings.trendHours + " saat",
              data.trend,
              Flame,
            )}
            {rank(
              "Popüler · " + data.settings.popularityDays + " gün",
              data.popular,
              BarChart3,
            )}
          </div>
          <section className="moe-admin-panel">
            <h3>İçeriğe göre toplu ölçümler</h3>
            <p>
              Son {data.settings.popularityDays} gün. Benzersiz üyeler manga
              başına hesaplanır; misafir okuyucu-gün benzersiz kişi sayısı
              değildir.
            </p>
            <div className="moe-admin-toolbar">
              <input
                aria-label="İstatistiklerde manga ara"
                placeholder="Manga ara"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
              />
              <select
                aria-label="İstatistik sıralaması"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as keyof Stat);
                  setPage(0);
                }}
              >
                {metrics.map(([k, v]) => (
                  <option value={k} key={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            {rows.length ? (
              <div className="moe-admin-stat-list">
                {rows.slice(page * 12, (page + 1) * 12).map(([id, row]) => (
                  <div className="moe-admin-stat-record" key={id}>
                    <strong>{names.get(id)?.data.title || id}</strong>
                    <dl>
                      {metrics.map(([key, label]) => (
                        <div key={key}>
                          <dt>{label}</dt>
                          <dd>{display(row[key], key)}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>
            ) : (
              <p>Bu aralıkta kayıtlı ölçüm bulunmuyor.</p>
            )}
            <div className="moe-admin-pagination">
              <span>
                {rows.length} manga ·{" "}
                {Math.min(page + 1, Math.max(1, Math.ceil(rows.length / 12)))} /{" "}
                {Math.max(1, Math.ceil(rows.length / 12))}
              </span>
              <button
                type="button"
                disabled={!page}
                onClick={() => setPage((p) => p - 1)}
              >
                Önceki
              </button>
              <button
                type="button"
                disabled={(page + 1) * 12 >= rows.length}
                onClick={() => setPage((p) => p + 1)}
              >
                Sonraki
              </button>
            </div>
          </section>
        </>
      )}
      {config && (
        <form
          onSubmit={save}
          className="moe-admin-panel moe-admin-settings-form"
        >
          <div className="moe-admin-panel-head">
            <h3>
              <SlidersHorizontal size={18} /> Algoritma ayarları
            </h3>
            <small>Toplam: {total}</small>
          </div>
          <p>
            Her ağırlık 0–100 arasıdır. Toplamın 100 olması gerekmez; oranlar
            otomatik dengelenir. Sıfır, ölçütün etkisini kapatır.
          </p>
          <div className="moe-admin-formgrid">
            {weights.map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  required
                  value={config.weights[key]}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      weights: {
                        ...config.weights,
                        [key]: Number(e.target.value),
                      },
                    })
                  }
                />
              </label>
            ))}
            <label>
              Trend zaman aralığı
              <select
                value={config.trendHours}
                onChange={(e) =>
                  setConfig({ ...config, trendHours: Number(e.target.value) })
                }
              >
                <option value={24}>24 saat</option>
                <option value={48}>48 saat</option>
              </select>
            </label>
            <label>
              Popülerlik zaman aralığı (gün)
              <input
                type="number"
                min={7}
                max={30}
                required
                step={1}
                value={config.popularityDays}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    popularityDays: Number(e.target.value),
                  })
                }
              />
            </label>
            <label className="moe-admin-inline moe-admin-span">
              <input
                type="checkbox"
                checked={config.personalized}
                onChange={(e) =>
                  setConfig({ ...config, personalized: e.target.checked })
                }
              />{" "}
              Kişiselleştirilmiş önerileri etkinleştir
            </label>
          </div>
          <div className="moe-admin-toolbar">
            <button type="submit" className="btn" disabled={busy || total <= 0}>
              {busy ? "Kaydediliyor…" : "Ayarları kaydet"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => data && setConfig(structuredClone(data.settings))}
            >
              Değişiklikleri geri al
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
