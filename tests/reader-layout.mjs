import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({executablePath:process.env.CHROME || "/tmp/chromium",args:["--no-sandbox"]});
const base = process.env.UI_BASE || "http://localhost:3217";
const bookPath = "/manga/kizil-yemin";
const widths=[320,375,390,414,430,768,1024,1280,1440,1920,2560];
try {
 for(const width of widths){
  const p=await browser.newPage({viewport:{width,height:900},hasTouch:width<768});
  const errors=[];
  p.on("pageerror",e=>errors.push(String(e)));
  p.setDefaultTimeout(6000);
  await p.goto(base+"/mangalar",{waitUntil:"domcontentloaded"});
  const catalog=await p.getByRole("combobox",{name:"İçerik formatı"}).count();
  assert.equal(catalog,1);
  await p.getByRole("combobox",{name:"İçerik formatı"}).selectOption("Webtoon");
  await p.getByText("Burada henüz bir içerik yok.").waitFor();
  await p.getByRole("button",{name:"Filtreleri temizle"}).click();
  await p.locator(".card").first().waitFor();
  assert.ok(await p.locator(".card").count()>0);
  await p.goto(base+bookPath,{waitUntil:"domcontentloaded"});
  await p.getByRole("heading",{name:"Kızıl Yemin"}).waitFor();
  await p.getByLabel("Bölüm ara").fill("yok-test");
  await p.getByText("Aramana uygun bölüm bulunamadı.").waitFor();
  await p.getByLabel("Bölüm ara").fill("");
  await p.locator(".entry").first().waitFor();
  assert.equal(await p.locator(".entry").count(),1);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"detail overflow "+width);
  await p.getByRole("button",{name:"Favorilere ekle"}).click();
  await p.getByRole("button",{name:"Favorilerimde"}).waitFor();
  await p.getByRole("link",{name:"İlk bölümü oku"}).click();
  await p.waitForURL("**/oku/**");
  await p.getByRole("button",{name:"Okuma ayarları"}).click();
  await p.locator(".options select").first().selectOption("1");
  await p.getByRole("button",{name:"Okuma ayarlarını kapat"}).click();
  await p.getByRole("button",{name:"Sonraki sayfa"}).click();
  await p.waitForFunction(()=>document.querySelector(".readbottom b")?.textContent?.replace(/\s/g,"")==="2/4");
  assert.equal(await p.locator(".readbottom b").innerText(),"2 / 4");
  await p.getByRole("button",{name:"Yer imi"}).click();
  await p.reload({waitUntil:"domcontentloaded"});
  await p.waitForFunction(()=>document.querySelector(".readbottom b")?.textContent?.replace(/\s/g,"")==="2/4");
  assert.equal(await p.getByRole("button",{name:"Yer imi"}).getAttribute("aria-pressed"),"true");
  for (const bar of [".readtop",".readbottom"]) {
   const bounds=await p.locator(bar).evaluate(el=>[el.scrollWidth,el.clientWidth]);
   assert.ok(bounds[0]<=bounds[1],bar+" overflow "+width+" "+bounds);
  }
  await p.getByRole("button",{name:"Bölüm yorumları"}).click();
  await p.getByRole("button",{name:"Yorumları kapat"}).click();
  await p.getByRole("button",{name:"Okuma ayarları"}).click();
  for (const mode of ["2","3","0"]) await p.locator(".options select").first().selectOption(mode);
  await p.getByRole("button",{name:"Okuma ayarlarını kapat"}).click();
  assert.equal(errors.length,0,errors.join("\n"));
  console.log("PASS",width,"catalog/detail/reader/restore/bookmarks");
  await p.close();
 }
} finally { await browser.close(); }
