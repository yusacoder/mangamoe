import Link from "next/link";
import { notFound } from "next/navigation";
import { content, loadState, panels, identity } from "@/lib/server";
import Reader from "@/components/Reader";
export const dynamic = "force-dynamic";
type Props={searchParams:Promise<{ekip?:string}>;params:Promise<{book:string;cid:string}>};
export async function generateMetadata({params}:Props){
  const {book}=await params;
  const item=(await content()).find(x=>x.id===book&&x.kind==="manga");
  return {title:(item?.data.title || "Manga")+" · Oku | Manga Moe",robots:{index:false,follow:true}};
}
export default async function ReaderPage({params,searchParams}:Props){
  const {book,cid}=await params;
  const s=await loadState("oku",book,cid),actor=await identity();
  const item=s.items.find(x=>x.id===book&&x.kind==="manga");
  if(!item||!s.chapters.some(c=>c.book===book&&c.id===cid))notFound();
  if(s.settings.maintenance==="Evet"&&!actor.owner)return <main className="wrap"><h1>Bakım sürüyor</h1><Link prefetch={false} href="/profil">Oturum aç</Link></main>;
  const teams:string[]=[],team=(await searchParams).ekip||"";
  const images=await panels(book,cid,team,teams);
  if(images===null)notFound();
  if(images.length)return <Reader teams={teams} team={team} key={cid+team} state={s} book={item} cid={cid} pages={images}/>;
  const locked=s.settings.members==="Evet"&&!s.user;
  return <main className="wrap moe-reader-gate"><h1>{item.data.title}</h1><p>{locked?"Okumak için oturum aç.":"Bu bölümün görselleri henüz hazır değil."}</p>{locked&&<Link prefetch={false} href="/profil" className="btn">Oturum aç</Link>}<Link prefetch={false} href={"/manga/"+book} className="btn ghost">Seriye dön</Link></main>;
}
