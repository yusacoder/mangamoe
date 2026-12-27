import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import {mkdirSync} from "node:fs";
const origin=process.env.UI_BASE || "http://localhost:3262";
const CHROME=process.env.CHROME || "/usr/bin/chromium";
const shots=process.env.SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath:CHROME,args:["--no-sandbox"]});
const widths=[320,375,390,414,430,768,1024,1280,1440,1920,2560];
const routes=["/","/mangalar","/turler","/populer","/haberler","/profil","/ekip","/kutuphanem","/gecmis","/bildirimler","/hakkimizda","/iletisim","/kosullar","/gizlilik","/kvkk","/telif","/magaza","/liderler","/talepler","/basvuru","/yonetim","/yardim","/sss","/cerezler","/yeni-bolumler","/manga/kizil-yemin","/haberler/okuma-rehberi"];
try{
  const p=await browser.newPage();
  const errors=[];
  p.on("pageerror",e=>errors.push(String(e)));
  for(const route of process.env.VISUAL_FROM ? routes.slice(routes.indexOf(process.env.VISUAL_FROM)) : routes){
    const response=await p.goto(origin+route,{waitUntil:"domcontentloaded"});
    assert.equal(response.status(),200,route);
    await p.locator(".moe-footer").waitFor();
    await p.evaluate(()=>document.fonts.ready);
    await p.waitForTimeout(200);
    for(const width of widths){
      await p.setViewportSize({width,height:width<768?844:900});
      await p.evaluate(()=>document.fonts.ready);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), route+" width "+width);
      if(route==="/"){
        const hero=await p.locator(".hero").boundingBox();
        assert.equal(hero.x,0);
        assert.equal(hero.width,width);
        if(width<680)assert.equal(hero.height,width*1.25);
      }
      const footer=p.locator(".moe-footer");
      assert.equal(await footer.count(),1);
      assert.equal(await footer.locator('a[href="mailto:destek@mangamoe.net"]:visible').count(),1);
      assert.equal(await footer.locator(".moe-footer-column").count(),4);
      assert.equal(await footer.getByText(/Eternal/).count(),0);
      if(shots && [320,390,768,1024,1440,2560].includes(width)){
        await p.screenshot({path:shots+"/"+width+"-"+(route.slice(1).replaceAll("/","-")||"home")+".jpg",type:"jpeg",quality:60});
      }
    }
    console.log(route,widths.length,"sizes OK");
  }
  await p.goto(origin+"/mangalar?format=Manhwa",{waitUntil:"domcontentloaded"});
  assert.equal(await p.locator('select[aria-label="İçerik formatı"]').inputValue(),"Manhwa");
  await p.locator('.moe-footer a[href="/mangalar?format=Manga"]').click();
  await p.waitForURL("**/mangalar?format=Manga");
  assert.equal(await p.locator('select[aria-label="İçerik formatı"]').inputValue(),"Manga");
  await p.goto(origin+"/iletisim#hata");
  assert.equal(await p.locator("#hata a[href^='mailto:destek@mangamoe.net']").count(),1);
  await p.goto(origin+"/sss");
  await p.locator("details summary").first().click();
  assert.equal(await p.locator("details[open]").count(),1);
  assert.deepEqual(errors,[]);
  console.log("Responsive page/width checks passed");
}finally{await browser.close()}
