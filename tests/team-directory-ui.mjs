// Local integration test of the actual /ekip route, no production data.
// Run after build: CHROME=/tmp/chromium node tests/team-directory-ui.mjs
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {setTimeout as sleep} from "node:timers/promises";
import {fileURLToPath} from "node:url";
import {chromium, webkit} from "playwright-core";

const fixture = fileURLToPath(new URL("./fixtures/team-directory-db.cjs", import.meta.url));
const original = Object.fromEntries(Object.entries(process.env).filter(([key])=>!/SUPABASE|^MOE_|^MAL_|^VERCEL|^NODE_OPTIONS$/.test(key)));
const browser=process.env.WEBKIT==="1"
  ? await webkit.launch(process.env.WEBKIT_BIN?{executablePath:process.env.WEBKIT_BIN}:{})
  : await chromium.launch({executablePath:process.env.CHROME||"/usr/bin/chromium",args:["--no-sandbox","--disable-dev-shm-usage","--no-zygote"]});

async function scenario(mode,port,verify) {
  const base="http://localhost:"+port;
  const env={...original,MOE_PROJECT_REF:"abcdefghijklmnopqrst",MOE_SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",MOE_PUBLISHABLE_KEY:"qa-public-only",MOE_SECRET_KEY:"qa-server-only",MOE_QA_TEAM_MODE:mode,NODE_OPTIONS:"--require="+fixture};
  const server=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","localhost","--port",String(port)],{env,stdio:"inherit"});
  let context;
  try {
    let ready=false;
    for(let i=0;i<35;i++){try{if((await fetch(base+"/ekip")).ok){ready=true;break;}}catch{}await sleep(800);}
    assert.ok(ready,"local team server ready");
    context=await browser.newContext({viewport:{width:414,height:896},hasTouch:true,serviceWorkers:"block"});
    await context.route("**/*",r=>r.request().url().startsWith(base+"/")||r.request().url()===base?r.continue():r.abort());
    const p=await context.newPage();
    const errors=[];p.on("pageerror",err=>errors.push(String(err)));
    await p.goto(base+"/ekip",{waitUntil:"domcontentloaded"});
    await p.locator("main [data-testid=team-directory]:visible").waitFor();
    await p.locator("main [data-testid=team-card]:visible").first().waitFor();
    await verify(p,base);
    assert.deepEqual(errors,[]);
  } finally {await context?.close();server.kill();}
}

try {
  await scenario("team",3228,async p=>{
    const team=p.locator("main [data-testid=team-directory]:visible"), cards=team.getByTestId("team-card");
    assert.equal(await cards.count(),5);
    assert.equal(await cards.first().getAttribute("data-founder"),"true");
    for(const name of ["qa_hidden","qa_banned","qa_suspended","qa_not_included","private-secret","instagram.com","discord.gg"]){
      assert.equal(await team.getByText(name,{exact:false}).count(),0,name+" not displayed");
    }
    const editors=team.locator('section[aria-label="Editörler"]');
    assert.equal(await editors.getByTestId("team-card").count(),3);
    assert.equal(await editors.getByTestId("team-card").first().getByText("@qa_editor_uc").count(),1);
    assert.equal(await team.getByText("private-secret").count(),0);
    assert.equal(await team.locator('a[href*="instagram"],a[href*="discord"]').count(),0);
    for(const width of [320,360,390,414,768,1024,1440,1920]){
      await p.setViewportSize({width,height:900});
      const sizes=await cards.evaluateAll(els=>els.map(e=>e.getBoundingClientRect().toJSON()));
      assert.ok(sizes.every(s=>Math.abs(s.height-sizes[0].height)<1&&Math.abs(s.width-sizes[0].width)<1),"equal card sizes at "+width);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+" no horizontal overflow");
      if(process.env.TEAM_SHOTS&&(width===390||width===1440))await p.screenshot({path:process.env.TEAM_SHOTS+"-"+width+".png",fullPage:true});
      console.log("Team directory",width,"PASS");
    }
    const founder=cards.first();
    assert.equal(await founder.locator("img").count(),3,"banner, avatar and active frame");
    assert.equal(await founder.getByLabel("Onaylı üye").count(),1,"real verified badge");
    await founder.locator("img").evaluateAll(async imgs=>Promise.all(imgs.map(img=>img.decode())));
    await p.setViewportSize({width:390,height:844});
    await editors.getByTestId("team-card").filter({hasText:"@qa_editor_uzun_kullanici_adi"}).getByRole("button").click();
    const dialog=p.getByRole("dialog");
    await dialog.waitFor();
    assert.equal(await dialog.getByRole("heading",{name:"qa_editor_uzun_kullanici_adi"}).count(),1);
    assert.equal(await dialog.getByText("Katkıda bulunduğu projeler").count(),1);
    assert.equal(await dialog.getByRole("link",{name:"QA Özgün Hikâye"}).count(),1);
    assert.equal(await dialog.getByText("Ekibe katılım:",{exact:false}).count(),1);
    assert.equal(await dialog.getByRole("link",{name:"Tam profile git"}).getAttribute("href"),"/profil/qa_editor_uzun_kullanici_adi");
    if(process.env.TEAM_SHOTS)await p.screenshot({path:process.env.TEAM_SHOTS+"-modal.png"});
    await p.keyboard.press("Escape");
    await dialog.waitFor({state:"detached"});
    assert.equal(await p.evaluate(()=>document.body.style.overflow),"");
    assert.equal(await p.evaluate(()=>document.activeElement?.getAttribute("aria-label")),"qa_editor_uzun_kullanici_adi profilini görüntüle");
    await p.getByRole("button",{name:"qa_private profilini görüntüle"}).click();
    await dialog.waitFor();
    assert.equal(await dialog.locator("img").count(),0,"private media withheld");
    await dialog.getByRole("button",{name:"Profili kapat"}).click();
    await dialog.waitFor({state:"detached"});
    console.log("Team modal roles, public links, contributions, focus and privacy PASS");
  });
  await scenario("legacy",3229,async p=>{
    const cards=p.locator("main [data-testid=team-card]:visible");
    assert.equal(await cards.count(),3,"before migration only founder and active duties listed");
    assert.equal(await cards.first().getAttribute("data-founder"),"true");
    assert.equal(await p.getByText("@qa_editor_iki",{exact:true}).count(),0);
    assert.equal(await p.getByText("@qa_banned",{exact:true}).count(),0);
    assert.equal(await p.getByText("@qa_suspended",{exact:true}).count(),0);
    console.log("Missing migration fallback / existing active staff only PASS");
  });
} finally {await browser.close();}
