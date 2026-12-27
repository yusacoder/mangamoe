"use client";
export default function Failed({ reset }: { reset: () => void }) {
  return (
    <main className="wrap">
      <h1>İçerik yüklenemedi</h1>
      <button className="btn" onClick={reset}>
        Tekrar dene
      </button>
    </main>
  );
}
