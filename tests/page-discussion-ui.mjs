import {chromium,webkit} from "playwright-core";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {cookie,userA,userB} from "./fixtures/reading-discussion-session.mjs";
const base="http://localhost:3197";
const path="/oku/qa-story/11111111-1111-4111-8111-111111111111";
const browser=process.env.WEBKIT_BIN?await webkit.launch({executablePath:process.env.WEBKIT_BIN}):await chromium.launch({executablePath:process.env.CHROME||"/usr/bin/chromium",args:["--no-sandbox","--disable-dev-shm-usage","--no-zygote"]});
const contexts=await Promise.all([userA,userB,undefined].map(async user=>{
 const c=await browser.newContext({viewport:{width:390,height:844}});
 if(user)await c.addCookies([cookie(user)]);
 // Every image and authenticated backend response uses our local fixture.
 for(const route of ["https://images.example.org/**","https://cdn.toontaku.com/**"])
  await c.route(route,r=>r.fulfill({status:200,contentType:"image/webp",body:readFileSync("public/cover-0.webp")}));
 await c.route("**/*",r=>new URL(r.request().url()).origin===base||["images.example.org","cdn.toontaku.com"].includes(new URL(r.request().url()).hostname)?r.fallback():r.abort());
 return c;
}));
const [a,b,g]=await Promise.all(contexts.map(c=>c.newPage()));
const errors=[];for(const p of [a,b,g]){p.setDefaultTimeout(15000);p.on("pageerror",e=>errors.push(String(e)))}
const open=async p=>{const btn=p.getByRole("button",{name:/^Yorumlar(?: \(\d+\))?$/});await btn.waitFor();await btn.click();await p.getByRole("dialog",{name:"Manga yorumları"}).waitFor();};
const dialog=p=>p.getByRole("dialog",{name:"Manga yorumları"});
const scope=async(p,title)=>{await dialog(p).getByRole("button",{name:title,exact:true}).click();};
const count=async(p,expected)=>{await dialog(p).getByRole("heading",{name:"Yorumlar ("+expected+")",exact:true}).waitFor();};
const post=async(p,body)=>await p.evaluate(async data=>{const r=await fetch("/api/discussion",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});return [r.status,await r.json()]},body);
try{
 await a.goto(base+path);await b.goto(base+path);await g.goto(base);
 await a.getByRole("button",{name:"Okuma ayarları",exact:true}).click();await a.locator(".options select").first().selectOption("1");await a.getByRole("button",{name:"Okuma ayarlarını kapat"}).click();
 await a.getByRole("button",{name:"Sonraki sayfa",exact:true}).click();await a.waitForFunction(()=>document.querySelector(".readbottom b")?.textContent?.replace(/\s/g,"")==="2/4");
 const before=await a.locator(".canvas").evaluate(el=>el.scrollTop);
 await open(a);
 await scope(a,"Bu Panele Özel");await count(a,0);
 const text=dialog(a).getByRole("textbox",{name:"Yorum yaz…"});
 await text.fill("Yerel ikinci sayfa yorumu");
 await dialog(a).getByText(/Yorum hedefi: Bölüm 1 · Sayfa 2/).waitFor();
 // Switch category while drafting; the composer explicitly keeps the original scope.
 await scope(a,"Tümü");await dialog(a).getByText(/Yorum hedefi: Bölüm 1 · Sayfa 2/).waitFor();
 const response=a.waitForResponse(r=>r.url().endsWith("/api/discussion")&&r.request().method()==="POST");
 await text.press("Control+Enter");
 const saved=await response;assert.equal(saved.status(),200);
 const payload=saved.request().postDataJSON();assert.equal(payload.scope,"page");assert.ok(payload.pageTicket);
 await dialog(a).getByText("Yerel ikinci sayfa yorumu",{exact:true}).waitFor();
 await dialog(a).getByRole("button",{name:"Yorumları kapat"}).click();
 assert.equal(await a.locator(".canvas").evaluate(el=>el.scrollTop),before);
 assert.equal((await post(b,{...payload,id:crypto.randomUUID(),expectedMember:userB}))[0],403,"account-bound ticket");
 assert.equal((await post(a,{...payload,id:crypto.randomUUID(),pageTicket:payload.pageTicket+"x"}))[0],403,"tampered ticket rejected");
 assert.equal((await post(g,{...payload,id:crypto.randomUUID()}))[0],403,"guest rejected");
 await b.goto(base+path);
 await open(b);await scope(b,"Bu Panele Özel");await count(b,0); // First page
 await scope(b,"Bu Bölüme Özel");await count(b,1);
 // Future page spoiler is hidden behind an explicit disclosure.
 await dialog(b).getByText(/spoiler olabilir/).waitFor();
 const body=dialog(b).getByText("Yerel ikinci sayfa yorumu",{exact:true});
 assert.equal(await body.isVisible(),false);
 await dialog(b).getByText(/spoiler olabilir/).click();await body.waitFor({state:"visible"});
 await dialog(b).getByRole("button",{name:"Yanıtla",exact:true}).click();
 const reply=dialog(b).getByRole("textbox",{name:/kullanıcısına yanıt ver/});
 await reply.fill("Yerel yanıt");await reply.press("Control+Enter");await dialog(b).getByText("Yerel yanıt",{exact:true}).waitFor();
 await a.goto(base+"/profil");await a.getByRole("button",{name:"Yorumlarım",exact:true}).click();
 await a.getByText("Yerel ikinci sayfa yorumu",{exact:true}).waitFor();
 const historyHref=await a.getByRole("link",{name:/QA Özgün Hikâye · Bölüm 1 · Sayfa 2/}).getAttribute("href");
 assert.ok(historyHref.includes("?panel=")&&historyHref.includes("#yorum-"),"profile comment retains stable page deep link");
 await a.goto(base+"/bildirimler");
 const alert=await a.getByRole("link",{name:"Yanıt geldi",exact:true}).getAttribute("href");
 assert.ok(alert.includes("/oku/qa-story/")&&alert.includes("?panel=")&&alert.includes("#yorum-"),"verified reply notification links to page");
 await b.goto(base+"/paneller/qa-panel/10.1");await open(b);await scope(b,"Bu Panele Özel");
 await dialog(b).getByRole("textbox",{name:"Yorum yaz…"}).fill("Harici sayfa yerel yorumu");
 const extResponse=b.waitForResponse(r=>r.url().endsWith("/api/discussion")&&r.request().method()==="POST");
 await dialog(b).getByRole("textbox",{name:"Yorum yaz…"}).press("Control+Enter");
 assert.equal((await extResponse).status(),200);
 await dialog(b).getByText("Harici sayfa yerel yorumu",{exact:true}).waitFor();
 // No horizontal overflow and sheet remains available on requested widths.
 for(const width of [320,360,390,430,768,1366,1920]){
  await b.setViewportSize({width,height:844});
  assert.ok(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"overflow "+width);
  const bounds=await dialog(b).boundingBox();assert.ok(bounds.width<=width);
  console.log("Reader discussion width",width,"PASS");
 }
 await b.keyboard.press("Escape");await dialog(b).waitFor({state:"hidden"});
 assert.deepEqual(errors,[]);
 console.log("Native/external scoped comments, pinned draft, spoof rejection, guest isolation, spoiler, reply and responsive sheet PASS");
}finally{await browser.close()}
