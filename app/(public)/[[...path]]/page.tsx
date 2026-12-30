import { notFound, redirect } from "next/navigation";
import { settings, content, loadState, identity, resolveProfileUsername } from "@/lib/server";
import { routes, link, art } from "@/lib/model";
import { adminData } from "@/lib/admin";
import Site from "@/components/Site";
import Article from "@/components/Article";
import PublicMaintenance from "@/components/PublicMaintenance";
import {makeShellSnapshot} from "@/lib/shell-state";
export const dynamic = "force-dynamic";
type Props = { searchParams:Promise<Record<string,string|string[]|undefined>>;params: Promise<{ path?: string[] }> };
export async function generateMetadata({ params }: Props) {
  const { path = [] } = await params,
    [cfg, items] = await Promise.all([
      settings(),
      path.length === 2 && ["manga", "haberler"].includes(path[0])
        ? content()
        : Promise.resolve([]),
    ]),
    item = items.find((i) => link(i) === "/" + path.join("/"));
  const title =
      (item?.data.seoTitle || item?.data.title || routes[path[0]] || "Manga") + " | Manga Moe",
    description =
      item?.data.seoDescription || item?.data.description ||
      cfg.description ||
      "Türkçe manga, manhwa ve manhua oku. Serileri keşfet, okuma listeni oluştur ve manga haberlerini takip et.";
  return {
    title: path.length ? title : cfg.title || "Manga Moe | Türkçe Manga Oku",
    description,
    alternates: { canonical: "/" + path.join("/") },
    openGraph: {
      title,
      description,
      images: [art(item?.data.cover || "/moe-logo.png")],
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
export default async function Page({ params,searchParams }: Props) {
  const { path = [] } = await params,
    [page = "", id = ""] = path;
  if (
    (!Object.hasOwn(routes, page) && page !== "manga") ||
    path.length >
      (["manga", "haberler", "profil"].includes(page) ? 2 : 1)
  )
    notFound();
  if (page === "yonetim" && !(await identity()).access.length) notFound();
  const s = await loadState(page, id),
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
      <PublicMaintenance snapshot={makeShellSnapshot(s)}/>
    );
  if (page === "profil" && id && !s.people.some(p => p.username === id)) {
    const canonical = await resolveProfileUsername(id);
    if(canonical && canonical !== id) {
      const query = new URLSearchParams();
      for(const [k,v] of Object.entries(await searchParams))
        for(const value of Array.isArray(v) ? v : v === undefined ? [] : [v]) query.append(k,value);
      redirect("/profil/" + encodeURIComponent(canonical) + (query.size ? "?" + query : ""));
    }
    notFound();
  }
  if ((page === "manga" || (page === "haberler" && id)) && !item) notFound();
  const legacy=page==="yonetim" && actor.owner && (await searchParams).araclar==="1";
  const admin = page === "yonetim" && actor.verified ? legacy ? await adminData() : {} : null;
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
