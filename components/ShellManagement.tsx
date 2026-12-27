"use client";
import { useState, useEffect, useCallback } from "react";
import {
  ArrowDown,
  ArrowUp,
  Plus,
  Trash2,
  Monitor,
  Smartphone,
  Search,
  UserRound,
  Menu,
  Mail,
} from "lucide-react";
import {
  defaultShellConfig,
  normalizeShellConfig,
  visibleShellLinks,
  visibleShellSocials,
  validShellLogo,
  validShellSocial,
  validShellHref,
  type ShellConfig,
  type ShellLink,
  type ShellColumn,
  type ShellSocial,
  type ShellAudience,
} from "@/lib/shell";
const audienceLabels: Record<ShellAudience, string> = {
  all: "Herkes",
  guest: "Misafir",
  member: "Oturum açan",
  admin: "Yetkili",
};
function move<T>(items: T[], i: number, direction: number): T[] {
  if (i + direction < 0 || i + direction >= items.length) return items;
  const copy = [...items];
  [copy[i], copy[i + direction]] = [copy[i + direction], copy[i]];
  return copy;
}
const newLink = (): ShellLink => ({
  id: crypto.randomUUID(),
  label: "",
  href: "/",
  enabled: true,
  audience: "all",
});
function Order({
  index,
  length,
  change,
  remove,
  label,
}: {
  index: number;
  length: number;
  change: (by: number) => void;
  remove: () => void;
  label: string;
}) {
  return (
    <div className="moe-shell-order">
      <button
        type="button"
        aria-label={label + " yukarı"}
        disabled={index === 0}
        onClick={() => change(-1)}
      >
        <ArrowUp size={16} />
      </button>
      <button
        type="button"
        aria-label={label + " aşağı"}
        disabled={index === length - 1}
        onClick={() => change(1)}
      >
        <ArrowDown size={16} />
      </button>
      <button type="button" aria-label={label + " kaldır"} onClick={remove}>
        <Trash2 size={16} />
      </button>
    </div>
  );
}
function LinkEditor({
  list,
  setList,
  max,
  scope,
}: {
  list: ShellLink[];
  setList: (v: ShellLink[]) => void;
  max: number;
  scope: string;
}) {
  const edit = (i: number, v: Partial<ShellLink>) =>
    setList(list.map((x, j) => (i === j ? { ...x, ...v } : x)));
  return (
    <div className="moe-shell-editorlist">
      {list.map((x, i) => (
        <div className="moe-shell-linkedit" key={x.id}>
          <div className="moe-shell-linkhead">
            <span>
              {i + 1}. {x.label || "Yeni bağlantı"}
            </span>
            <Order
              label={scope + " " + (i + 1)}
              index={i}
              length={list.length}
              change={(by) => setList(move(list, i, by))}
              remove={() => setList(list.filter((_, j) => i !== j))}
            />
          </div>
          <div className="moe-admin-formgrid">
            <label>
              Bağlantı adı
              <input
                required
                maxLength={80}
                value={x.label}
                onChange={(e) => edit(i, { label: e.target.value })}
              />
            </label>
            <label>
              Sayfa yolu
              <input
                required
                maxLength={300}
                value={x.href}
                placeholder="/mangalar"
                onChange={(e) => {
                  const href = e.target.value;
                  edit(i, {
                    href,
                    ...(href === "/yonetim"
                      ? { audience: "admin" as const }
                      : {}),
                  });
                }}
                aria-invalid={!validShellHref(x.href)}
              />
              {!validShellHref(x.href) && (
                <small>
                  Yalnızca çalışan Manga Moe sayfa bağlantılarını kullan.
                </small>
              )}
            </label>
            <label>
              Görünürlük
              <select
                value={x.audience}
                onChange={(e) =>
                  edit(i, { audience: e.target.value as ShellAudience })
                }
              >
                {Object.entries(audienceLabels).map(([key, label]) => (
                  <option
                    key={key}
                    value={key}
                    disabled={x.href === "/yonetim" && key !== "admin"}
                  >
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="moe-admin-inline">
              <input
                type="checkbox"
                checked={x.enabled}
                onChange={(e) => edit(i, { enabled: e.target.checked })}
              />{" "}
              Aktif bağlantı
            </label>
          </div>
        </div>
      ))}
      <button
        type="button"
        disabled={list.length >= max}
        onClick={() => setList([...list, newLink()])}
      >
        <Plus size={16} /> Bağlantı ekle ({list.length}/{max})
      </button>
    </div>
  );
}
function Preview({
  config,
  mobile,
  setMobile,
}: {
  config: ShellConfig;
  mobile: boolean;
  setMobile: (v: boolean) => void;
}) {
  const [signedIn, setSignedIn] = useState(false);
  const showLinks = (links: ShellLink[]) =>
    visibleShellLinks(links, signedIn, false);
  return (
    <section className="moe-admin-panel">
      <div className="moe-admin-panel-head">
        <div>
          <h3>Canlı önizleme</h3>
          <p>
            Kaydetmeden önce logo, sıralama ve ziyaretçi görünümünü kontrol et.
          </p>
        </div>
        <div className="moe-admin-toolbar">
          <button
            type="button"
            className={!mobile ? "active" : ""}
            onClick={() => setMobile(false)}
          >
            <Monitor size={16} /> Masaüstü
          </button>
          <button
            type="button"
            className={mobile ? "active" : ""}
            onClick={() => setMobile(true)}
          >
            <Smartphone size={16} /> Mobil
          </button>
        </div>
      </div>
      <label className="moe-admin-inline">
        <input
          type="checkbox"
          checked={signedIn}
          onChange={(e) => setSignedIn(e.target.checked)}
        />{" "}
        Oturum açmış ziyaretçi
      </label>
      <div className={"moe-shell-preview" + (mobile ? " is-mobile" : "")}>
        <div className="moe-shell-navbar">
          <img
            src={
              validShellLogo(config.navbarLogo)
                ? config.navbarLogo
                : defaultShellConfig.navbarLogo
            }
            alt="MOE"
          />
          {!mobile ? (
            <div className="moe-shell-preview-nav">
              {showLinks(config.navLinks).map((x) => (
                <span key={x.id}>{x.label}</span>
              ))}
            </div>
          ) : (
            <span className="moe-shell-menu">
              <Menu size={16} />
            </span>
          )}
          <Search size={16} />
          <UserRound size={16} />
        </div>
        {mobile && (
          <div className="moe-shell-preview-mobilelinks">
            {showLinks(config.navLinks).map((x) => (
              <span key={x.id}>{x.label}</span>
            ))}
          </div>
        )}
        <div className="moe-shell-preview-content">Sayfa içeriği</div>
        <div className="moe-shell-footer">
          <div className="moe-shell-brand">
            <img
              src={
                validShellLogo(config.footerLogo)
                  ? config.footerLogo
                  : defaultShellConfig.footerLogo
              }
              alt="MOE"
            />
            <p>{config.brandDescription}</p>
            {visibleShellSocials(config.socials).map((x) => (
              <span key={x.id}>{x.label}</span>
            ))}
          </div>
          {config.footerColumns
            .filter((x) => x.enabled)
            .map((col) => (
              <div className="moe-shell-column" key={col.id}>
                <strong>{col.title}</strong>
                {showLinks(col.links).map((x) => (
                  <span key={x.id}>{x.label}</span>
                ))}
                {col.id === "support" && (
                  <span>
                    <Mail size={12} />
                    {config.supportEmail}
                  </span>
                )}
              </div>
            ))}
        </div>
      </div>
    </section>
  );
}
export default function ShellManagement() {
  const [config, setConfig] = useState<ShellConfig | null>(null),
    [saved, setSaved] = useState<ShellConfig | null>(null),
    [mobile, setMobile] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [section, setSection] = useState<"brand" | "menu" | "footer" | "social">(
      "brand",
    );
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const r = await fetch("/api/shell/settings", {
        cache: "no-store",
        signal,
      });
      if (!r.ok)
        throw Error(
          r.status === 403
            ? "Bu alan yalnızca doğrulanmış kurucuya açıktır."
            : "Ayarlar yüklenemedi.",
        );
      const result = await r.json();
      const data = normalizeShellConfig(result.config);
      if (!data) throw Error("Sunucu geçerli ayar döndürmedi.");
      if (!signal?.aborted) {
        setConfig(data);
        setSaved(data);
        setError("");
      }
    } catch (e) {
      if (!signal?.aborted)
        setError(e instanceof Error ? e.message : "Ayarlar yüklenemedi.");
    }
  }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    void load(ctrl.signal);
    return () => ctrl.abort();
  }, [load]);
  const update = (v: Partial<ShellConfig>) =>
    setConfig((old) => (old ? { ...old, ...v } : old));
  const editColumn = (i: number, v: Partial<ShellColumn>) =>
    setConfig((old) =>
      old
        ? {
            ...old,
            footerColumns: old.footerColumns.map((x, j) =>
              i === j ? { ...x, ...v } : x,
            ),
          }
        : old,
    );
  const editSocial = (i: number, v: Partial<ShellSocial>) =>
    setConfig((old) =>
      old
        ? {
            ...old,
            socials: old.socials.map((x, j) => (i === j ? { ...x, ...v } : x)),
          }
        : old,
    );
  async function save() {
    if (!config || busy) return;
    const data = normalizeShellConfig(config);
    if (!data) {
      setError(
        "Logo adresleri, marka açıklaması, destek e-postası ve tüm bağlantıları kontrol et. Etkin sosyal hesaplar doğrulanmış olmalı.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/shell/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        cache: "no-store",
      });
      if (!res.ok)
        throw Error(
          res.status === 403 ? "Yetki gerekli." : "Ayarlar kaydedilemedi.",
        );
      const r = await res.json(),
        next = normalizeShellConfig(r.config);
      if (!next)
        throw Error(
          "Ayarlar gönderildi ancak sunucu yanıtı doğrulanamadı; tekrar yükle.",
        );
      setConfig(next);
      setSaved(next);
      setNotice(
        "Navbar ve Footer ayarları kaydedildi. Bütün normal sayfalarda yeni ayarlar kullanılacak.",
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
          <h3>Merkezi Navbar ve Footer</h3>
          <button type="button" disabled={busy} onClick={() => void load()}>
            Yeniden yükle
          </button>
        </div>
        <p>
          Normal sayfalardaki ortak menüyü, logoları, alt bilgileri ve
          doğrulanmış sosyal hesapları düzenle.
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
        {!config && !error && <p role="status">Ayarlar yükleniyor…</p>}
      </section>
      {config && (
        <>
          <Preview config={config} mobile={mobile} setMobile={setMobile} />
          <section className="moe-admin-panel">
            <div className="moe-admin-tabs">
              {(
                [
                  ["brand", "Marka ve iletişim"],
                  ["menu", "Navbar menüsü"],
                  ["footer", "Footer kategorileri"],
                  ["social", "Sosyal hesaplar"],
                ] as const
              ).map(([k, v]) => (
                <button
                  type="button"
                  key={k}
                  className={section === k ? "active" : ""}
                  onClick={() => setSection(k)}
                >
                  {v}
                </button>
              ))}
            </div>
            {section === "brand" && (
              <div className="moe-admin-formgrid">
                <label>
                  Navbar logosu
                  <input
                    required
                    value={config.navbarLogo}
                    onChange={(e) => update({ navbarLogo: e.target.value })}
                    aria-invalid={!validShellLogo(config.navbarLogo)}
                    placeholder="/moe-logo.svg"
                  />
                </label>
                <label>
                  Footer logosu
                  <input
                    required
                    value={config.footerLogo}
                    onChange={(e) => update({ footerLogo: e.target.value })}
                    aria-invalid={!validShellLogo(config.footerLogo)}
                    placeholder="/moe-logo.svg"
                  />
                </label>
                <label className="moe-admin-span">
                  Marka açıklaması
                  <textarea
                    required
                    minLength={5}
                    maxLength={450}
                    value={config.brandDescription}
                    onChange={(e) =>
                      update({ brandDescription: e.target.value })
                    }
                  />
                </label>
                <label className="moe-admin-span">
                  Destek e-postası
                  <input
                    type="email"
                    required
                    maxLength={100}
                    value={config.supportEmail}
                    onChange={(e) => update({ supportEmail: e.target.value })}
                  />
                  <small>
                    Yalnızca @mangamoe.net adresi. Destek merkeziyle ortak
                    kullanılır.
                  </small>
                </label>
              </div>
            )}
            {section === "menu" && (
              <LinkEditor
                scope="Navbar bağlantısı"
                list={config.navLinks}
                max={12}
                setList={(navLinks) => update({ navLinks })}
              />
            )}
            {section === "footer" && (
              <div className="moe-shell-editorlist">
                {config.footerColumns.map((col, i) => (
                  <details key={col.id} className="moe-shell-columnedit">
                    <summary>
                      {i + 1}. {col.title || "Yeni kategori"}{" "}
                      {!col.enabled && "· Pasif"}
                    </summary>
                    <div className="moe-shell-linkhead">
                      <label className="moe-admin-inline">
                        <input
                          type="checkbox"
                          checked={col.enabled}
                          onChange={(e) =>
                            editColumn(i, { enabled: e.target.checked })
                          }
                        />{" "}
                        Aktif kategori
                      </label>
                      <Order
                        label={"Footer kategorisi " + (i + 1)}
                        index={i}
                        length={config.footerColumns.length}
                        change={(by) =>
                          update({
                            footerColumns: move(config.footerColumns, i, by),
                          })
                        }
                        remove={() =>
                          update({
                            footerColumns: config.footerColumns.filter(
                              (_, j) => i !== j,
                            ),
                          })
                        }
                      />
                    </div>
                    <label>
                      Kategori adı
                      <input
                        required
                        maxLength={60}
                        value={col.title}
                        onChange={(e) =>
                          editColumn(i, { title: e.target.value })
                        }
                      />
                    </label>
                    <LinkEditor
                      scope={col.title + " bağlantısı"}
                      list={col.links}
                      max={16}
                      setList={(links) => editColumn(i, { links })}
                    />
                  </details>
                ))}
                <button
                  type="button"
                  disabled={config.footerColumns.length >= 6}
                  onClick={() =>
                    update({
                      footerColumns: [
                        ...config.footerColumns,
                        {
                          id: crypto.randomUUID(),
                          title: "Yeni kategori",
                          enabled: true,
                          links: [],
                        },
                      ],
                    })
                  }
                >
                  <Plus size={16} /> Footer kategorisi ekle (
                  {config.footerColumns.length}/6)
                </button>
              </div>
            )}
            {section === "social" && (
              <div className="moe-shell-editorlist">
                <p>
                  Yalnızca Manga Moe’ya ait olduğunu kontrol ettiğin gerçek
                  sosyal medya profillerini doğrula. Etkin olmayan veya
                  doğrulanmayan hesaplar yayınlanmaz.
                </p>
                {config.socials.map((x, i) => (
                  <div className="moe-shell-linkedit" key={x.id}>
                    <div className="moe-shell-linkhead">
                      <span>{x.label || "Yeni hesap"}</span>
                      <Order
                        label={"Sosyal hesap " + (i + 1)}
                        index={i}
                        length={config.socials.length}
                        change={(by) =>
                          update({ socials: move(config.socials, i, by) })
                        }
                        remove={() =>
                          update({
                            socials: config.socials.filter((_, j) => i !== j),
                          })
                        }
                      />
                    </div>
                    <div className="moe-admin-formgrid">
                      <label>
                        Platform / hesap adı
                        <input
                          required
                          maxLength={60}
                          value={x.label}
                          onChange={(e) =>
                            editSocial(i, { label: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        HTTPS profil adresi
                        <input
                          required
                          maxLength={500}
                          value={x.href}
                          onChange={(e) =>
                            editSocial(i, {
                              href: e.target.value,
                              verified: false,
                              enabled: false,
                            })
                          }
                          aria-invalid={!!x.href && !validShellSocial(x.href)}
                        />
                      </label>
                      <label className="moe-admin-inline">
                        <input
                          type="checkbox"
                          checked={x.verified}
                          disabled={!validShellSocial(x.href)}
                          onChange={(e) =>
                            editSocial(i, {
                              verified: e.target.checked,
                              ...(!e.target.checked ? { enabled: false } : {}),
                            })
                          }
                        />{" "}
                        Hesabın Manga Moe’ya ait olduğunu doğruladım
                      </label>
                      <label className="moe-admin-inline">
                        <input
                          type="checkbox"
                          checked={x.enabled}
                          disabled={!x.verified}
                          onChange={(e) =>
                            editSocial(i, { enabled: e.target.checked })
                          }
                        />{" "}
                        Yayınla
                      </label>
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  disabled={config.socials.length >= 10}
                  onClick={() =>
                    update({
                      socials: [
                        ...config.socials,
                        {
                          id: crypto.randomUUID(),
                          label: "",
                          href: "",
                          enabled: false,
                          verified: false,
                        },
                      ],
                    })
                  }
                >
                  <Plus size={16} /> Sosyal hesap ekle ({config.socials.length}
                  /10)
                </button>
              </div>
            )}
            <div className="moe-admin-toolbar">
              <button
                type="button"
                disabled={busy}
                className="btn"
                onClick={() => void save()}
              >
                {busy ? "Kaydediliyor…" : "Ayarları kaydet"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => saved && setConfig(structuredClone(saved))}
              >
                Değişiklikleri geri al
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setConfig({
                    ...structuredClone(defaultShellConfig),
                    supportEmail: config.supportEmail,
                  });
                  setNotice(
                    "Varsayılan ayarlar önizlemeye alındı. Henüz yayınlanmadı.",
                  );
                }}
              >
                Varsayılanları önizle
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
