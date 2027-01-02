import { notFound, redirect } from "next/navigation";
import { settings, content, loadState, identity, resolveProfileUsername, publishedReaderAvailable } from "@/lib/server";
import { routes, link } from "@/lib/model";
import { adminData } from "@/lib/admin";
import Site from "@/components/Site";
import Article from "@/components/Article";
import PublicMaintenance from "@/components/PublicMaintenance";
import { pageSeo, structuredSeo, safeJsonLd, SITE_NAME, SITE_ORIGIN } from "@/lib/seo";
import {makeShellSnapshot} from "@/lib/shell-state";
export const dynamic = "force-dynamic";
type Props = { searchParams:Promise<Record<string,string|string[]|undefined>>;params: Promise<{ path?: string[] }> };
export async function generateMetadata({ params }: Props) {
  const { path = [] } = await params;
  const [cfg, items] = await Promise.all([
    settings(),
    path.length === 2 && ["manga","haberler"].includes(path[0]) ? content() : Promise.resolve([]),
  ]);
  const item=items.find(i=>link(i)==="/"+path.join("/"));
  const readable=item?.kind==="manga" ? await publishedReaderAvailable(item.id).catch(()=>false) : false;
  const seo=pageSeo({path,settings:cfg,item,readable,preview:process.env.VERCEL_ENV==="preview",label:routes[path[0]]});
  const image=seo.image||SITE_ORIGIN+"/moe-logo.png";
  return {
    title:seo.title,
    description:seo.description,
    alternates:{canonical:seo.canonical},
    openGraph:{ title:seo.title,description:seo.description,url:seo.canonical,siteName:SITE_NAME,locale:"tr_TR",images:[image] },
    twitter:{card:"summary_large_image" as const,title:seo.title,description:seo.description,images:[image]},
    robots:{ index:seo.index,follow:seo.index },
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
  const readable=!!item&&item.kind==="manga"&&(s.chapters.some(c=>c.book===item.id)||!!s.externalReaders?.some(r=>r.name==="Toontaku"&&r.links.length>0));
  const structured=structuredSeo({path,item,seo:pageSeo({path,settings:s.settings,item,readable,preview:process.env.VERCEL_ENV==="preview",label:routes[page]})});
  return (
    <>
    {structured&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(structured)}}/>}
    <Site key={path.join("/")} initial={s} page={page} id={id} admin={admin}>
      {page === "haberler" && item ? (
        <Article
          item={item}
          author={s.people.find((x) => x.id === item.author)}
        />
      ) : null}
    </Site>
    </>
  );
}
