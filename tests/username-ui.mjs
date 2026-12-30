import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {setTimeout as sleep} from "node:timers/promises";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright-core";
import {cookie,userA,userB} from "./fixtures/reading-discussion-session.mjs";

const base="http://localhost:3214";
const mock=fileURLToPath(new URL("./fixtures/username-db.cjs",import.meta.url));
const env={...process.env,MOE_PROJECT_REF:"abcdefghijklmnopqrst",MOE_SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",MOE_PUBLISHABLE_KEY:"qa-public-only",MOE_SECRET_KEY:"qa-server-only",NODE_OPTIONS:"--require="+mock};
delete env.VERCEL;delete env.VERCEL_ENV;
const server=spawn(process.execPath,["node_modules/next/dist/bin/next",process.env.USERNAME_DEV==="1"?"dev":"start","--hostname","localhost","--port","3214",...(process.env.USERNAME_DEV==="1"?["--webpack"]:[])],{env,stdio:"inherit"});
let browser;
async function context(width,id){
 const c=await browser.newContext({viewport:{width,height:844},hasTouch:width<768});
 await c.route("https://**",route=>route.abort());
 await c.routeWebSocket("wss://**",ws=>ws.close());
 if(id)await c.addCookies([{...cookie(id),url:base}]);
 return c;
}
try{
 let ready=false;
 for(let i=0;i<60;i++){
  try{if((await fetch(base+"/profil")).ok){ready=true;break;}}catch{}
  await sleep(1000);
 }
 if(!ready)throw Error("Local QA server unavailable");
 browser=await chromium.launch({executablePath:process.env.CHROME||"/tmp/chromium",args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]});
 const guest=await context(390), p=await guest.newPage();
 p.setDefaultTimeout(45000);
 await p.goto(base+"/profil?kayit=1");
 const handle=p.locator('input[name="username"]');
 await handle.waitFor();
 // Ensure hydration by exercising the password toggle before testing input.
 const reveal=p.getByRole("button",{name:"Göster",exact:true});
 const concealed=p.getByRole("button",{name:"Gizle",exact:true});
 for(let i=0;i<30 && !(await concealed.isVisible());i++){
   if(await reveal.isVisible())await reveal.click();
   await sleep(150);
 }
 await concealed.waitFor();
 await handle.fill("İŞIK_ı");
 await p.waitForFunction(()=>document.querySelector('input[name="username"]')?.value==="isik_i");
 assert.equal(await handle.inputValue(),"isik_i");
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await guest.close();
 const signed=await context(1366,userA), a=await signed.newPage();
 a.setDefaultTimeout(45000);
 await a.goto(base+"/profil/QA_ALPHA?sekme=edit");
 await a.waitForURL("**/profil/qa_alpha?sekme=edit");
 const name=a.locator('input[name="username"]');
 await name.waitFor();
 const nav=a.getByRole("navigation",{name:"Profil bölümleri"});
 const overview=nav.getByRole("button",{name:"Genel Bakış",exact:true});
 for(let i=0;i<20&&await overview.getAttribute("aria-pressed")!=="true";i++){await overview.click();await sleep(150);}
 assert.equal(await overview.getAttribute("aria-pressed"),"true","profile is hydrated");
 await nav.getByRole("button",{name:"Profili düzenle",exact:true}).click();
 await name.waitFor();
 const button=a.getByRole("button",{name:"Kullanıcı adını kaydet",exact:true});
 await name.fill("QA_BETA");
 assert.equal(await name.inputValue(),"qa_beta");
 assert.equal(await name.evaluate(e=>e.checkValidity()),true);
 const rejected=await Promise.all([a.waitForResponse(r=>r.url().endsWith("/api/username")),button.click()]);
 assert.equal(rejected[0].status(),409);
 await button.waitFor();
 assert.equal(new URL(a.url()).pathname,"/profil/qa_alpha");
 const result=await a.evaluate(async id=>{
  const response=await fetch("/api/username",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({op:"rename",username:"forbidden",expectedMember:id})});
  return response.status;
 },userB);
 assert.equal(result,403,"a stale/account-switch mutation must be rejected");
 await name.fill("NewİŞIK");
 const accepted=await Promise.all([a.waitForResponse(r=>r.url().endsWith("/api/username")),button.click()]);
 assert.equal(accepted[0].status(),200);
 await a.waitForURL("**/profil/newisik?sekme=edit");
 await a.getByRole("heading",{name:"newisik",exact:true}).waitFor();
 await a.goto(base+"/profil/qa_alpha?sekme=edit");
 await a.waitForURL("**/profil/newisik?sekme=edit");
 await a.setViewportSize({width:390,height:844});
 assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await signed.close();
 console.log("Username browser fixture passed: Turkish/uppercase input, old URL redirect, duplicate rejection, stale account rejection, saved rename, previous URL and mobile geometry.");
}finally{await browser?.close();server.kill();}
