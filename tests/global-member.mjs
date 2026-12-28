import {chromium} from "playwright-core";
import assert from "node:assert/strict";
const base=process.env.UI_BASE||"http://127.0.0.1:3281";
const cookie=process.env.MOE_TEST_COOKIE;
if(!cookie)throw Error("Use a synthetic local account cookie, never production user data.");
const split=cookie.indexOf("=");
const browser=await chromium.launch({executablePath:process.env.CHROME||"/usr/bin/chromium",args:["--no-sandbox"]});
const member=await browser.newContext({viewport:{width:1440,height:900}}),guest=await browser.newContext({viewport:{width:1440,height:900}});
await member.addCookies([{name:cookie.slice(0,split),value:cookie.slice(split+1),url:base}]);
for(const c of [guest,member])await c.route("https://abcdefghijklmnopqrst.supabase.co/**",r=>r.abort());
try{
  const gp=await guest.newPage(),mp=await member.newPage();
  const notAdmin=async(p)=>{
    assert.equal(await p.locator('a[href="/yonetim"]').count(),0,"ordinary session no management link");
    assert.equal(await p.getByRole("button",{name:"Yönetim Paneli",exact:true}).count(),0);
  };
  const geometry=async(p)=>p.evaluate(()=>({
    nav:document.querySelector(".global-navbar").getBoundingClientRect().height,
    footer:document.querySelector(".global-footer").getBoundingClientRect().height,
    logo:document.querySelector(".global-navbar .logo img").clientWidth,
  }));
  for(const p of [gp,mp]){await p.goto(base+"/profil",{waitUntil:"domcontentloaded"});await p.locator(".global-footer").waitFor();await p.evaluate(()=>document.fonts.ready);await notAdmin(p);}
  await mp.getByRole("navigation",{name:"Profil bölümleri"}).waitFor({timeout:15000});
  await gp.getByRole("button",{name:"Oturum aç",exact:true}).waitFor({timeout:15000});
  assert.deepEqual(await geometry(mp),await geometry(gp),"guest and member shell dimensions match");
  const profileNav=mp.getByRole("navigation",{name:"Profil bölümleri"});
  for(const [path,label] of [["/profil?sekme=favorites","Favoriler"],["/profil?sekme=reviews","Değerlendirmelerim"],["/profil?sekme=planned","Okuma Listem"]]){
    await mp.locator('.global-footer a[href="'+path+'"]').click();await mp.waitForURL(base+path);
    await profileNav.getByRole("button",{name:label,exact:true}).waitFor();
    await mp.waitForFunction((label)=>[...document.querySelectorAll('nav[aria-label="Profil bölümleri"] button')].some(x=>x.textContent.trim()===label&&x.getAttribute("aria-pressed")==="true"),label);
  }
  for(const p of [gp,mp]){
    await p.setViewportSize({width:390,height:844});
    await p.locator('button[aria-label="Menü"]').click();
    await p.locator(".drawer").waitFor();
    await notAdmin(p);
    assert.equal(await p.locator('.dock a[href="/yonetim"]').count(),0);
    await p.keyboard.press("Escape");
    await p.locator('.moe-footer-toggle[aria-controls="moe-footer-account"]').click();
    await notAdmin(p);
    await p.locator('.moe-footer-toggle[aria-controls="moe-footer-account"]').click();
  }
  await gp.goto(base+"/oku/test-manga/11111111-1111-4111-8111-111111111111",{waitUntil:"domcontentloaded"});
  await gp.getByText("Okumak için oturum aç.",{exact:true}).waitFor();
  assert.equal(await gp.locator(".global-navbar,.global-footer,.dock").count(),0);
  await member.clearCookies();
  const reload=mp.waitForEvent("load");
  await mp.evaluate(()=>window.dispatchEvent(new Event("moe:account-changed")));
  await reload;
  await mp.getByRole("button",{name:"Oturum aç",exact:true}).waitFor({timeout:15000});
  assert.equal(await mp.locator(".global-footer a[href='/profil?sekme=reviews']").count(),0);
  await notAdmin(mp);
  console.log("Guest and ordinary member: equal shell geometry, no admin links / drawer / dock, same-path profile tabs, private identity boundary reload, isolated locked reader verified.");
}finally{await browser.close();}
