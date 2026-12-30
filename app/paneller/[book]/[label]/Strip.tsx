"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import styles from "./strip.module.css";
function Panel({ url, n }: { url: string; n: number }) {
  const [failed, fail] = useState(false);
  if (failed)
    return (
      <button className="chip" onClick={() => fail(false)}>
        Sayfa {n} yüklenemedi · Tekrar dene
      </button>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img
      src={url}
      loading={n < 3 ? "eager" : "lazy"}
      alt={"Sayfa " + n}
      onError={() => fail(true)}
    />
  );
}
export default function Strip({
  title,
  book,
  label,
  urls,
  source,
  prev,
  next,
}: {
  title: string;
  book: string;
  label: string;
  urls: string[];
  source: string;
  prev: string;
  next: string;
}) {
  const [page, set] = useState(1);
  const key = "moe:panel:" + book + ":" + label;
  useEffect(() => {
    if (!urls.length) return;
    let saved = 1;
    try {
      saved = Number(localStorage.getItem(key));
    } catch {}
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>("[data-panel]"),
    );
    if (saved > 1 && nodes[saved - 1]) nodes[saved - 1].scrollIntoView();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            const n = Number((e.target as HTMLElement).dataset.panel);
            set(n);
            try {
              localStorage.setItem(key, String(n));
            } catch {}
          }
      },
      { rootMargin: "-20% 0px -65% 0px" },
    );
    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, [key, urls]);
  return (
    <main className={styles.reader}>
      <div className={styles.bar}>
        <Link prefetch={false} href={"/manga/" + book} aria-label="Seriye dön">
          <ArrowLeft />
        </Link>
        <div>
          <strong>{title}</strong>
          <small>Bölüm {label} · Toontaku</small>
        </div>
        {!!urls.length && (
          <select
            aria-label="Sayfaya git"
            value={page}
            onChange={(e) =>
              document.getElementById("p" + e.target.value)?.scrollIntoView()
            }
          >
            {urls.map((_, i) => (
              <option key={i} value={i + 1}>
                {i + 1} / {urls.length}
              </option>
            ))}
          </select>
        )}
      </div>
      {!urls.length && (
        <p>
          Bu bölümün tam sayfa listesi alınamadı.{" "}
          <button className="chip" onClick={() => location.reload()}>
            Yeniden dene
          </button>
        </p>
      )}
      {urls.map((url, i) => (
        <div id={"p" + (i + 1)} data-panel={i + 1} key={url}>
          <Panel n={i + 1} url={url} />
        </div>
      ))}
      <div className={styles.end}>
        {prev && (
          <Link prefetch={false} className="btn ghost" href={prev}>
            <ChevronLeft />
            Önceki bölüm
          </Link>
        )}
        {next && (
          <Link prefetch={false} className="btn" href={next}>
            Sonraki bölüm
            <ChevronRight />
          </Link>
        )}
        <a href={source} target="_blank" rel="noopener noreferrer">
          Kaynak · Toontaku
        </a>
      </div>
    </main>
  );
}
