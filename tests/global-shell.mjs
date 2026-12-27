import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import {mkdirSync} from "node:fs";
const base=process.env.UI_BASE||"http://127.0.0.1:3278",shots=process.env.SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME||"/usr/bin/chromium",args:["--no-sandbox"]});
const widths=[320,375,390,414,430,768,1024,1280,1440,1920,2560];
try{
 const p=await browser.newPage({viewport:{width:1440,height:900}});
 const errors=[];p.on("pageerror",e=>errors.push(String(e)));
 await p.goto(base,{waitUntil:"domcontentloaded"});
 await p.locator(".global-navbar").waitFor();await p.evaluate(()=>document.fonts.ready);
 const marker=await p.evaluate(()=>{const h=document.querySelector(".global-navbar"),f=document.querySelector(".global-footer");h.dataset.qa="persistent";f.dataset.qa="persistent";window.__moePageMarker="persistent";return true});
 assert.ok(marker);
 const footerClick=async(path)=>{
   const link=p.locator('.global-footer a[href="'+path+'"]').first();
   const category=link.locator('xpath=ancestor::div[contains(concat(" ",normalize-space(@class)," ")," moe-footer-column ")][1]');
   const toggle=category.locator(".moe-footer-toggle");
   const reopen=!(await link.isVisible());
   if(reopen)await toggle.click();
   await link.click();
   await p.waitForURL(base+path);
   if(reopen)await toggle.click();
 };
 const metrics=async()=>p.evaluate(()=>{
  const h=document.querySelector(".global-navbar"),f=document.querySelector(".global-footer"),logo=h.querySelector(".logo img"),s=getComputedStyle(h);
  return {h:h.getBoundingClientRect().height,f:f.getBoundingClientRect().height,logo:logo.getBoundingClientRect().toJSON(),bg:s.backgroundColor,blur:s.backdropFilter,opacity:s.opacity,width:document.documentElement.scrollWidth,viewport:innerWidth,dock:getComputedStyle(document.querySelector(".dock")).display,footerBottom:f.getBoundingClientRect().bottom+scrollY,bodyHeight:document.documentElement.scrollHeight};
 });
 for(const width of widths){
  await p.setViewportSize({width,height:width<768?844:900});
  await p.evaluate(()=>scrollTo(0,0));
  const home=await metrics(),hero=await p.locator(".hero").boundingBox();
  assert.equal(hero.x,0);assert.equal(hero.width,width);assert.equal(home.h,width<=940?60:68);
  assert.equal(hero.y,home.h,"hero adjacent to navbar");
  assert.equal(home.bg,"rgba(0, 0, 0, 0)");assert.equal(home.blur,"blur(32px)");assert.equal(home.opacity,"1");
  assert.equal(home.width,width);assert.equal(home.dock,width<=940?"flex":"none");
  const routeLinks=[["Mangalar","/mangalar"],["Yardım Merkezi","/yardim"],["Sıkça Sorulan Sorular","/sss"],["İletişim","/iletisim"]];
  for(const [label,path] of routeLinks){
    await footerClick(path);
    await p.locator("main h1").waitFor();await p.evaluate(()=>document.fonts.ready);
    await p.evaluate(()=>scrollTo(0,0));
    const row=await metrics();
    assert.equal(row.h,home.h,label+" navbar");assert.equal(row.logo.height,home.logo.height,label+" logo");
    assert.equal(row.logo.width,home.logo.width,label+" logo width");assert.equal(row.f,home.f,label+" footer");
    assert.equal(row.bg,home.bg,label+" background");assert.equal(row.blur,home.blur,label+" blur");
    assert.equal(row.width,width,label+" overflow");
    assert.ok(Math.abs(row.footerBottom-row.bodyHeight)<3,label+" footer document bottom");
    assert.equal(await p.locator('.global-navbar[data-qa="persistent"]').count(),1);
    assert.equal(await p.locator('.global-footer[data-qa="persistent"]').count(),1);
    assert.equal(await p.evaluate(()=>window.__moePageMarker),"persistent");
  }
  if(shots&&[320,390,1440,2560].includes(width)) await p.screenshot({path:shots+"/contact-"+width+".jpg",type:"jpeg",quality:70}).catch(()=>{});
  await p.locator(".global-navbar .logo").click();
  await p.waitForURL(base+"/");await p.locator(".hero").waitFor();
  console.log(width,"navbar",home.h,"logo",home.logo.width+"x"+home.logo.height,"footer",home.f,"persistent");
 }
 await p.locator('button[aria-label="Ara"]').click();
 await p.getByRole("textbox",{name:"Manga veya haber ara"}).fill("Kızıl");
 await p.locator('.finder a[href="/manga/kizil-yemin"]').waitFor();
 await p.getByRole("textbox",{name:"Manga veya haber ara"}).fill("zzzz-no-content");
 assert.equal(await p.locator(".finder a").count(),0);await p.getByText("Sonuç bulunamadı.",{exact:true}).waitFor();
 await p.keyboard.press("Escape");assert.equal(await p.locator(".finder").count(),0);
 await footerClick("/populer?trend=1");await p.getByRole("heading",{name:"Trend Mangalar"}).waitFor();
 await p.locator(".global-navbar .logo").click();await p.waitForURL(base+"/");
 // Explicit reader route must never contain any public shell or mobile dock.
 await p.locator(".hero .btn").first().click();await p.waitForURL("**/oku/**");
 await p.locator(".readbottom").waitFor();assert.equal(await p.locator(".global-navbar,.global-footer,.dock").count(),0);
 assert.equal(await p.locator(".reader").count(),1);
 assert.deepEqual(errors,[]);
 console.log("Global shell persistence, exact 11-width geometry, search, trend link and isolated reader passed.");
}finally{await browser.close();}
