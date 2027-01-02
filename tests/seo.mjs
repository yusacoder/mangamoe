import assert from "node:assert/strict";
import {test} from "node:test";
import {pageSeo,makeSitemap,structuredSeo,safeJsonLd,SITE_ORIGIN,HOME_TITLE} from "../lib/seo.ts";
const manga={id:"test-series",kind:"manga",data:{title:"Test Serisi",format:"Manga",description:"Gerçek seri açıklaması",cover:"/cover-0.webp",genres:"Aksiyon, Macera",original:"Test",writer:"Örnek Yazar"}};
const news={id:"test-news",kind:"haber",data:{title:"Test Haberi",description:"Gerçek haber açıklaması",cover:"/cover-1.webp"},publish_at:"2026-12-29T14:00:00Z"};
const shop={id:"private-shop",kind:"magaza",data:{title:"Mağaza"}};
const get=(path,item,readable=false,settings={})=>pageSeo({path,item,settings,readable});
test("home replaces stale generic title, keeps deliberate founder override",()=>{
 assert.equal(get([],undefined,false,{title:"manga oku"}).title,HOME_TITLE);
 assert.equal(get([],undefined,false,{title:"Özel Katalog | Manga Moe"}).title,"Özel Katalog | Manga Moe");
 assert.equal(get([]).canonical,SITE_ORIGIN+"/");
 for(const path of [["mangalar"],["turler"],["haberler"]])assert.notEqual(get(path).description,get([]).description);
});
test("read intent only for existing reader, correct format, no invented sections",()=>{
 assert.equal(get(["manga",manga.id],manga,true).title,"Test Serisi Türkçe Manga Oku | Manga Moe");
 assert.equal(get(["manga",manga.id],manga,false).title,"Test Serisi – Konusu ve Bölüm Bilgileri | Manga Moe");
 assert.doesNotMatch(get(["manga",manga.id],{...manga,data:{...manga.data,seoTitle:"Test Serisi Oku"}},false).title,/Oku/);
 assert.match(get(["manga",manga.id],{...manga,data:{...manga.data,format:"Manhwa"}},true).title,/Türkçe Manhwa Oku/);
 assert.match(get(["manga",manga.id],manga,true).description,/Gerçek seri açıklaması/);
 assert.equal(get(["haberler",news.id],news).title,"Test Haberi | Manga Moe");
});
test("canonical and sitemap align; private, preview and missing pages remain excluded",()=>{
 const sitemap=makeSitemap([manga,news,shop,manga]);
 assert.ok(sitemap.every(x=>x.url.startsWith(SITE_ORIGIN+"/")));
 assert.equal(sitemap.filter(x=>x.url.endsWith("/"+manga.id)).length,1);
 assert.ok(!sitemap.some(x=>x.url.includes("private-shop")));
 assert.ok(sitemap.some(x=>x.url===get(["manga",manga.id],manga).canonical));
 for(const path of [["profil"],["yonetim"],["oku"],["paneller"],["manga","missing"]])assert.equal(get(path).index,false);
 assert.equal(pageSeo({path:[],settings:{},preview:true}).index,false);
});
test("structured site and comic data are truthful, no private or fabricated metrics",()=>{
 const home=get([]);
 const homeGraph=structuredSeo({path:[],seo:home})["@graph"];
 assert.ok(homeGraph.some(x=>x["@type"]==="WebSite"&&x.name==="Manga Moe"));
 const seo=get(["manga",manga.id],manga,true);
 const graph=structuredSeo({path:["manga",manga.id],item:manga,seo})["@graph"];
 const series=graph.find(x=>x["@type"]==="ComicSeries");
 assert.equal(series.url,seo.canonical);
 assert.deepEqual(series.genre,["Aksiyon","Macera"]);
 assert.equal(series.author.name,"Örnek Yazar");
 assert.equal(series.aggregateRating,undefined);
 const article=structuredSeo({path:["haberler",news.id],item:news,seo:get(["haberler",news.id],news)})["@graph"].find(x=>x["@type"]==="NewsArticle");
 assert.equal(article.datePublished,news.publish_at.replace("Z",".000Z"));
 assert.equal(structuredSeo({path:["profil"],seo:get(["profil"])}),null);
 assert.equal(get(["manga",manga.id],{...manga,data:{...manga.data,cover:"https://example.test/storage/v1/object/sign/private/x?token=secret"}},true).image,undefined);
 assert.equal(safeJsonLd({name:"</script><script>alert(1)</script>"}).includes("</script>"),false);
});
