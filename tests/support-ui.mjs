import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import {defaultSupport} from "../lib/support.ts";
const browser=await chromium.launch({executablePath:process.env.CHROME||"/tmp/chromium",args:["--no-sandbox","--disable-dev-shm-usage"]});
const origin=process.env.UI_BASE||"http://127.0.0.1:3226";
const sizes=[320,375,390,414,430,768,1024,1280,1440,1920,2560];
try{
 const links=new Set();
 for(const width of sizes){
  const page=await browser.newPage({viewport:{width,height:width<800?750:900},deviceScaleFactor:width<800?3:2,hasTouch:width<800});
  const requests=[];
  page.on("request",r=>{if(r.url().includes("/api/support"))requests.push(r)});
  await page.goto(origin,{waitUntil:"networkidle",timeout:60000});
  assert.equal(requests.length,0);
  await page.getByRole("button",{name:"MOE Destek penceresini aç"}).click();
  const dialog=page.getByRole("dialog",{name:"MOE Destek"});
  await dialog.getByRole("heading",{name:"Sana nasıl yardımcı olabiliriz?"}).waitFor({timeout:20000});
  assert.equal(await dialog.locator("textarea,input,button[aria-label='Gönder']").count(),0);
  assert.equal(await dialog.evaluate(el=>{const panel=el.parentElement.getBoundingClientRect(),footer=el.querySelector("footer").getBoundingClientRect();return footer.bottom<=panel.bottom+1&&footer.top>=panel.top}),true,"support footer is clipped");
  for(const category of defaultSupport.categories){
   await dialog.getByRole("button",{name:category.name,exact:false}).click({force:true});
   await dialog.getByRole("heading",{name:category.name,exact:true}).waitFor();
   for(const question of category.questions){
    await dialog.getByRole("button",{name:question.question,exact:true}).click({force:true});
    const answer=dialog.locator("article");
    await answer.getByRole("heading",{name:question.question,exact:true}).waitFor();
    assert.ok((await answer.innerText()).trim().length>question.question.length);
    if(question.link){
     const href=await answer.locator("a").getAttribute("href");
     assert.ok(href);if(href.startsWith("/"))links.add(href);
    }
    assert.equal(await dialog.evaluate(el=>{const b=el.getBoundingClientRect();return b.right<=innerWidth&&b.left>=0&&b.bottom<=innerHeight&&b.top>=0}),true);
    await dialog.getByRole("button",{name:"Sorulara dön"}).click({force:true});
   }
   await dialog.getByRole("button",{name:"Kategorilere dön"}).click({force:true});
  }
  assert.equal(requests.filter(r=>r.method()==="GET").length,1);
  assert.equal(requests.filter(r=>r.method()==="POST").length,0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(width<800){const dock=page.locator(".dock");const launcher=page.getByRole("button",{name:"MOE Destek penceresini kapat"});if(await dock.isVisible())assert.ok((await launcher.boundingBox()).y+(await launcher.boundingBox()).height<=(await dock.boundingBox()).y);}
  if([320,390,1440].includes(width))await page.screenshot({path:"/tmp/moe-help-"+width+".png"});
  await dialog.getByRole("button",{name:"Kapat",exact:true}).click();
  await page.getByRole("button",{name:"MOE Destek penceresini aç"}).click();
  await dialog.getByRole("heading",{name:"Sana nasıl yardımcı olabiliriz?"}).waitFor();
  assert.equal(requests.length,1);
  await page.close();
  console.log(width,"50/50 answers, 8 categories, no per-click network, bounds verified");
 }
 const context=await browser.newContext();
 for(const href of links){const response=await context.request.get(origin+href);assert.equal(response.status(),200,"broken link: "+href);}
 const removed=await context.request.post(origin+"/api/support",{data:{category:"Teknik"}});assert.equal(removed.status(),405);
 console.log("Working internal links:",[...links].join(", "),"; legacy POST 405");
 await context.close();
}finally{await browser.close()}
