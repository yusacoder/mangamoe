/**
 * Local browser regression, no production requests or real-user mutations.
 * Build/start with MOE_LOCAL_TEST_FIXTURES=true and no Supabase credentials.
 * UI_BASE=http://127.0.0.1:3281 CHROME=/tmp/chromium node tests/public-regression.mjs
 */
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import {mkdirSync} from "node:fs";
const origin=process.env.UI_BASE || "http://127.0.0.1:3281";
assert.match(origin,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const browser=await chromium.launch({executablePath:process.env.CHROME || "/tmp/chromium",args:["--no-sandbox"]});
const widths=[320,375,390,414,430,768,1024,1280,1440,1920,2560];
const shots=process.env.SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const summary={stars:0,count:0,one:0,two:0,three:0,four:0,five:0};
const comment={id:"qa-comment",member:"qa-only",body:"Örnek yorum — yalnızca yerel tarayıcı testi.",created_at:"2026-12-27T00:00:00Z",updated_at:"2026-12-27T00:00:00Z",reacted:false,likes:0,replies:1,person:{id:"qa-only",username:"çokuzun".repeat(20),role:"Üye",profile:{}}};
try{
 for(const width of widths){
  const mobile=width<=430;
  const p=await browser.newPage({viewport:{width,height:mobile?844:900},deviceScaleFactor:mobile?3:2,hasTouch:mobile,serviceWorkers:"block"});
  const errors=[],writes=[],external=[],cls=[];
  p.on("pageerror",e=>errors.push(String(e)));
  p.on("request",req=>{if(req.method()==="POST")writes.push(req.url());if(!req.url().startsWith(origin)&&!req.url().startsWith("data:")&&!req.url().startsWith("blob:"))external.push(req.url());});
  await p.addInitScript(()=>{window.__CLS=0;new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.__CLS+=e.value}).observe({type:"layout-shift",buffered:true});});
  // Test public comment/review rendering without using real community data.
  await p.route("**/api/community?*",route=>{
    const q=new URL(route.request().url()).searchParams;
    return route.fulfill({json:q.get("kind")==="review"?{rows:[],more:false,summary}:{rows:q.get("parent")?[{...comment,id:"qa-reply",replies:0}]:[comment],more:false}});
  });
  p.setDefaultTimeout(10000);
  async function check(name){
    await p.evaluate(()=>document.fonts.ready);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+" document overflow "+width);
    cls.push({route:name,value:await p.evaluate(()=>window.__CLS||0)});
    if(shots&&[320,390,768,1440,2560].includes(width))await p.screenshot({path:shots+"/"+width+"-"+name+".jpg",type:"jpeg",quality:65});
  }
  const open=async(path)=>{const result=await p.goto(origin+path,{waitUntil:"domcontentloaded"});assert.equal(result.status(),200,path)};
  await open("/");
  await p.locator(".hero").waitFor();
  const hero=await p.locator(".hero").boundingBox();
  assert.equal(hero.x,0);assert.equal(hero.width,width);
  await check("home");
  await p.getByRole("button",{name:"Ara",exact:true}).click();
  const query=p.getByPlaceholder("Manga veya haber ara…");
  await query.fill("kizil yemin");
  await p.getByRole("dialog").getByRole("link",{name:"Kızıl Yemin",exact:true}).waitFor();
  await query.fill("yok-qa-404");
  await p.getByText("Sonuç bulunamadı.").waitFor();
  await p.keyboard.press("Escape");
  await open("/mangalar");
  await p.locator(".card").first().waitFor();
  await check("catalog-initial");
  await p.getByRole("combobox",{name:"İçerik formatı"}).selectOption("Webtoon");
  await p.getByText("Burada henüz bir içerik yok.").waitFor();
  await p.getByRole("button",{name:"Filtreleri temizle"}).click();
  await p.locator(".card").first().waitFor();
  // Same-task guest changes must not overwrite another card's shelf state.
  await p.locator(".card .quick").evaluateAll(els=>{els[0].click();els[1].click()});
  await p.waitForFunction(()=>Object.values(JSON.parse(localStorage.getItem("moe:shelf")||"{}")).filter(Boolean).length===2);
  await check("catalog-after-filters");
  await open("/manga/kizil-yemin");
  await p.getByRole("heading",{name:"Kızıl Yemin"}).waitFor();
  await p.getByLabel("Bölüm ara").fill("yok-qa");
  await p.getByText("Aramana uygun bölüm bulunamadı.").waitFor();
  await p.getByLabel("Bölüm ara").fill("");
  await p.locator(".entry").first().waitFor();
  await p.getByRole("button",{name:"Favorilere ekle"}).click();
  await p.getByRole("button",{name:"Favorilerimde"}).waitFor();
  // Reviews load on viewport approach; use dummy zero-result response and
  // verify valid progress bars rather than a fake review.
  await p.locator(".entry").first().scrollIntoViewIfNeeded();
  await p.evaluate(()=>window.scrollBy(0,500));
  await p.getByRole("region",{name:"Manga değerlendirmeleri"}).waitFor();
  await p.getByText("0 değerlendirme").waitFor();
  assert.ok(await p.locator("progress").evaluateAll(nodes=>nodes.every(n=>n.max>=1)));
  await check("detail");
  await p.getByRole("link",{name:"İlk bölümü oku"}).click();
  await p.waitForURL("**/oku/**");
  await p.getByRole("button",{name:"Okuma ayarları"}).click();
  await p.locator(".options select").first().selectOption("1");
  await p.getByRole("button",{name:"Okuma ayarlarını kapat"}).click();
  await p.getByRole("button",{name:"Sonraki sayfa"}).click();
  await p.waitForFunction(()=>document.querySelector(".readbottom b")?.textContent?.replace(/\s/g,"")==="2/4");
  await p.getByRole("button",{name:"Yer imi"}).click();
  await p.reload({waitUntil:"domcontentloaded"});
  await p.waitForFunction(()=>document.querySelector(".readbottom b")?.textContent?.replace(/\s/g,"")==="2/4");
  assert.equal(await p.getByRole("button",{name:"Yer imi"}).getAttribute("aria-pressed"),"true");
  await check("reader-resume");
  for(const bar of [".readtop",".readbottom"])assert.ok(await p.locator(bar).evaluate(el=>el.scrollWidth<=el.clientWidth),bar+" "+width);
  assert.ok(await p.getByRole("button",{name:"Önceki",exact:false}).first().isDisabled());
  await p.getByRole("button",{name:"Bölüm yorumları"}).click();
  await p.getByText(comment.body).waitFor();
  await p.getByRole("button",{name:"1 yanıt"}).click();
  await p.getByText(comment.body).nth(1).waitFor();
  const drawer=p.locator(".options").first();
  assert.ok(await drawer.evaluate(el=>el.scrollWidth<=el.clientWidth),"comments drawer overflow "+width);
  await check("reader-comments");
  await p.getByRole("button",{name:"Yorumları kapat"}).click();
  await p.getByRole("button",{name:"Okuma ayarları"}).click();
  for(const v of ["2","3","0"])await p.locator(".options select").first().selectOption(v);
  await p.getByRole("button",{name:"Okuma ayarlarını kapat"}).click();
  await check("reader");
  // Return to detail and verify a bookmark can still resume on local history.
  await p.getByRole("link",{name:"Seriye dön"}).click();
  await p.waitForURL("**/manga/kizil-yemin");
  await p.getByRole("link",{name:"Kaldığın yerden devam et"}).waitFor();
  const missing=await p.goto(origin+"/manga/yok-qa",{waitUntil:"domcontentloaded"});assert.equal(missing.status(),404);
  assert.equal(errors.length,0,errors.join("\n"));
  assert.equal(writes.length,0,"guest fixture wrote to server: "+writes.join(","));
  assert.equal(external.length,0,"unexpected external request: "+external.join(","));
  console.log("PASS",width,"DPR",mobile?3:2,"CLS",JSON.stringify(cls));
  await p.close();
 }
}finally{await browser.close()}
