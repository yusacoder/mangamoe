import {chromium,webkit} from "playwright-core";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {mkdirSync,readFileSync} from "node:fs";
import {setTimeout as sleep} from "node:timers/promises";
import {cookie,userA} from "./fixtures/reading-discussion-session.mjs";

// Run against an isolated synthetic database only. Never use real sessions.
const base="http://localhost:3198";
const env={...process.env,MOE_PROJECT_REF:"abcdefghijklmnopqrst",MOE_SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",MOE_PUBLISHABLE_KEY:"qa-public-only",MOE_SECRET_KEY:"qa-server-only",MOE_IMPORT_HOSTS:"images.example.org",MOE_QA_PANEL_FIXTURE:"true",NODE_OPTIONS:"--require="+fileURLToPath(new URL("./fixtures/reading-discussion-db.cjs",import.meta.url))};
delete env.VERCEL;delete env.VERCEL_ENV;
const server=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","localhost","--port","3198"],{env,stdio:"inherit"});
const shots=process.env.SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
let browser;
try {
 let ready=false;
 for(let i=0;i<30;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await sleep(1000);}
 assert.ok(ready,"isolated server");
 browser=process.env.WEBKIT==="1"?await webkit.launch(process.env.WEBKIT_BIN?{executablePath:process.env.WEBKIT_BIN}:{}):await chromium.launch({executablePath:process.env.CHROME||"/usr/bin/chromium",args:["--no-sandbox","--disable-dev-shm-usage","--no-zygote"]});
 const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,serviceWorkers:"block"});
 // Test assets are repository-local and requests outside the fixture are blocked.
 await context.route("**/*",route=>{
  const url=route.request().url();
  if(url.startsWith(base+"/")||url===base)return route.continue();
  if(url.startsWith("https://images.example.org/"))return route.fulfill({status:200,contentType:"image/webp",body:readFileSync("public/cover-0.webp")});
  return route.abort();
 });
 await context.routeWebSocket("**/*",ws=>ws.close());
 const p=await context.newPage(),errors=[];
 p.on("pageerror",e=>errors.push(String(e)));
 p.setDefaultTimeout(12000);
 const dock=p.locator(".dock");
 const waitState=async(collapsed)=>{await p.waitForFunction(v=>document.querySelector(".dock")?.dataset.collapsed===String(v),collapsed);};
 const scroll=async(y)=>{await p.evaluate(y=>scrollTo(0,y),y);};
 const settled=async(collapsed)=>{
  await waitState(collapsed);
  // Wait for all CSS transitions, not just the rounded height in a mid-frame.
  await p.waitForTimeout(390);
  await p.waitForFunction(c=>{
   const d=document.querySelector(".dock"),b=d.getBoundingClientRect();
   return Math.abs(b.height-(c?54:70))<.05 && [...d.querySelectorAll(".dock-label")].every(l=>Number(getComputedStyle(l).opacity)===(c?0:1)) && [...d.querySelectorAll(".dock-icon")].every(el=>{const i=el.getBoundingClientRect();return Math.abs(i.y+i.height/2-(b.y+b.height/2-(c?0:9)))<.5;});
  },collapsed);
 };
 const dimensions=()=>dock.evaluate(d=>{
   const b=d.getBoundingClientRect(),s=getComputedStyle(d);
   return {box:b.toJSON(),bg:s.backgroundColor,blur:s.backdropFilter||s.webkitBackdropFilter,viewW:innerWidth,viewH:innerHeight,bodyW:document.documentElement.scrollWidth,links:[...d.querySelectorAll("a")].map(a=>({box:a.getBoundingClientRect().toJSON(),icon:a.querySelector(".dock-icon").getBoundingClientRect().toJSON(),label:getComputedStyle(a.querySelector(".dock-label")).opacity}))};
 });
 await p.goto(base,{waitUntil:"domcontentloaded"});await p.locator(".hero").waitFor();await p.evaluate(()=>document.fonts.ready);
 for(const width of (process.env.DOCK_SMOKE==="1"?[390]:[320,360,375,390,393,414,430,480,768,820])){
   await p.setViewportSize({width,height:width>480?900:844});
   await scroll(0);await settled(false);
   const top=await dimensions();
   assert.equal(top.bg,"rgba(0, 0, 0, 0)");
   assert.match(top.blur,/blur\(20px\).*saturate\(1.4\)/);
   assert.ok(Math.abs(top.box.x+top.box.width/2-width/2)<1);
   assert.ok(Math.abs(top.viewH-top.box.bottom-8)<1);
   assert.ok(top.box.width<=520.1&&top.box.x>=11.9);
   assert.ok(top.links.every(x=>x.box.width>=44&&x.box.height>=44&&x.label==="1"),JSON.stringify(top.links));
   if(width===390 || width===414){
    // Simulated iPhone portrait inset. The old 34 + 6 = 40px gap
    // is now 26px; browser chrome and actual hardware remain separate.
    await dock.evaluate(el=>el.style.setProperty("--dock-safe-bottom","34px"));
    const safe=await dimensions();
    assert.ok(Math.abs(safe.viewH-safe.box.bottom-26)<1,"iPhone inset gap");
    assert.ok(safe.links.every(x=>x.box.height>=44&&x.box.bottom<safe.viewH-26));
    await dock.evaluate(el=>el.style.removeProperty("--dock-safe-bottom"));
   }
   assert.ok(top.bodyW<=width);
   assert.equal(top.links.length,5,"guest never sees management");
   if(shots&&width===390)await p.screenshot({path:shots+"/01-expanded.png"});
   const height=await p.evaluate(()=>document.documentElement.scrollHeight);
   await scroll(100);await settled(true);
   const small=await dimensions();
   assert.equal(await p.evaluate(()=>document.documentElement.scrollHeight),height,"fixed dock does not relayout content");
   assert.ok(small.links.every(x=>Math.abs(x.icon.y+x.icon.height/2-(small.box.y+small.box.height/2))<1&&x.label==="0"),JSON.stringify(small.links));
   if(shots&&width===390)await p.screenshot({path:shots+"/02-compact.png"});
   await scroll(20);await settled(true);
   await scroll(0);await settled(false);
   if(shots&&width===390)await p.screenshot({path:shots+"/03-expanded-again.png"});
   await scroll(100);await waitState(true);await p.waitForTimeout(85);
   const intermediate=await dimensions();
   assert.ok(intermediate.box.height>54&&intermediate.box.height<70,"intermediate animated height");
   await scroll(0);await waitState(false);
   await scroll(100);await waitState(true);
   await scroll(0);await settled(false);
   await scroll(999999);await settled(true);
   const footerClear=await p.locator(".moe-footer-bottom").evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector(".dock").getBoundingClientRect().top);
   assert.ok(footerClear,"footer accessible at "+width);
   console.log("mobile",width,"expanded/compact/return/reversal/geometry PASS");
 }
 await p.setViewportSize({width:390,height:844});
 await scroll(0);await settled(false);
 await dock.evaluate(el=>el.dataset.qaPersistent="true");
 const marker=()=>dock.locator(".dock-marker").evaluate(el=>el.getBoundingClientRect().x);
 const click=async(path)=>{await dock.locator('a[href="'+path+'"]').click();await p.waitForURL(base+path);await settled(false);assert.equal(await dock.locator('a[aria-current="page"]').getAttribute("href"),path);assert.equal(await dock.getAttribute("data-qa-persistent"),"true");};
 const start=await marker();
 await click("/profil");await p.waitForTimeout(350);const right=await marker();assert.ok(right>start+200);
 await click("/kutuphanem");await p.waitForTimeout(350);const middle=await marker();assert.ok(middle<right&&middle>start);
 await click("/");await p.waitForTimeout(350);assert.ok(Math.abs(await marker()-start)<1);
 // Restored back navigation and modal layering.
 await scroll(150);await settled(true);await dock.locator('a[href="/mangalar"]').click();await p.waitForURL(base+"/mangalar");await settled(false);
 await p.goBack();await p.waitForURL(base+"/");await p.waitForTimeout(500);
 assert.equal(await dock.getAttribute("data-collapsed"),String(await p.evaluate(()=>scrollY>=32)));
 await p.getByRole("button",{name:"Ara",exact:true}).click();
 await p.getByRole("dialog",{name:"Ara"}).waitFor();
 await p.waitForFunction(()=>getComputedStyle(document.querySelector(".dock")).visibility==="hidden");
 await p.keyboard.press("Escape");await p.waitForFunction(()=>getComputedStyle(document.querySelector(".dock")).visibility==="visible");
 console.log("persistent tabs, left/right marker, back history, modal PASS");
 await context.addCookies([cookie(userA)]);
 await p.goto(base+"/manga/qa-story",{waitUntil:"domcontentloaded"});await dock.waitFor();assert.equal(await dock.locator("a").count(),5);
 assert.equal(await dock.locator('a[aria-current="page"]').getAttribute("href"),"/mangalar");
 // Simulate the visualViewport changes a keyboard produces. Physical keyboard
 // and browser toolbar movement still require real-device testing.
 // WPE WebKit does not reliably restore the synthetic auth cookie in this
 // environment. Verify its actual login text input; Chromium verifies the
 // signed-in comment composer. Neither writes real user data.
 let input=p.getByRole("textbox",{name:"Bu manga hakkında ne düşünüyorsun?"});
 if(process.env.WEBKIT==="1"){
  await context.clearCookies();await p.goto(base+"/profil",{waitUntil:"networkidle"});
  await scroll(100);await settled(true);await scroll(0);await settled(false);
  input=p.locator('input[type="email"]');
 }
 await input.focus();
 await p.waitForTimeout(250);
 assert.ok(await input.evaluate(el=>document.activeElement===el),"text input focus retained after hydration");
 await p.evaluate(wpe=>{window.__qaHeight=innerHeight-75;Object.defineProperty(visualViewport,"height",{configurable:true,get:()=>window.__qaHeight});visualViewport.dispatchEvent(new Event("resize"));if(wpe)window.dispatchEvent(new Event("resize"));},process.env.WEBKIT==="1");
 await p.waitForTimeout(100);assert.equal(await dock.getAttribute("data-keyboard"),"false");
 await p.evaluate(wpe=>{window.__qaHeight=innerHeight-280;visualViewport.dispatchEvent(new Event("resize"));if(wpe)window.dispatchEvent(new Event("resize"));},process.env.WEBKIT==="1");
 await p.waitForFunction(()=>document.querySelector(".dock").dataset.keyboard==="true");
 await p.waitForFunction(()=>getComputedStyle(document.querySelector(".dock")).visibility==="hidden");
 await p.evaluate(wpe=>{document.activeElement.blur();delete visualViewport.height;visualViewport.dispatchEvent(new Event("resize"));if(wpe)window.dispatchEvent(new Event("resize"));},process.env.WEBKIT==="1");
 await p.waitForFunction(()=>document.querySelector(".dock").dataset.keyboard==="false");await p.waitForFunction(()=>getComputedStyle(document.querySelector(".dock")).visibility==="visible");
 console.log(process.env.WEBKIT==="1"?"login keyboard and toolbar-sized reduction PASS (simulated)":"comment keyboard and toolbar-sized reduction PASS (simulated)");
 for(const path of ["/haberler","/gecmis","/profil","/bildirimler","/talepler","/yardim"]){
  assert.equal((await p.goto(base+path,{waitUntil:"domcontentloaded"})).status(),200);
  await dock.waitFor();assert.equal(await dock.count(),1);assert.equal(await dock.locator('a[href="/yonetim"]').count(),0);
 }
 for(const width of [1024,1280,1440,1920]){
  await p.setViewportSize({width,height:900});await p.goto(base,{waitUntil:"domcontentloaded"});
  assert.equal(await dock.evaluate(el=>getComputedStyle(el).display),"none");
  assert.equal(await p.locator(".global-navbar").evaluate(el=>el.getBoundingClientRect().height),68);
  console.log("desktop",width,"unchanged nav PASS");
 }
 await context.clearCookies();await p.setViewportSize({width:414,height:896});
 for(const path of ["/oku/qa-story/11111111-1111-4111-8111-111111111111","/paneller/qa-panel/10.1"]){
  await p.goto(base+path,{waitUntil:"domcontentloaded"});assert.equal(await dock.count(),0);
 }
 await p.emulateMedia({reducedMotion:"reduce"});await p.goto(base);await scroll(100);await settled(true);
 assert.equal(await dock.evaluate(el=>getComputedStyle(el).transitionDuration),"0s");
 assert.deepEqual(errors,[]);
 console.log("all mobile dock browser checks PASS");
}finally{await browser?.close();server.kill();}
