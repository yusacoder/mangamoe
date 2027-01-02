import type { Fields, Item } from "./model";

export const SITE_ORIGIN = "https://www.mangamoe.net";
export const SITE_NAME = "Manga Moe";
export const HOME_TITLE = "Manga Moe | Türkçe Manga, Manhwa ve Manhua Oku";
export const HOME_DESCRIPTION = "Türkçe manga, manhwa ve manhua oku. Serileri keşfet, okuma listeni oluştur ve manga haberlerini takip et.";
export const SEO_PAGES = ["/", "/mangalar", "/turler", "/haberler", "/hakkimizda"] as const;
const pages: Record<string, {title:string;description:string}> = {
  mangalar: {title:"Türkçe Manga, Manhwa ve Manhua Kataloğu",description:"Manga Moe'nun manga, manhwa ve manhua kataloğunu keşfet. Türlere göre serileri bul, yayımlanmış Türkçe bölümleri ve seri bilgilerini incele."},
  turler: {title:"Manga Türleri ve Seri Keşfet",description:"Aksiyon, romantizm, fantastik, komedi ve diğer manga türlerindeki serileri Manga Moe kataloğunda keşfet."},
  haberler: {title:"Manga, Manhwa ve Anime Haberleri",description:"Manga, manhwa ve anime dünyasındaki yeni seri duyurularını, güncellemeleri ve haberleri Manga Moe'da takip et."},
  hakkimizda: {title:"Hakkımızda",description:"Manga Moe'nun Türkçe manga keşif ve okuma platformu, ekibi ve amacı hakkında bilgi edin."},
  ekip: {title:"Ekibimiz",description:"Manga Moe'nun ekip üyelerini ve katkılarını keşfet."},
};
const text=(value?:string)=> (value || "").replace(/\s+/g," ").trim();
function excerpt(value:string, max=160){
  const s=text(value);
  if(s.length<=max)return s;
  const part=s.slice(0,max-1);
  const end=part.lastIndexOf(" ");
  return (end>=max*.65?part.slice(0,end):part).trimEnd()+"…";
}
export function canonicalUrl(path:string){
  // Every caller supplies a site route, never an external host or query.
  return SITE_ORIGIN+(path==="/" ? "/" : path.startsWith("/") ? path : "/"+path);
}
function branded(title:string){
  return /(?:^|\s)Manga Moe(?:\s|$)/i.test(title)?title:title+" | "+SITE_NAME;
}
function formatName(format?:string){
  const value=text(format).toLowerCase().replace(/[\s_-]/g,"");
  return ({manga:"Manga",manhwa:"Manhwa",manhua:"Manhua",webtoon:"Webtoon",oneshot:"Manga",doujinshi:"Manga",lightnovel:"Light Novel",novel:"Light Novel"} as Record<string,string>)[value]||"Manga";
}
export function publicIndexable(path:string[],item?:Item,preview=false){
  if(preview)return false;
  if(!path.length)return true;
  if(path.length===1)return Object.hasOwn(pages,path[0]);
  if(path.length!==2)return false;
  return !!item&&path[1]===item.id&&(path[0]==="manga"&&item.kind==="manga"||path[0]==="haberler"&&item.kind==="haber");
}
function publicImage(value?:string){
  // Only ordinary public artwork. Never surface storage tokens or signed reader URLs.
  const src=text(value);
  if(!src)return undefined;
  try{
    const url=new URL(src,SITE_ORIGIN);
    if(url.protocol!=="https:"||url.username||url.password||url.searchParams.has("token")||
      url.searchParams.has("signature")||url.searchParams.has("X-Amz-Signature")||
      /\/storage\/v1\/object\/(?:sign|authenticated)\//i.test(url.pathname))return undefined;
    return url.href;
  }catch{return undefined;}
}
export function pageSeo({path,settings,item,readable=false,preview=false,label=""}:{
  path:string[];settings:Fields;item?:Item;readable?:boolean;preview?:boolean;label?:string;
}){
  const canonical=canonicalUrl("/"+path.join("/"));
  let title:string,description:string;
  const index=publicIndexable(path,item,preview);
  const image=publicImage(item?.data.cover);
  if(!path.length){
    const custom=text(settings.title);
    // The old production setting "manga oku" is an unbranded catch-all.
    title=custom&&!/^(manga\s*oku|manga moe|ana sayfa)$/i.test(custom)?branded(custom):HOME_TITLE;
    description=excerpt(settings.description||HOME_DESCRIPTION);
  }else if(item){
    const name=text(item.data.title)||"Seri";
    const custom=text(item.data.seoTitle);
    const isManga=item.kind==="manga";
    const format=formatName(item.data.format);
    const automatic=isManga?(readable?name+" Türkçe "+format+" Oku":name+" – Konusu ve Bölüm Bilgileri"):name;
    title=branded(custom&&(!isManga||readable||!/(?:^|\s)oku(?:\s|$)/i.test(custom))?custom:automatic);
    const summary=text(item.data.seoDescription||item.data.description||item.data.synopsis);
    const intro=isManga
      ? (readable?name+" Türkçe "+format+" bölümlerini Manga Moe'da keşfet. ":name+" hakkında bilgi edin. ")
      : "";
    description=excerpt((intro+summary).trim() || name+" hakkında Manga Moe'daki güncel bilgileri keşfet.");
  }else{
    const config=path.length===1?pages[path[0]]:undefined;
    title=branded(config?.title||label||"Manga Moe");
    description=excerpt(config?.description||HOME_DESCRIPTION);
  }
  return {title,description,canonical,index,image};
}
export function makeSitemap(items:Item[]){
  return [...new Set<string>([
    ...SEO_PAGES,
    ...items.filter(x=>x.kind==="manga"||x.kind==="haber").map(x=>
      "/"+(x.kind==="haber"?"haberler":"manga")+"/"+encodeURIComponent(x.id)),
  ])].map(path=>({url:canonicalUrl(path)}));
}
export function structuredSeo({path,item,seo}:{path:string[];item?:Item;seo:ReturnType<typeof pageSeo>}){
  if(!seo.index)return null;
  const org={"@type":"Organization","@id":SITE_ORIGIN+"/#organization",name:SITE_NAME,url:SITE_ORIGIN+"/",logo:{"@type":"ImageObject",url:SITE_ORIGIN+"/icon-512.png"}};
  const website={"@type":"WebSite","@id":SITE_ORIGIN+"/#website",name:SITE_NAME,url:SITE_ORIGIN+"/",inLanguage:"tr",publisher:{"@id":org["@id"]}};
  const page={"@type":path.length===1&&["mangalar","turler","haberler"].includes(path[0])?"CollectionPage":"WebPage","@id":seo.canonical+"#webpage",url:seo.canonical,name:seo.title,description:seo.description,inLanguage:"tr",isPartOf:{"@id":website["@id"]},...(seo.image?{primaryImageOfPage:{"@type":"ImageObject",url:seo.image}}:{})};
  const graph:Record<string,unknown>[]=[org,website,page];
  if(item){
    const d=item.data;const desc=text(d.description||d.synopsis||d.seoDescription);
    const base={"@id":seo.canonical+"#content",name:text(d.title),url:seo.canonical,mainEntityOfPage:{"@id":page["@id"]},...(desc?{description:desc}:{}),...(seo.image?{image:seo.image}:{})};
    if(item.kind==="manga"){
      const genres=text(d.genres).split(",").map(x=>x.trim()).filter(Boolean);
      const aliases=[...new Set([d.original,d.en,d.ja,...text(d.aliases).split(",")].map(text).filter(x=>x&&x!==d.title))];
      graph.push({"@type":formatName(d.format)==="Light Novel"?"CreativeWorkSeries":"ComicSeries",...base, ...(genres.length?{genre:genres}:{}),...(aliases.length?{alternateName:aliases}:{}),...(text(d.writer)?{author:{"@type":"Person",name:text(d.writer)}}:{})});
    }else if(item.kind==="haber"){
      const date=item.publish_at&&Number.isFinite(Date.parse(item.publish_at))?new Date(item.publish_at).toISOString():undefined;
      graph.push({"@type":"NewsArticle",...base,headline:text(d.title),inLanguage:"tr",publisher:{"@id":org["@id"]},...(date?{datePublished:date}:{})});
    }
  }
  return {"@context":"https://schema.org","@graph":graph};
}
// Prevent a user-editable title/description from closing the JSON-LD script tag.
export const safeJsonLd=(data:unknown)=>JSON.stringify(data).replace(/</g,"\\u003c");
