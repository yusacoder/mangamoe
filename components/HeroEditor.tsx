"use client";
import { useState } from "react";
import { art, type Item } from "@/lib/model";
import {
  type HeroSlide,
  parseHeroSlides,
  normalizeHeroSlides,
} from "@/lib/hero";
import {
  ArrowDown,
  ArrowUp,
  Plus,
  Trash2,
  Monitor,
  Smartphone,
} from "lucide-react";

export default function HeroEditor({
  value,
  books,
  save,
  busy,
}: {
  value?: string;
  books: Item[];
  save: (data: string) => Promise<void>;
  busy: boolean;
}) {
  const [slides, setSlides] = useState<HeroSlide[]>(
    () =>
      parseHeroSlides(value) ??
      books
        .filter((b) => b.data.featured === "Evet")
        .sort((a, b) => Number(a.data.order || 0) - Number(b.data.order || 0))
        .map((b, i) => ({
          id: b.id,
          title: "",
          description: "",
          book: b.id,
          desktop: b.data.banner || b.data.cover || "",
          mobile: b.data.cover || "",
          desktopX: Number(b.data.desktopX || 50),
          desktopY: Number(b.data.desktopY || 50),
          mobileX: Number(b.data.mobileX || 50),
          mobileY: Number(b.data.mobileY || 50),
          duration: 7,
          enabled: true,
          order: i,
        })),
  );
  const [selected, select] = useState(0),
    [mobile, setMobile] = useState(false),
    [error, err] = useState("");
  const slide = slides[selected];
  const edit = (data: Partial<HeroSlide>) =>
    setSlides((old) =>
      old.map((s, i) => (i === selected ? { ...s, ...data } : s)),
    );
  const mode = mobile ? "mobile" : "desktop",
    book = books.find((b) => b.id === slide?.book);
  const image =
    slide?.[mode] ||
    (mobile ? slide?.desktop : slide?.mobile) ||
    book?.data.banner ||
    book?.data.cover;
  const move = (n: number) => {
    const next = selected + n;
    if (next < 0 || next >= slides.length) return;
    setSlides((old) => {
      const copy = [...old];
      [copy[selected], copy[next]] = [copy[next], copy[selected]];
      return copy.map((s, i) => ({ ...s, order: i }));
    });
    select(next);
  };
  return (
    <section className="moe-admin-panel">
      <div className="moe-admin-panel-head">
        <div>
          <h3>Hero Slider</h3>
          <p>
            Yayınlanan ana sayfa slaytlarını, cihazlara özel görselleri ve
            sürelerini yönet.
          </p>
        </div>
        <button
          type="button"
          disabled={slides.length >= 20}
          onClick={() => {
            select(slides.length);
            setSlides([
              ...slides,
              {
                id: crypto.randomUUID(),
                title: "",
                description: "",
                book: "",
                desktop: "",
                mobile: "",
                desktopX: 50,
                desktopY: 50,
                mobileX: 50,
                mobileY: 50,
                duration: 7,
                enabled: true,
                order: slides.length,
              },
            ]);
          }}
        >
          <Plus size={16} /> Slayt ekle
        </button>
      </div>
      <div className="moe-admin-tabs">
        {slides.map((s, i) => (
          <button
            type="button"
            className={i === selected ? "active" : ""}
            key={s.id}
            onClick={() => select(i)}
          >
            {i + 1}.{" "}
            {s.title ||
              books.find((b) => b.id === s.book)?.data.title ||
              "Yeni slayt"}{" "}
            {s.enabled ? "" : "(pasif)"}
          </button>
        ))}
      </div>
      {!slide ? (
        <p>
          Özel slayt bulunmuyor. Boş listeyi kaydedersen slider gösterilmez.
        </p>
      ) : (
        <>
          <div className="moe-admin-toolbar">
            <button
              type="button"
              onClick={() => move(-1)}
              disabled={selected === 0}
            >
              <ArrowUp size={16} /> Yukarı
            </button>
            <button
              type="button"
              onClick={() => move(1)}
              disabled={selected === slides.length - 1}
            >
              <ArrowDown size={16} /> Aşağı
            </button>
            <button
              type="button"
              onClick={() => {
                setSlides((old) =>
                  old
                    .filter((_, i) => i !== selected)
                    .map((s, i) => ({ ...s, order: i })),
                );
                select(Math.max(0, selected - 1));
              }}
            >
              <Trash2 size={16} /> Kaldır
            </button>
            <label className="moe-admin-inline">
              <input
                type="checkbox"
                checked={slide.enabled}
                onChange={(e) => edit({ enabled: e.target.checked })}
              />{" "}
              Aktif
            </label>
          </div>
          <div className="moe-admin-formgrid">
            <label>
              Yayındaki manga
              <select
                value={slide.book}
                onChange={(e) => edit({ book: e.target.value })}
              >
                <option value="">Bağımsız slayt</option>
                {books.map((b) => (
                  <option value={b.id} key={b.id}>
                    {b.data.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Slayt başlığı
              <input
                maxLength={160}
                value={slide.title}
                onChange={(e) => edit({ title: e.target.value })}
                placeholder={book?.data.title || "Duyuru başlığı"}
              />
            </label>
            <label className="moe-admin-span">
              Açıklama
              <textarea
                maxLength={1200}
                value={slide.description}
                onChange={(e) => edit({ description: e.target.value })}
                placeholder={book?.data.description || "Slayt açıklaması"}
              />
            </label>
            <label>
              Masaüstü görsel adresi
              <input
                value={slide.desktop}
                onChange={(e) => edit({ desktop: e.target.value })}
                placeholder="https://…"
              />
            </label>
            <label>
              Mobil görsel adresi
              <input
                value={slide.mobile}
                onChange={(e) => edit({ mobile: e.target.value })}
                placeholder="https://…"
              />
            </label>
            <label>
              Gösterim süresi (sn)
              <input
                type="number"
                min={3}
                max={30}
                value={slide.duration}
                onChange={(e) => edit({ duration: Number(e.target.value) })}
              />
            </label>
          </div>
          <div className="moe-admin-preview">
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
            <div
              className="moe-admin-hero-image"
              style={{
                aspectRatio: mobile ? "4/5" : "16/6",
                maxWidth: mobile ? 260 : undefined,
              }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  const r = e.currentTarget.getBoundingClientRect();
                  edit({
                    [mode + "X"]: Math.round(
                      100 *
                        Math.max(
                          0,
                          Math.min(1, (e.clientX - r.left) / r.width),
                        ),
                    ),
                    [mode + "Y"]: Math.round(
                      100 *
                        Math.max(
                          0,
                          Math.min(1, (e.clientY - r.top) / r.height),
                        ),
                    ),
                  });
                }
              }}
            >
              {image ? (
                <img
                  draggable={false}
                  alt=""
                  src={art(image)}
                  style={{
                    objectPosition:
                      slide[mobile ? "mobileX" : "desktopX"] +
                      "% " +
                      slide[mobile ? "mobileY" : "desktopY"] +
                      "%",
                  }}
                />
              ) : (
                <span>Görsel ekle</span>
              )}
              <div>{slide.title || book?.data.title}</div>
            </div>
            <label>
              Yatay odak: {slide[mobile ? "mobileX" : "desktopX"]}%
              <input
                type="range"
                min={0}
                max={100}
                value={slide[mobile ? "mobileX" : "desktopX"]}
                onChange={(e) => edit({ [mode + "X"]: Number(e.target.value) })}
              />
            </label>
            <label>
              Dikey odak: {slide[mobile ? "mobileY" : "desktopY"]}%
              <input
                type="range"
                min={0}
                max={100}
                value={slide[mobile ? "mobileY" : "desktopY"]}
                onChange={(e) => edit({ [mode + "Y"]: Number(e.target.value) })}
              />
            </label>
          </div>
        </>
      )}
      <p role="status">{error}</p>
      <button
        className="btn"
        disabled={busy}
        type="button"
        onClick={async () => {
          const parsed = normalizeHeroSlides(
            slides.map((s, i) => ({ ...s, order: i })),
          );
          if (!parsed) {
            err(
              "Bağımsız slayta başlık ve görsel ekle; süre 3–30 saniye olmalı.",
            );
            return;
          }
          err("");
          await save(JSON.stringify(parsed));
        }}
      >
        Slider ayarlarını kaydet
      </button>
    </section>
  );
}
