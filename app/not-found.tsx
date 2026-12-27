import Link from "next/link";
export default function Missing() {
  return (
    <main className="wrap">
      <h1>404 · Sayfa bulunamadı</h1>
      <Link className="btn" href="/">
        Ana sayfaya dön
      </Link>
    </main>
  );
}
