"use client";
import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2, UploadCloud } from "lucide-react";
import { send } from "@/lib/client";
import { art } from "@/lib/model";
import {
  PROFILE_IMAGES,
  cropRect,
  imageTypes,
  type ImageCrop,
  type ImageKind,
} from "@/lib/profile-media";
import styles from "./ProfileImageEditor.module.css";

export default function ProfileImageEditor({
  kind,
  current,
  config,
  onSaved,
}: {
  kind: ImageKind;
  current: string | undefined;
  config: { url: string; key: string };
  onSaved: () => void;
}) {
  const spec = PROFILE_IMAGES[kind],
    label = kind === "avatar" ? "Profil fotoğrafı" : "Profil bannerı";
  const input = useRef<HTMLInputElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    image = useRef<HTMLImageElement | null>(null),
    drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(
      null,
    ),
    xhr = useRef<XMLHttpRequest | null>(null);
  const [file, setFile] = useState<File | null>(null),
    [crop, setCrop] = useState<ImageCrop>({ zoom: 1, x: 50, y: 50 }),
    [loaded, setLoaded] = useState(false),
    [preview, setPreview] = useState(""),
    [status, setStatus] = useState(""),
    [percent, setPercent] = useState<number | null>(null);
  const busy = percent !== null;
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file),
      img = new Image();
    let mounted = true;
    img.onload = () => {
      if (mounted) {
        if (
          img.naturalWidth * img.naturalHeight > 30_000_000 ||
          img.naturalWidth > 10000 ||
          img.naturalHeight > 10000
        ) {
          setStatus("Görsel boyutları çok büyük.");
          return;
        }
        image.current = img;
        setLoaded(true);
      }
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
    if (!ctx) return;
    try {
      const r = cropRect(img.naturalWidth, img.naturalHeight, kind, crop);
      cn.width = spec.width;
      cn.height = spec.height;
      ctx.drawImage(
        img,
        r.left,
        r.top,
        r.width,
        r.height,
        0,
        0,
        cn.width,
        cn.height,
      );
      setPreview(cn.toDataURL("image/webp", 0.88));
    } catch {
      setStatus("Görsel kırpılamadı.");
    }
  }, [loaded, crop, kind, spec.width, spec.height]);
  useEffect(() => () => xhr.current?.abort(), []);
  const choose = (f?: File) => {
    if (!f || busy) return;
    if (!imageTypes.includes(f.type) || !f.size || f.size > spec.max) {
      setStatus(
        "JPEG, PNG veya WebP seç. Boyut sınırı: " +
          spec.max / 1024 / 1024 +
          " MB.",
      );
      return;
    }
    setLoaded(false);
    setPreview("");
    setStatus("");
    setCrop({ zoom: 1, x: 50, y: 50 });
    setFile(f);
  };
  const reset = () => {
    setFile(null);
    setLoaded(false);
    setPreview("");
    setCrop({ zoom: 1, x: 50, y: 50 });
    if (input.current) input.current.value = "";
  };
  async function upload() {
    if (!loaded || !canvas.current || busy) return;
    setPercent(0);
    setStatus("Görsel hazırlanıyor…");
    try {
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.current!.toBlob(
          (b) => (b ? resolve(b) : reject(Error())),
          "image/webp",
          0.88,
        ),
      );
      if (blob.size > spec.max || !imageTypes.includes(blob.type))
        throw Error();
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
      setPercent(96);
      setStatus("Görsel kaydediliyor…");
      // Browser crop is already baked into the prepared blob. The server
      // separately validates the bytes, dimensions and re-encodes safely.
      await send(
        "finish",
        { kind, uploadId: signed.uploadId, crop: { zoom: 1, x: 50, y: 50 } },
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
      setPercent(null);
    }
  }
  async function remove() {
    if (busy || !current) return;
    setPercent(0);
    try {
      await send("remove", { kind }, "profile-media");
      reset();
      setStatus("Görsel kaldırıldı.");
      onSaved();
    } catch {
      setStatus("Görsel kaldırılamadı.");
    } finally {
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
        {preview || current ? (
          <div
            className={kind === "avatar" ? styles.square : styles.wide}
            onPointerDown={(e) => {
              if (!loaded || busy) return;
              drag.current = {
                x: e.clientX,
                y: e.clientY,
                cx: crop.x,
                cy: crop.y,
              };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              const d = drag.current;
              setCrop((c) => ({
                ...c,
                x: Math.max(0, Math.min(100, d.cx - (e.clientX - d.x) * 0.3)),
                y: Math.max(0, Math.min(100, d.cy - (e.clientY - d.y) * 0.3)),
              }));
            }}
            onPointerUp={() => {
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
          >
            <img src={preview || art(current)} alt={label + " önizleme"} />
          </div>
        ) : (
          <div className={styles.placeholder}>
            <ImagePlus size={26} />
            Henüz görsel seçilmedi
          </div>
        )}
      </div>
      <canvas ref={canvas} hidden aria-hidden="true" />
      {loaded && (
        <div className={styles.crop}>
          <label>
            Yakınlaştırma ({crop.zoom.toFixed(1)}×)
            <input
              type="range"
              min="1"
              max="4"
              step=".1"
              value={crop.zoom}
              disabled={busy}
              onChange={(e) =>
                setCrop((c) => ({ ...c, zoom: +e.currentTarget.value }))
              }
            />
          </label>
          <label>
            Yatay konum
            <input
              type="range"
              min="0"
              max="100"
              value={crop.x}
              disabled={busy}
              onChange={(e) =>
                setCrop((c) => ({ ...c, x: +e.currentTarget.value }))
              }
            />
          </label>
          <label>
            Dikey konum
            <input
              type="range"
              min="0"
              max="100"
              value={crop.y}
              disabled={busy}
              onChange={(e) =>
                setCrop((c) => ({ ...c, y: +e.currentTarget.value }))
              }
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => setCrop({ zoom: 1, x: 50, y: 50 })}
          >
            Kırpmayı sıfırla
          </button>
          {kind === "banner" && preview && (
            <div className={styles.devices}>
              <div>
                <small>Masaüstü</small>
                <img src={preview} alt="Masaüstü banner önizleme" />
              </div>
              <div>
                <small>Mobil</small>
                <img src={preview} alt="Mobil banner önizleme" />
              </div>
            </div>
          )}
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
