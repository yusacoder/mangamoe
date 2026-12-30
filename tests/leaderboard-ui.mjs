// Local integration test of the actual /liderler route, no production data.
// Run after build: CHROME=/tmp/chromium node tests/leaderboard-ui.mjs
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {setTimeout as sleep} from "node:timers/promises";
import {fileURLToPath} from "node:url";
import {chromium, webkit} from "playwright-core";

const fixture = fileURLToPath(new URL("./fixtures/leaderboard-db.cjs", import.meta.url));
const original = Object.fromEntries(Object.entries(process.env).filter(([key])=>!/SUPABASE|^MOE_|^MAL_|^VERCEL|^NODE_OPTIONS$/.test(key)));
const browser=process.env.WEBKIT==="1"
  ? await webkit.launch(process.env.WEBKIT_BIN?{executablePath:process.env.WEBKIT_BIN}:{})
  : await chromium.launch({executablePath:process.env.CHROME||"/usr/bin/chromium",args:["--no-sandbox","--disable-dev-shm-usage","--no-zygote"]});

async function scenario(mode,port,verify) {
  const base="http://localhost:"+port;
  const env={...original,MOE_PROJECT_REF:"abcdefghijklmnopqrst",MOE_SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",MOE_PUBLISHABLE_KEY:"qa-public-only",MOE_SECRET_KEY:"qa-server-only",MOE_QA_RANKING_MODE:mode,NODE_OPTIONS:"--require="+fixture};
  const server=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","localhost","--port",String(port)],{env,stdio:"inherit"});
  let context;
  try {
    let ready=false;
    for(let i=0;i<35;i++){try{if((await fetch(base+"/liderler")).ok){ready=true;break;}}catch{}await sleep(800);}
    assert.ok(ready,"local leaderboard server ready");
    context=await browser.newContext({viewport:{width:414,height:896},hasTouch:true,serviceWorkers:"block"});
    await context.route("**/*",r=>r.request().url().startsWith(base+"/")||r.request().url()===base?r.continue():r.abort());
    const p=await context.newPage();
    const errors=[];p.on("pageerror",err=>errors.push(String(err)));
    await p.goto(base+"/liderler",{waitUntil:"domcontentloaded"});
    await p.getByTestId("reading-leaderboard").waitFor();
    await verify(p,base);
    assert.deepEqual(errors,[]);
  } finally {await context?.close();server.kill();}
}

try {
  await scenario("full",3217,async p=>{
    const board=p.getByTestId("reading-leaderboard");
    const podium=board.locator('ol[aria-label="İlk üç sıra"]');
    const rows=board.locator('ol[aria-label="Üye sıralaması"]');
    await podium.locator("li").first().waitFor();
    assert.equal(await podium.locator("li").count(),3);
    assert.equal(await rows.locator("li").count(),4,"private, banned and zero-point members excluded");
    assert.equal(await board.getByText("@qa_gizli_uye",{exact:true}).count(),0);
    assert.equal(await board.getByText("@qa_yasakli",{exact:true}).count(),0);
    const ranks=await podium.locator("li").evaluateAll(els=>els.map(e=>({rank:e.dataset.rank,name:e.querySelector("a")?.getAttribute("href")})));
    assert.deepEqual(ranks,[{rank:"1",name:"/profil/qa_birinci_en_uzun_kullanici"},{rank:"2",name:"/profil/qa_ikinci_en_uzun_kullaniciadi"},{rank:"3",name:"/profil/qa_ucuncu"}]);
    for(const width of [320,360,390,414,768,1024,1440,1920]){
      await p.setViewportSize({width,height:width>900?1000:896});
      const slots=await podium.locator("li").evaluateAll(els=>els.map(e=>e.getBoundingClientRect().toJSON()));
      assert.ok(slots[1].x<slots[0].x&&slots[0].x<slots[2].x,"visual podium 2-1-3");
      assert.ok(slots[0].y<slots[1].y&&slots[1].y<slots[2].y,"podium heights 1st > 2nd > 3rd");
      assert.ok(slots.every(x=>Math.abs(x.width-slots[0].width)<1),"equal column widths");
      const heights=await rows.locator("li a").evaluateAll(els=>els.map(e=>e.getBoundingClientRect().height));
      assert.ok(heights.every(h=>Math.abs(h-heights[0])<1),"equal row heights");
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+" no horizontal overflow");
      const truncation=await podium.locator('li[data-rank="2"] [title="qa_ikinci_en_uzun_kullaniciadi"]').evaluate(e=>({ellipsis:getComputedStyle(e).textOverflow,wrap:getComputedStyle(e).whiteSpace,clipped:e.scrollWidth>e.clientWidth}));
      assert.equal(truncation.ellipsis,"ellipsis");
      assert.equal(truncation.wrap,"nowrap");
      if(width===320)assert.ok(truncation.clipped,"long username actually truncated");
      if(process.env.LEADERBOARD_SHOTS&&(width===390||width===1440))await p.screenshot({path:process.env.LEADERBOARD_SHOTS+"-"+width+".png",fullPage:true});
      console.log("Leaderboard layout",width,"PASS");
    }
    await podium.locator('li[data-rank="1"] img').evaluate(img=>img.decode());
    assert.equal(await podium.locator('li[data-rank="3"] img').count(),0,"missing photo uses icon");
    await podium.locator('li[data-rank="1"] a').click();
    await p.waitForURL("**/profil/qa_birinci_en_uzun_kullanici");
  });
  await scenario("single",3218,async p=>{
    const podium=p.locator('ol[aria-label="İlk üç sıra"]');
    assert.equal(await podium.locator('li[data-empty="true"]').count(),2);
    assert.equal(await podium.locator("a").count(),1);
    assert.equal(await p.locator('ol[aria-label="Üye sıralaması"]').locator("li").count(),1);
    console.log("One ranked user / empty podium positions PASS");
  });
  await scenario("empty",3219,async p=>{
    const podium=p.locator('ol[aria-label="İlk üç sıra"]');
    assert.equal(await podium.locator('li[data-empty="true"]').count(),3);
    assert.equal(await podium.locator("a").count(),0);
    await p.getByRole("heading",{name:"Henüz sıralama yok"}).waitFor();
    assert.equal(await p.locator('ol[aria-label="Üye sıralaması"]').count(),0);
    console.log("Empty rankings PASS");
  });
} finally {await browser.close();}
