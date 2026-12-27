import { redirect } from "next/navigation";
import { read } from "@/lib/model";
import Link from "next/link";
import { notFound } from "next/navigation";
import { settings, content, loadState, panels, identity } from "@/lib/server";
import { routes, link, art } from "@/lib/model";
import { adminData } from "@/lib/admin";
import Site from "@/components/Site";
import Reader from "@/components/Reader";
import Article from "@/components/Article";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ path?: string[] }> };
export async function generateMetadata({ params }: Props) {
  const { path = [] } = await params,
    cfg = await settings(),
    item = (await content()).find((i) => link(i) === "/" + path.join("/"));
  const title =
      (item?.data.title || routes[path[0]] || "Manga") + " | Manga Moe",
    description =
      item?.data.description ||
      cfg.description ||
      "Türkçe manga, manhwa ve manhua oku. Serileri keşfet, okuma listeni oluştur ve manga haberlerini takip et.";
  return {
    title: path.length ? title : cfg.title || "Manga Moe | Türkçe Manga Oku",
    description,
    alternates: { canonical: "/" + path.join("/") },
    openGraph: {
      title,
      description,
      images: [art(item?.data.cover || "/ronin.webp")],
    },
    robots: {
      index:
        process.env.VERCEL_ENV !== "preview" &&
        [
          "",
          "mangalar",
          "manga",
          "haberler",
          "turler",
          "hakkimizda",
          "ekip",
        ].includes(path[0] || ""),
    },
  };
}
export default async function Page({ params }: Props) {
  const { path = [] } = await params,
    [page = "", id = "", cid = ""] = path;
  if (
    (!Object.hasOwn(routes, page) && !["manga", "oku"].includes(page)) ||
    path.length >
      (page === "oku"
        ? 3
        : ["manga", "haberler", "profil"].includes(page)
          ? 2
          : 1)
  )
    notFound();
  const s = await loadState(page, id, cid),
    item = s.items.find(
      (i) =>
        i.id === id && i.kind === (page === "haberler" ? "haber" : "manga"),
    ),
    actor = await identity();
  if (
    s.settings.maintenance === "Evet" &&
    !actor.owner &&
    !["profil", "yonetim"].includes(page)
  )
    return (
      <main className="wrap">
        <h1>Bakım sürüyor</h1>
        <Link href="/profil">Oturum aç</Link>
      </main>
    );
  if (
    ((["manga", "oku"].includes(page) || (page === "haberler" && id)) &&
      !item) ||
    (page === "profil" && id && !s.people.some((p) => p.username === id))
  )
    notFound();
  if (page === "oku" && item) {
    if (s.online && cid === id + "-1") {
      const first = s.chapters.find((c) => c.book === id && c.num === 1);
      if (first) redirect(read(id, first.id));
    }
    if (!s.chapters.some((c) => c.book === id && c.id === cid)) notFound();
    const images = await panels(id, cid);
    if (images.length)
      return (
        <Reader key={cid} state={s} book={item} cid={cid} pages={images} />
      );
  }
  const admin = page === "yonetim" && actor.verified ? await adminData() : null;
  return (
    <Site key={path.join("/")} initial={s} page={page} id={id} admin={admin}>
      {page === "haberler" && item ? (
        <Article
          item={item}
          author={s.people.find((x) => x.id === item.author)}
        />
      ) : null}
    </Site>
  );
}
