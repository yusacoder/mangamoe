/* Full-width comment rail regression on the real detail route, using only an
   isolated synthetic database. Run after next build. */
import {chromium,webkit} from "playwright-core";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {setTimeout as sleep} from "node:timers/promises";
import {cookie,userA,userB} from "./fixtures/reading-discussion-session.mjs";

const port=3196,base="http://localhost:"+port,detail=base+"/manga/qa-story";
const mock=fileURLToPath(new URL("./fixtures/reading-discussion-db.cjs",import.meta.url));
const env={...process.env,MOE_PROJECT_REF:"abcdefghijklmnopqrst",MOE_SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",MOE_PUBLISHABLE_KEY:"qa-public-only",MOE_SECRET_KEY:"qa-server-only",MOE_IMPORT_HOSTS:"images.example.org",MOE_QA_PANEL_FIXTURE:"false",NODE_OPTIONS:"--require="+mock};
delete env.VERCEL;delete env.VERCEL_ENV;
const server=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","localhost","--port",String(port)],{env,stdio:"inherit"});
let browser;
try{
  let ready=false;
  for(let i=0;i<35;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await sleep(1000);}
  assert.ok(ready,"local fixture server unavailable");
  browser=process.env.WEBKIT_BIN?await webkit.launch({executablePath:process.env.WEBKIT_BIN}):await chromium.launch({executablePath:process.env.CHROME||"/usr/bin/chromium",args:["--no-sandbox","--disable-dev-shm-usage","--no-zygote"]});
  const contexts=await Promise.all([userA,userB].map(async user=>{
    const ctx=await browser.newContext({viewport:{width:390,height:844}});
    await ctx.addCookies([{...cookie(user),url:base}]);
    if(!process.env.WEBKIT_BIN)await ctx.grantPermissions(["clipboard-read","clipboard-write"],{origin:base});
    await ctx.route("https://abcdefghijklmnopqrst.supabase.co/**",r=>r.abort());
    await ctx.routeWebSocket("wss://abcdefghijklmnopqrst.supabase.co/**",s=>s.close());
    return ctx;
  }));
  const [a,b]=await Promise.all(contexts.map(c=>c.newPage()));
  const errors=[];
  for(const p of [a,b]){p.setDefaultTimeout(15000);p.on("pageerror",e=>errors.push(String(e)));}
  const section=p=>p.getByRole("region",{name:"Yorumlar ve Değerlendirmeler"});
  const composer=p=>section(p).getByRole("textbox",{name:"Bu manga hakkında ne düşünüyorsun?"});
  async function load(p){await p.goto(detail);await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await composer(p).waitFor();}
  await load(a);
  await section(a).getByRole("button",{name:"5 yıldız",exact:true}).click();
  await a.waitForFunction(()=>document.querySelector('button[aria-label="5 yıldız"]')?.getAttribute("aria-pressed")==="true");
  const body="Kısa yerel yorum";
  await composer(a).fill(body);
  await composer(a).press("Control+Enter");
  await a.getByText(body,{exact:true}).waitFor();
  const card=section(a).locator("article").filter({has:a.getByText(body,{exact:true})}).first();
  assert.equal(await card.getByRole("link",{name:"@qa_alpha"}).getAttribute("href"),"/profil/qa_alpha");
  assert.ok(await card.locator("time").textContent());
  assert.equal(await card.locator('[aria-label="5 yıldız"]').textContent(),"★★★★★");
  const widths=[320,360,390,430,768,1024,1366,1920];
  for(const width of widths){
    await a.setViewportSize({width,height:844});
    const sectionBox=await section(a).boundingBox();
    const box=await card.boundingBox();
    assert.ok(box&&sectionBox, "comment visible");
    assert.ok(Math.abs(box.x-sectionBox.x)<2&&Math.abs(box.width-sectionBox.width)<3,"card fills entire comment section at "+width);
    const rail=await card.evaluate(el=>{
      const header=el.querySelector(":scope > div");
      const author=header?.children[1];
      const avatar=header?.firstElementChild;
      const text=el.querySelector(":scope > p");
      if(!author||!avatar||!text)throw Error("comment elements unavailable");
      return {author:author.getBoundingClientRect().x,avatar:avatar.getBoundingClientRect().right,body:text.getBoundingClientRect().x,margin:getComputedStyle(el).marginBlockStart,height:el.getBoundingClientRect().height};
    });
    assert.ok(Math.abs(rail.author-rail.body)<2&&rail.body>rail.avatar,"body aligns right of avatar at "+width);
    assert.equal(rail.margin,"0px");
    assert.ok(rail.height<210,"short comment does not have excessive vertical spacing at "+width);
    const menu=card.locator("summary[aria-label='Yorum işlemleri']");
    await menu.click();
    const copy=card.getByRole("button",{name:"Bağlantıyı kopyala",exact:true});
    assert.equal(await copy.count(),1);
    if(width===320&&!process.env.WEBKIT_BIN){
      await copy.click();
      const id=await card.getAttribute("id");
      await a.waitForFunction(async href=>await navigator.clipboard.readText()===href,detail+"#"+id);
    }
    const bounds=await card.getByRole("button",{name:"Düzenle",exact:true}).boundingBox();
    assert.ok(bounds&&bounds.x>=0&&bounds.x+bounds.width<=width+1,"actions stay inside viewport at "+width);
    await menu.click();
    assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"no page overflow at "+width);
    console.log("Comment layout width",width,"PASS");
  }
  await b.setViewportSize({width:320,height:844});
  await load(b);
  const other=section(b).locator("article").filter({has:b.getByText(body,{exact:true})}).first();
  await other.getByRole("button",{name:"Yanıtla",exact:true}).click();
  const reply=section(b).getByRole("textbox",{name:/kullanıcısına yanıt ver/});
  const long="Çokuzunkelime".repeat(45);
  await reply.fill(long);
  await reply.press("Control+Enter");
  await b.getByText(long,{exact:true}).waitFor();
  assert.ok(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"long nested reply wraps within 320px");
  const ownMenu=section(b).locator("article").filter({has:b.getByText(long,{exact:true})}).last().locator("summary[aria-label='Yorum işlemleri']");
  await ownMenu.click();
  assert.ok(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"nested reply actions fit");
  assert.deepEqual(errors,[]);
  console.log("Full-width comment rail, manageable spacing, touch controls, long nested reply and menus PASS");
}finally{await browser?.close();server.kill();}
