"use client";
import { useState, useEffect, useCallback } from "react";
import { LifeBuoy, Plus, Trash2, ChevronDown, RefreshCw } from "lucide-react";
type Question = {
  question: string;
  answer: string;
  category: string;
  link?: string;
};
type Config = {
  enabled: boolean;
  name: string;
  intro: string;
  questions: Question[];
  links: { label: string; href: string }[];
};
type Unanswered = { category: string; count: number };
export default function SupportManagement() {
  const [config, setConfig] = useState<Config | null>(null),
    [saved, setSaved] = useState<Config | null>(null),
    [unanswered, setUnanswered] = useState<Unanswered[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [open, setOpen] = useState<number | null>(null);
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const r = await fetch("/api/support/settings", {
        cache: "no-store",
        signal,
      });
      if (!r.ok)
        throw Error(
          r.status === 403
            ? "Bu işlem yalnızca doğrulanmış kurucuya açıktır."
            : "Destek ayarları yüklenemedi.",
        );
      const d = (await r.json()) as {
        config: Config;
        unanswered: Unanswered[];
      };
      if (
        !d.config ||
        !Array.isArray(d.config.questions) ||
        !Array.isArray(d.config.links) ||
        !Array.isArray(d.unanswered)
      )
        throw Error("Destek hizmeti hazır değil.");
      if (signal?.aborted) return false;
      setConfig(d.config);
      setSaved(d.config);
      setUnanswered(d.unanswered);
      setError("");
      return true;
    } catch (e) {
      if (!signal?.aborted)
        setError(
          e instanceof Error ? e.message : "Destek ayarları yüklenemedi.",
        );
      return false;
    }
  }, []);
  useEffect(() => {
    const c = new AbortController();
    void load(c.signal);
    return () => c.abort();
  }, [load]);
  const patch = (v: Partial<Config>) =>
    setConfig((old) => (old ? { ...old, ...v } : old));
  const edit = (i: number, v: Partial<Question>) =>
    setConfig((old) =>
      old
        ? {
            ...old,
            questions: old.questions.map((q, j) =>
              j === i ? { ...q, ...v } : q,
            ),
          }
        : old,
    );
  const categories = [
    ...new Set(config?.questions.map((q) => q.category.trim()).filter(Boolean)),
  ];
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!config || busy) return;
    const invalid = config.questions.findIndex(
      (q) =>
        q.question.trim().length < 3 ||
        q.answer.trim().length < 3 ||
        q.category.trim().length < 2,
    );
    if (invalid >= 0) {
      setOpen(invalid);
      setError(
        "Soru " +
          (invalid + 1) +
          " için soru, cevap ve kategori alanlarını tamamla.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fetch("/api/support/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
        cache: "no-store",
      });
      if (!r.ok)
        throw Error(
          r.status === 403
            ? "Bu işlem yalnızca doğrulanmış kurucuya açıktır."
            : "Ayarlar kaydedilemedi. Soru, cevap, kategori ve bağlantıları kontrol et.",
        );
      const refreshed = await load();
      setNotice(
        refreshed
          ? "Destek botu ayarları kaydedildi."
          : "Ayarlar kaydedildi; güncel veriler yüklenemedi.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ayarlar kaydedilemedi.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="moe-admin-feature">
      <section className="moe-admin-panel">
        <div className="moe-admin-panel-head">
          <h3>
            <LifeBuoy size={18} /> MOE Destek Yönetimi
          </h3>
          <button disabled={busy} type="button" onClick={() => void load()}>
            <RefreshCw size={16} /> Yenile
          </button>
        </div>
        <p>
          Ücretli yapay zekâ API’si kullanılmaz. Yalnızca gerçekten mevcut site
          işlevlerini tanımla ve güvenli destek bağlantılarını ekle.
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
        {!config && !error && <p role="status">Destek ayarları yükleniyor…</p>}
      </section>
      {config && (
        <form
          className="moe-admin-panel moe-admin-settings-form"
          onSubmit={save}
        >
          <h3>Bot kimliği</h3>
          <div className="moe-admin-formgrid">
            <label className="moe-admin-inline">
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => patch({ enabled: e.target.checked })}
              />{" "}
              Destek botu aktif
            </label>
            <label>
              Bot adı
              <input
                required
                minLength={2}
                maxLength={40}
                value={config.name}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <label className="moe-admin-span">
              Karşılama mesajı
              <textarea
                required
                minLength={10}
                maxLength={450}
                value={config.intro}
                onChange={(e) => patch({ intro: e.target.value })}
              />
            </label>
          </div>
          <div className="moe-admin-panel-head">
            <div>
              <h3>Hızlı sorular ve bilgi kategorileri</h3>
              <p>
                Yeni kategori adını doğrudan yazabilirsin.{" "}
                {config.questions.length}/40 soru.
              </p>
            </div>
            <button
              type="button"
              disabled={config.questions.length >= 40}
              onClick={() => {
                setOpen(config.questions.length);
                patch({
                  questions: [
                    ...config.questions,
                    { question: "", answer: "", category: "Genel", link: "" },
                  ],
                });
              }}
            >
              <Plus size={16} /> Soru ekle
            </button>
          </div>
          <datalist id="moe-support-categories">
            {categories.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
          {!config.questions.length && <p>Henüz hızlı soru eklenmemiş.</p>}
          {config.questions.map((q, i) => (
            <section className="moe-admin-support-question" key={i}>
              <div className="moe-admin-support-row">
                <button
                  className="moe-admin-question-toggle"
                  type="button"
                  aria-expanded={open === i}
                  onClick={() => setOpen(open === i ? null : i)}
                >
                  <span>
                    <strong>{q.question || "Yeni soru"}</strong>
                    <small>{q.category || "Kategori belirtilmedi"}</small>
                  </span>
                  <ChevronDown size={17} />
                </button>
                <button
                  type="button"
                  aria-label={"Soruyu kaldır " + (i + 1)}
                  onClick={() => {
                    patch({
                      questions: config.questions.filter((_, j) => i !== j),
                    });
                    setOpen(null);
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
              {open === i && (
                <div className="moe-admin-formgrid">
                  <label className="moe-admin-span">
                    Soru
                    <input
                      required
                      minLength={3}
                      maxLength={180}
                      value={q.question}
                      onChange={(e) => edit(i, { question: e.target.value })}
                    />
                  </label>
                  <label>
                    Kategori
                    <input
                      list="moe-support-categories"
                      required
                      minLength={2}
                      maxLength={50}
                      value={q.category}
                      onChange={(e) => edit(i, { category: e.target.value })}
                    />
                  </label>
                  <label>
                    İlgili sayfa (isteğe bağlı)
                    <input
                      maxLength={200}
                      value={q.link || ""}
                      onChange={(e) => edit(i, { link: e.target.value })}
                      placeholder="/profil"
                    />
                  </label>
                  <label className="moe-admin-span">
                    Yanıt
                    <textarea
                      required
                      minLength={3}
                      maxLength={1200}
                      value={q.answer}
                      onChange={(e) => edit(i, { answer: e.target.value })}
                    />
                  </label>
                </div>
              )}
            </section>
          ))}
          <div className="moe-admin-panel-head">
            <div>
              <h3>Destek bağlantıları</h3>
              <p>
                Yalnızca Manga Moe sayfa yolları veya mailto:destek@mangamoe.net
                kabul edilir.
              </p>
            </div>
            <button
              type="button"
              disabled={config.links.length >= 12}
              onClick={() =>
                patch({ links: [...config.links, { label: "", href: "" }] })
              }
            >
              <Plus size={16} /> Bağlantı ekle
            </button>
          </div>
          {config.links.map((x, i) => (
            <div key={i} className="moe-admin-link-row">
              <label>
                Etiket
                <input
                  required
                  minLength={2}
                  maxLength={60}
                  value={x.label}
                  onChange={(e) =>
                    patch({
                      links: config.links.map((l, j) =>
                        i === j ? { ...l, label: e.target.value } : l,
                      ),
                    })
                  }
                />
              </label>
              <label>
                Adres
                <input
                  required
                  maxLength={200}
                  value={x.href}
                  placeholder="/iletisim"
                  onChange={(e) =>
                    patch({
                      links: config.links.map((l, j) =>
                        i === j ? { ...l, href: e.target.value } : l,
                      ),
                    })
                  }
                />
              </label>
              <button
                type="button"
                aria-label={"Bağlantıyı kaldır " + (i + 1)}
                onClick={() =>
                  patch({ links: config.links.filter((_, j) => i !== j) })
                }
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          <div className="moe-admin-toolbar">
            <button type="submit" disabled={busy} className="btn">
              {busy ? "Kaydediliyor…" : "Değişiklikleri kaydet"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (saved) setConfig(structuredClone(saved));
                setOpen(null);
              }}
            >
              Değişiklikleri geri al
            </button>
          </div>
        </form>
      )}
      {config && (
        <section className="moe-admin-panel">
          <h3>Cevap bulunamayan sorular</h3>
          <p>
            Gizlilik için ham mesajlar, hesap bilgileri ve IP adresleri
            kaydedilmez. Yalnızca toplu kategori sayıları görüntülenir.
          </p>
          {unanswered.length ? (
            <dl className="moe-admin-unanswered">
              {unanswered.map((x) => (
                <div key={x.category}>
                  <dt>{x.category}</dt>
                  <dd>
                    {typeof x.count === "number"
                      ? x.count.toLocaleString("tr-TR")
                      : "—"}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p>Henüz cevap bulunamayan soru kaydı yok.</p>
          )}
        </section>
      )}
    </div>
  );
}
