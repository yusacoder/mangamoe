import { freshSettings, identity, db, check } from "@/lib/server";
import { externalLinks } from "@/lib/content-engine/links";
import { pageList } from "@/lib/content-engine/panels";
import { download } from "@/lib/validate";
import { notFound } from "next/navigation";
import Link from "next/link";
import Strip from "./Strip";
export const metadata = {
  robots: { index: false, follow: false },
  title: "Bölüm oku · Manga Moe",
};
export default async function Panels({
  params,
}: {
  params: Promise<{ book: string; label: string }>;
}) {
  const { book, label } = await params;
  if (!/^[\w-]+$/.test(book) || !/^\d+(?:[.-]\d+)?$/.test(label)) notFound();
  const [cfg, actor] = await Promise.all([freshSettings(), identity()]);
  if (cfg.maintenance === "Evet" && !actor.owner)
    return <main className="wrap">Bakım sürüyor.</main>;
  if (cfg.members === "Evet" && !actor.user)
    return (
      <main className="wrap">
        <Link href="/profil">Okumak için oturum aç.</Link>
      </main>
    );
  const d = db();
  const [item, res] = await Promise.all([
    d
      .from("items")
      .select("data")
      .eq("id", book)
      .eq("kind", "manga")
      .lte("publish_at", new Date().toISOString())
      .maybeSingle(),
    d
      .from("moe_matches")
      .select("external,links,moe_sources!inner(name,enabled,publish)")
      .eq("book", book)
      .eq("decision", "yes")
      .eq("moe_sources.name", "Toontaku")
      .eq("moe_sources.enabled", true)
      .eq("moe_sources.publish", false)
      .not("links", "is", null),
  ]);
  if (item.error || res.error) throw Error("database");
  if (!item.data) notFound();
  const links = check(res)
    .flatMap((m) => externalLinks(m.external, m.links))
    .filter((l) => l.url.startsWith("https://toontaku.com/seri/"));
  const i = links.findIndex((l) => l.label === label);
  if (i < 0) notFound();
  const source = links[i].url;
  let urls: string[] = [];
  try {
    urls = pageList(
      (await download(new URL(source), false)).toString("utf8"),
      label,
    );
  } catch (e) {
    console.warn(
      "Panel listesi",
      book,
      label,
      e instanceof Error ? e.message.slice(0, 60) : "error",
    );
  }
  const path = (n: number) =>
    links[n] ? "/paneller/" + book + "/" + links[n].label : "";
  return (
    <Strip
      key={book + ":" + label}
      title={item.data.data.title}
      book={book}
      label={label}
      urls={urls}
      source={source}
      prev={path(i - 1)}
      next={path(i + 1)}
    />
  );
}
