// Local-only visual regression for the global search dialog.
// Run after build: CHROME=/tmp/chromium node tests/search-cards-ui.mjs
import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const base="http://localhost:3198";
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/SUPABASE|^MOE_|^MAL_|^VERCEL|^NODE_OPTIONS$/.test(key)));
env.MOE_LOCAL_TEST_FIXTURES="true";
const server=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","localhost","--port","3198"],{env,stdio:"inherit"});
let browser;
try{
 let ready=false;
 for(let i=0;i<30;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await sleep(1000);}
 assert.ok(ready,"local fixture ready");
 browser=process.env.WEBKIT==="1"?await webkit.launch(process.env.WEBKIT_BIN?{executablePath:process.env.WEBKIT_BIN}:{}):await chromium.launch({executablePath:process.env.CHROME||"/usr/bin/chromium",args:["--no-sandbox","--disable-dev-shm-usage","--no-zygote"]});
 const p=await browser.newPage({viewport:{width:414,height:896},hasTouch:true,serviceWorkers:"block"});
 const errors=[];p.on("pageerror",err=>errors.push(String(err)));
 await p.route("**/*",r=>r.request().url().startsWith(base+"/")||r.request().url()===base?r.continue():r.abort());
 await p.goto(base,{waitUntil:"domcontentloaded"});
 const open=async()=>{
  await p.getByRole("button",{name:"Ara",exact:true}).click();
  await p.locator(".finder .search-entry").first().waitFor();
 };
 for(const width of [320,360,390,414,768,1440]){
  await p.setViewportSize({width,height:896});
  await open();
  const rows=p.locator(".finder .search-entry");
  assert.equal(await rows.count(),7,"all synthetic titles and news");
  await p.waitForFunction(()=>{const img=document.querySelector(".finder .search-entry img");return img?.complete&&img.naturalWidth>0});
  const measurements=await rows.evaluateAll(els=>els.map(el=>{
   const cover=el.querySelector(".search-entry-art img"),title=el.querySelector(".search-entry-title"),desc=el.querySelector(".search-entry-description");
   return {row:el.getBoundingClientRect().toJSON(),cover:cover.getBoundingClientRect().toJSON(),title:title.getBoundingClientRect().toJSON(),desc:desc.getBoundingClientRect().toJSON(),fit:getComputedStyle(cover).objectFit,clamp:getComputedStyle(desc).webkitLineClamp,text:desc.textContent,overflow:el.scrollWidth>el.clientWidth+1};
  }));
  assert.ok(measurements.every(m=>Math.abs(m.row.height-148)<1&&Math.abs(m.row.width-measurements[0].row.width)<1));
  for(const m of measurements){
   assert.ok(m.cover.width>=75.9&&Math.abs(m.cover.height-126)<1&&m.fit==="contain",JSON.stringify(m));
   assert.ok(m.title.x>=m.cover.right+8&&m.title.y<m.desc.y&&m.desc.bottom<=m.row.bottom-5);
   assert.ok(m.text.length>0&&m.clamp==="4"&&!m.overflow);
  }
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  // Test actual long description clamping without adding any catalog record.
  const description=rows.first().locator(".search-entry-description");
  const original=await description.textContent();
  await description.evaluate(el=>el.textContent=("Uzun açıklama metni. ").repeat(70));
  assert.ok(await description.evaluate(el=>el.scrollHeight>el.clientHeight),"long text clipped");
  assert.equal(await rows.first().evaluate(el=>el.getBoundingClientRect().height),148);
  await description.evaluate((el,txt)=>el.textContent=txt,original);
  if(process.env.SHOTS&&width===414)await p.screenshot({path:process.env.SHOTS});
  const input=p.getByRole("textbox",{name:"Manga veya haber ara"});
  await input.fill("kizil yemin");
  await p.locator(".finder").getByRole("link",{name:"Kızıl Yemin",exact:true}).waitFor();
  assert.equal(await rows.count(),1);
  await input.fill("arama-eslesme-yok");
  await p.getByText("Sonuç bulunamadı.",{exact:true}).waitFor();
  await p.keyboard.press("Escape");
  assert.equal(await p.locator(".finder").count(),0);
  console.log("search card width",width,"PASS");
 }
 await open();
 await p.locator(".finder").getByRole("link",{name:"Kızıl Yemin",exact:true}).click();await p.waitForURL("**/manga/kizil-yemin");
 assert.equal(await p.locator(".finder").count(),0);assert.deepEqual(errors,[]);
 console.log("Search result geometry, unclipped cover, description ellipsis, search and navigation PASS");
}finally{await browser?.close();server.kill();}
