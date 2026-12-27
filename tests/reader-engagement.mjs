/**
 * Run with a local, isolated QA fixture that sets online:true and ranking IDs,
 * never with a real account/production. The browser intercepts analytics and
 * progress requests, so this tests actual reader UI/client cadence, not DB.
 * In the isolated copy of lib/stories.ts only, return localState() from
 * offlineState with online:true, a synthetic member UUID/profile, and
 * algorithm:{trend:["mavi-derinlik","unpublished","mavi-derinlik"],
 * popular:["son-viraj"],recommended:["mor-salkim"]}. Do not commit that
 * modification or use a real account. Start with MOE_LOCAL_TEST_FIXTURES=true.
 */
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
const base=process.env.UI_BASE || "http://127.0.0.1:3222";
assert.ok(/^(http:\/\/127\.0\.0\.1|http:\/\/localhost):\d+$/.test(base));
const browser=await chromium.launch({executablePath:process.env.CHROME||"/tmp/chromium",args:["--no-sandbox"]});
try{
  const p=await browser.newPage({viewport:{width:390,height:844}});
  const events=[],progress=[],errors=[];
  await p.route("**/api/algorithm",async route=>{events.push(route.request().postDataJSON());await route.fulfill({json:{ok:true}});});
  await p.route("**/api/mutate",async route=>{const body=route.request().postDataJSON();if(body.op==="progress")progress.push(body.data);await route.fulfill({json:{ok:true}});});
  p.on("pageerror",e=>errors.push(String(e)));
  await p.clock.install();
  await p.goto(base);
  const popular=p.getByRole("region",{name:"Popüler Mangalar",exact:true});
  const trend=p.locator("section.manga-rail").filter({has:p.getByRole("heading",{name:/Şu Anda Trend|Haftanın Trendleri/})});
  const rec=p.locator("section.manga-rail").filter({has:p.getByRole("heading",{name:/Sana Özel Öneriler|Önerilen Mangalar/})});
  assert.equal(await popular.locator(".card").count(),1);
  assert.equal(await trend.locator(".card").count(),1); // stale and duplicate IDs excluded
  assert.equal(await rec.locator(".card").count(),1);
  assert.match(await trend.innerText(),/Mavi Derinlik/);
  assert.match(await popular.innerText(),/Son Viraj/);
  assert.match(await rec.innerText(),/Mor Salkım/);
  await p.goto(base+"/manga/kizil-yemin");
  await p.getByRole("link",{name:"İlk bölümü oku"}).click();
  await p.waitForURL("**/oku/**");
  await p.locator('[data-page-loaded="true"]').first().waitFor();
  await p.clock.runFor(500);
  assert.equal(events.length,1);
  assert.equal(events[0].opened,true);
  assert.equal(events[0].activeSeconds,0);
  await p.getByRole("button",{name:"Okuma ayarları"}).click();
  await p.locator(".options select").first().selectOption("1");
  await p.getByRole("button",{name:"Okuma ayarlarını kapat"}).click();
  await p.clock.runFor(5000);
  await p.getByRole("button",{name:"Sonraki sayfa"}).click();
  await p.getByRole("button",{name:"Yer imi"}).click();
  // Frequent page/scroll activity does not produce individual DB requests.
  await p.clock.runFor(2000);
  assert.equal(events.length,1);
  assert.equal(progress.length,0);
  await p.evaluate(()=>{
    Object.defineProperty(document,"visibilityState",{configurable:true,get:()=>"hidden"});
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await p.clock.runFor(500);
  assert.ok(events.length<=2);
  const activeBefore=events.reduce((sum,e)=>sum+e.activeSeconds,0);
  assert.ok(activeBefore>0&&activeBefore<=10,"visible elapsed bounded: "+activeBefore);
  assert.ok(events.at(-1).seen>=1 && events.at(-1).seen<4);
  assert.ok(progress.at(-1).marks.includes(1));
  const countBefore=events.length;
  await p.clock.runFor(35000);
  assert.equal(events.length,countBefore,"no hidden analytics after batch");
  assert.equal(events.reduce((sum,e)=>sum+e.activeSeconds,0),activeBefore);
  await p.evaluate(()=>{
    Object.defineProperty(document,"visibilityState",{configurable:true,get:()=>"visible"});
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await p.clock.runFor(5000);
  await p.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
  await p.clock.runFor(500);
  assert.ok(events.reduce((sum,e)=>sum+e.activeSeconds,0)>activeBefore);
  assert.ok(events.every(e=>e.activeSeconds<=45));
  assert.ok(events.slice(1).every(e=>e.opened===false));
  assert.equal(errors.length,0,errors.join("\n"));
  console.log("PASS rankings, stale IDs, visible loaded pages, batched progress, hidden-tab pause, lifecycle and bookmarks");
}finally{await browser.close();}
