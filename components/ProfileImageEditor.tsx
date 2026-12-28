"use client";
import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2, UploadCloud } from "lucide-react";
import { send } from "@/lib/client";
import { art } from "@/lib/model";
import {
  PROFILE_IMAGES,
  cropRect,
  boundCrop,
  defaultCrop,
  readCrops,
  MOBILE_BANNER,
  profileImageVariant,
  imageTypes,
  type ImageCrop,
  type ImageKind,
} from "@/lib/profile-media";
import styles from "./ProfileImageEditor.module.css";

export default function ProfileImageEditor({
  kind,
  current,
  savedCrop,
  config,
  onSaved,
}: {
  kind: ImageKind;
  current: string | undefined;
  savedCrop?: string;
  config: { url: string; key: string };
  onSaved: () => void;
}) {
  const spec = PROFILE_IMAGES[kind],
    label = kind === "avatar" ? "Profil fotoğrafı" : "Profil bannerı";
  const input = useRef<HTMLInputElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    image = useRef<HTMLImageElement | null>(null),
    pointers = useRef(new Map<number, { x: number; y: number }>()),
    gesture = useRef<{
      x: number;
      y: number;
      distance: number;
      crop: ImageCrop;
    } | null>(null),
    xhr = useRef<XMLHttpRequest | null>(null),
    saving = useRef(false);
  const [file, setFile] = useState<File | null>(null),
    [source, setSource] = useState<string | undefined>(undefined),
    [crop, setCrop] = useState<ImageCrop>(defaultCrop),
    [mobileCrop, setMobileCrop] = useState<ImageCrop>(defaultCrop),
    [device, setDevice] = useState<"desktop" | "mobile">("desktop"),
    [loaded, setLoaded] = useState(false),
    [status, setStatus] = useState(""),
    [percent, setPercent] = useState<number | null>(null);
  const busy = percent !== null,
    activeCrop = device === "mobile" ? mobileCrop : crop;
  const changeCrop = (fn: (old: ImageCrop) => ImageCrop) =>
    (device === "mobile" ? setMobileCrop : setCrop)((old) =>
      boundCrop(fn(old)),
    );
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file),
      img = new Image();
    let mounted = true;
    img.onload = () => {
      if (!mounted) return;
      if (
        img.naturalWidth * img.naturalHeight > 30_000_000 ||
        img.naturalWidth > 10000 ||
        img.naturalHeight > 10000 ||
        img.naturalWidth < 16 ||
        img.naturalHeight < 16
      ) {
        setStatus("Görsel boyutları desteklenmiyor.");
        return;
      }
      image.current = img;
      setLoaded(true);
    };
    img.onerror = () => {
      if (mounted) setStatus("Görsel açılamadı.");
    };
    img.src = url;
    return () => {
      mounted = false;
      URL.revokeObjectURL(url);
      image.current = null;
    };
  }, [file]);
  useEffect(() => {
    if (!loaded || !image.current || !canvas.current) return;
    const img = image.current,
      cn = canvas.current,
      ctx = cn.getContext("2d");
    const size = kind === "banner" && device === "mobile" ? "mobile" : kind;
    const shape = size === "mobile" ? MOBILE_BANNER : spec;
    // Only a small preview canvas is updated during local gestures. No
    // data URL, image reload, network request or lossy encoding per movement.
    cn.width = 640;
    cn.height = Math.round((640 * shape.height) / shape.width);
    if (!ctx) return;
    try {
      const rect = cropRect(
        img.naturalWidth,
        img.naturalHeight,
        size,
        activeCrop,
      );
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "#111216";
      ctx.fillRect(0, 0, cn.width, cn.height);
      ctx.drawImage(
        img,
        rect.left,
        rect.top,
        rect.width,
        rect.height,
        0,
        0,
        cn.width,
        cn.height,
      );
    } catch {
      setStatus("Görsel kırpılamadı.");
    }
  }, [loaded, activeCrop, kind, device, spec]);
  useEffect(() => () => xhr.current?.abort(), []);
  const choose = (f?: File, existing = false) => {
    if (!f || saving.current) return;
    if (!imageTypes.includes(f.type) || !f.size || f.size > spec.max) {
      setStatus(
        "JPEG, PNG veya WebP seç. Boyut sınırı: " +
          spec.max / 1024 / 1024 +
          " MB.",
      );
      return;
    }
    setLoaded(false);
    setSource(existing ? current : undefined);
    setStatus("");
    setDevice("desktop");
    const previous = existing
      ? readCrops(savedCrop)
      : { desktop: defaultCrop, mobile: defaultCrop };
    setCrop(previous.desktop);
    setMobileCrop(previous.mobile);
    setFile(f);
  };
  async function reedit() {
    const url = profileImageVariant(current, "source");
    if (!url || url === current || busy || saving.current) return;
    setStatus("Kaynak görsel hazırlanıyor…");
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw Error();
      const blob = await res.blob();
      choose(new File([blob], "kaynak.webp", { type: blob.type }), true);
    } catch {
      setStatus("Kaynak görsel açılamadı. Yeni dosya seçebilirsin.");
    }
  }
  const snapshot = () => {
    const values = [...pointers.current.values()];
    if (!values.length) {
      gesture.current = null;
      return;
    }
    const a = values[0],
      b = values[1];
    gesture.current = {
      x: b ? (a.x + b.x) / 2 : a.x,
      y: b ? (a.y + b.y) / 2 : a.y,
      distance: b ? Math.hypot(a.x - b.x, a.y - b.y) : 0,
      crop: activeCrop,
    };
  };
  const reset = () => {
    setFile(null);
    setSource(undefined);
    setLoaded(false);
    setCrop(defaultCrop);
    setMobileCrop(defaultCrop);
    setDevice("desktop");
    if (input.current) input.current.value = "";
  };
  async function upload() {
    if (!loaded || !file || saving.current) return;
    saving.current = true;
    setPercent(0);
    setStatus("Görsel hazırlanıyor…");
    try {
      // Upload the actual selected file once. Sharp validates bytes and
      // encodes the requested final resolution only once on the server.
      const blob = file;
      let uploadId: string | undefined;
      if (!source) {
        const signed = await send(
          "sign",
          { kind, bytes: blob.size, mime: blob.type },
          "profile-media",
        );
        if (!signed?.path || !signed?.token || !signed?.uploadId) throw Error();
        const dest = new URL(
          "/storage/v1/object/upload/sign/" +
            spec.bucket +
            "/" +
            String(signed.path).split("/").map(encodeURIComponent).join("/"),
          config.url,
        );
        dest.searchParams.set("token", signed.token);
        await new Promise<void>((resolve, reject) => {
          const r = new XMLHttpRequest();
          xhr.current = r;
          r.open("PUT", dest.href);
          r.setRequestHeader("apikey", config.key);
          r.setRequestHeader("x-upsert", "false");
          r.setRequestHeader("Content-Type", blob.type);
          r.upload.onprogress = (e) => {
            if (e.lengthComputable)
              setPercent(Math.round((e.loaded / e.total) * 90));
          };
          r.onload = () =>
            r.status >= 200 && r.status < 300 ? resolve() : reject(Error());
          r.onerror = () => reject(Error());
          r.onabort = () => reject(Error());
          r.send(blob);
        });
        uploadId = signed.uploadId;
      }
      setPercent(96);
      setStatus("Görsel kaydediliyor…");
      // The server applies both independently selected crops.
      await send(
        "finish",
        { kind, uploadId, source, crop, mobileCrop },
        "profile-media",
      );
      setPercent(100);
      reset();
      setStatus("Görsel kaydedildi.");
      onSaved();
    } catch {
      setStatus(
        "Görsel yüklenemedi. Mevcut görselin korunuyor; tekrar deneyebilirsin.",
      );
    } finally {
      xhr.current = null;
      saving.current = false;
      setPercent(null);
    }
  }
  async function remove() {
    if (saving.current || !current) return;
    saving.current = true;
    setPercent(0);
    try {
      await send("remove", { kind }, "profile-media");
      reset();
      setStatus("Görsel kaldırıldı.");
      onSaved();
    } catch {
      setStatus("Görsel kaldırılamadı.");
    } finally {
      saving.current = false;
      setPercent(null);
    }
  }
  return (
    <div className={styles.editor}>
      <div className={styles.heading}>
        <strong>{label}</strong>
        <span>JPEG, PNG, WebP • {spec.max / 1024 / 1024} MB</span>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label={label + " seç"}
        onChange={(e) => choose(e.target.files?.[0])}
        hidden
        disabled={busy}
      />
      <div
        className={styles.drop}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          choose(e.dataTransfer.files[0]);
        }}
      >
        <button
          type="button"
          className={styles.fileButton}
          onClick={() => input.current?.click()}
          disabled={busy}
        >
          <ImagePlus size={18} />{" "}
          {file ? file.name : "Dosya seç veya buraya bırak"}
        </button>
        {loaded || current ? (
          <div
            className={
              kind === "avatar"
                ? styles.square
                : device === "mobile"
                  ? styles.mobile
                  : styles.wide
            }
            onPointerDown={(e) => {
              if (!loaded || busy) return;
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              e.currentTarget.setPointerCapture(e.pointerId);
              snapshot();
            }}
            onPointerMove={(e) => {
              if (
                busy ||
                !pointers.current.has(e.pointerId) ||
                !gesture.current
              )
                return;
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              const [a, b] = [...pointers.current.values()],
                g = gesture.current;
              const x = b ? (a.x + b.x) / 2 : a.x,
                y = b ? (a.y + b.y) / 2 : a.y;
              const distance = b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
              const rect = e.currentTarget.getBoundingClientRect();
              changeCrop(() => ({
                zoom:
                  g.distance && distance
                    ? (g.crop.zoom * distance) / g.distance
                    : g.crop.zoom,
                x: g.crop.x - ((x - g.x) * 100) / Math.max(1, rect.width),
                y: g.crop.y - ((y - g.y) * 100) / Math.max(1, rect.height),
              }));
            }}
            onPointerUp={(e) => {
              pointers.current.delete(e.pointerId);
              snapshot();
            }}
            onPointerCancel={(e) => {
              pointers.current.delete(e.pointerId);
              snapshot();
            }}
            onLostPointerCapture={(e) => {
              pointers.current.delete(e.pointerId);
              snapshot();
            }}
          >
            {loaded ? (
              <canvas
                ref={canvas}
                role="img"
                aria-label={label + " önizleme"}
              />
            ) : (
              <img src={art(current)} alt={label + " önizleme"} />
            )}
          </div>
        ) : (
          <div className={styles.placeholder}>
            <ImagePlus size={26} />
            Henüz görsel seçilmedi
          </div>
        )}
        {!file &&
          current &&
          profileImageVariant(current, "source") !== current && (
            <button
              type="button"
              disabled={busy}
              className={styles.fileButton}
              onClick={reedit}
            >
              Mevcut görseli düzenle
            </button>
          )}
      </div>
      {loaded && (
        <div className={styles.crop}>
          {kind === "banner" && (
            <div className={styles.controls}>
              <button
                type="button"
                disabled={busy}
                aria-pressed={device === "desktop"}
                onClick={() => setDevice("desktop")}
              >
                Masaüstü önizleme
              </button>
              <button
                type="button"
                disabled={busy}
                aria-pressed={device === "mobile"}
                onClick={() => setDevice("mobile")}
              >
                Mobil önizleme
              </button>
            </div>
          )}
          <label>
            Yakınlaştırma ({activeCrop.zoom.toFixed(1)}×)
            <input
              type="range"
              min="1"
              max="4"
              step=".1"
              value={activeCrop.zoom}
              disabled={busy}
              onChange={(e) => {
                const value = Number(e.currentTarget.value);
                changeCrop((c) => ({ ...c, zoom: value }));
              }}
            />
          </label>
          <label>
            Yatay konum
            <input
              type="range"
              min="0"
              max="100"
              value={activeCrop.x}
              disabled={busy}
              onChange={(e) => {
                const value = Number(e.currentTarget.value);
                changeCrop((c) => ({ ...c, x: value }));
              }}
            />
          </label>
          <label>
            Dikey konum
            <input
              type="range"
              min="0"
              max="100"
              value={activeCrop.y}
              disabled={busy}
              onChange={(e) => {
                const value = Number(e.currentTarget.value);
                changeCrop((c) => ({ ...c, y: value }));
              }}
            />
          </label>
          <div className={styles.controls}>
            <button
              type="button"
              disabled={busy}
              aria-label="Sola taşı"
              onClick={() => changeCrop((c) => ({ ...c, x: c.x + 5 }))}
            >
              ←
            </button>
            <button
              type="button"
              disabled={busy}
              aria-label="Sağa taşı"
              onClick={() => changeCrop((c) => ({ ...c, x: c.x - 5 }))}
            >
              →
            </button>
            <button
              type="button"
              disabled={busy}
              aria-label="Yukarı taşı"
              onClick={() => changeCrop((c) => ({ ...c, y: c.y + 5 }))}
            >
              ↑
            </button>
            <button
              type="button"
              disabled={busy}
              aria-label="Aşağı taşı"
              onClick={() => changeCrop((c) => ({ ...c, y: c.y - 5 }))}
            >
              ↓
            </button>
            <button
              type="button"
              disabled={busy}
              aria-label="Uzaklaştır"
              onClick={() => changeCrop((c) => ({ ...c, zoom: c.zoom - 0.1 }))}
            >
              −
            </button>
            <button
              type="button"
              disabled={busy}
              aria-label="Yakınlaştır"
              onClick={() => changeCrop((c) => ({ ...c, zoom: c.zoom + 0.1 }))}
            >
              +
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => changeCrop((c) => ({ ...c, x: 50, y: 50 }))}
            >
              Ortala
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => changeCrop(() => defaultCrop)}
            >
              Kırpmayı sıfırla
            </button>
          </div>
        </div>
      )}
      {percent !== null && (
        <div className={styles.progress}>
          <progress max="100" value={percent} />
          <span>%{percent}</span>
          {percent > 0 && percent < 96 && (
            <button type="button" onClick={() => xhr.current?.abort()}>
              İptal
            </button>
          )}
        </div>
      )}
      <p className={styles.status} role="status">
        {status}
      </p>
      <div className={styles.actions}>
        <button type="button" disabled={!loaded || busy} onClick={upload}>
          <UploadCloud size={16} /> Görseli kaydet
        </button>
        {file && (
          <button type="button" disabled={busy} onClick={reset}>
            Vazgeç
          </button>
        )}
        {current && (
          <button type="button" disabled={busy} onClick={remove}>
            <Trash2 size={16} /> Kaldır
          </button>
        )}
      </div>
    </div>
  );
}
