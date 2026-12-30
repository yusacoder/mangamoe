import { freshSettings, identity, db, check, publicReaderConfig } from "@/lib/server";
import { externalLinks } from "@/lib/content-engine/links";
import { pageList } from "@/lib/content-engine/panels";
import { download } from "@/lib/validate";
import { notFound } from "next/navigation";
import Link from "next/link";
import Strip from "./Strip";
import {signPanelProgress} from "@/lib/panel-progress-ticket";
import {readerPageIdentity} from "@/lib/reader-discussion-ticket";
export const metadata = {
  robots: { index: false, follow: false },
  title: "Bölüm oku · Manga Moe",
};
export default async function Panels({
  params,searchParams,
}: {
  params: Promise<{ book: string; label: string }>;
  searchParams:Promise<{restart?:string}>;
}) {
  const { book, label } = await params;
  if (!/^[\w-]+$/.test(book) || !/^\d+(?:[.-]\d+)?$/.test(label) || label.length>32) notFound();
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
  const member=actor.user?.id;
  let ticket:string|undefined,savedPage:number|undefined,savedTime:number|undefined,cutoff=0;
  if(member&&urls.length){
    const [history,deleted]=await Promise.all([
      d.from("panel_reading_progress").select("page,event_ms").eq("member",member).eq("book",book).eq("label",label).eq("link",source).maybeSingle(),
      d.from("reading_cutoff").select("deleted_at").eq("member",member).eq("book",book).maybeSingle()
    ]);
    if(history.error||deleted.error)throw Error("database");
    savedPage=history.data?.page;savedTime=history.data?.event_ms;cutoff=deleted.data?.deleted_at||0;
    ticket=signPanelProgress({member,book,label,link:source,total:urls.length,nextLabel:links[i+1]?.label??null,nextLink:links[i+1]?.url??null});
  }
  return (
    <Strip
      key={book + ":" + label}
      title={item.data.data.title}
      book={book}
      label={label}
      urls={urls}
      prev={path(i - 1)}
      next={path(i + 1)}
      member={member} user={actor.user?{id:actor.user.id,username:actor.user.username,role:actor.user.role,profile:actor.user.profile,duties:actor.user.duties}:undefined}
      pageIdentities={urls.map((url,index)=>readerPageIdentity({member,book,kind:"external",ref:label,source,path:url,position:index+1}))}
      ticket={ticket} config={publicReaderConfig()} savedPage={savedPage} savedTime={savedTime} cutoff={cutoff} restart={(await searchParams).restart==="1"}
    />
  );
}
