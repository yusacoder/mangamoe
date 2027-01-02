import {chromium,webkit} from 'playwright-core';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {mkdirSync} from 'node:fs';
import {cookie,userA,userB} from './fixtures/reading-discussion-session.mjs';

// Exercise production UI only against a local synthetic database. The staff
// fixture resolves two real local SQL actors (founder and ordinary member).
const port=3204,base=`http://localhost:${port}`;
const fixture=fileURLToPath(new URL('./fixtures/staff-db.cjs',import.meta.url));
const env={...process.env,MOE_PROJECT_REF:'abcdefghijklmnopqrst',MOE_SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',MOE_PUBLISHABLE_KEY:'qa-public-only',MOE_SECRET_KEY:'qa-server-only',MOE_IMPORT_HOSTS:'images.example.org',MOE_QA_PANEL_FIXTURE:'false',NODE_OPTIONS:'--require='+fixture};
delete env.VERCEL;delete env.VERCEL_ENV;delete env.MOE_FOUNDER_IPS;
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','localhost','--port',String(port)],{env,stdio:'inherit'});
let browser;
const shots=process.env.SHOTS;if(shots)mkdirSync(shots,{recursive:true});
const extra=['/liderler','/kutuphanem','/gecmis','/talepler','/magaza','/ekip','/basvuru'];
const errors=[];
const newPage=async(id)=>{
 const context=await browser.newContext({viewport:{width:1440,height:860},serviceWorkers:'block'});
 await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
 await context.routeWebSocket('**/*',ws=>ws.close());
 if(id){const session=cookie(id);session.url=base;await context.addCookies([session]);}
 const page=await context.newPage();page.setDefaultTimeout(18000);page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(base+'/sss',{waitUntil:'domcontentloaded'});
 await page.locator('.global-navbar').waitFor();await page.evaluate(()=>document.fonts.ready);
 return {page,context};
};
const trigger=page=>page.locator('.global-navbar button[aria-controls][aria-expanded]').filter({hasText:'Keşfet'});
const region=page=>page.locator('.global-navbar [aria-label="Keşfet bağlantıları"]');
const opened=async page=>{await trigger(page).click();await page.waitForFunction(()=>document.querySelector('.global-navbar [aria-label="Keşfet bağlantıları"]')?.getAttribute('data-open')==='true');await page.waitForFunction(()=>{const menu=document.querySelector('.global-navbar [aria-label="Keşfet bağlantıları"]'),box=menu?.getBoundingClientRect(),header=document.querySelector('.global-navbar')?.getBoundingClientRect();return !!box&&!!header&&box.top>=header.bottom+6&&Number(getComputedStyle(menu).opacity)>.99;});};
const closed=async page=>{await page.waitForFunction(()=>document.querySelector('.global-navbar [aria-label="Keşfet bağlantıları"]')?.getAttribute('data-open')==='false');await page.waitForTimeout(310);assert.equal(await region(page).getAttribute('inert'),'');};
const checkLinks=async(page,admin=false)=>{
 for(const path of extra){const option=page.locator(`.global-navbar nav a[href="${path}"], .global-navbar [aria-label="Keşfet bağlantıları"] a[href="${path}"]`);assert.equal(await option.count(),1,`shortcut ${path}`);assert.ok(await option.isVisible(),`visible shortcut ${path}`);}
 assert.equal(await region(page).locator('a[href="/yonetim"]').count(),admin?1:0,'role-based management shortcut');
};
try{
 let ready=false;
 for(let i=0;i<45;i++){try{if((await fetch(base+'/sss')).ok){ready=true;break}}catch{}await sleep(1000);}
 assert.ok(ready,'synthetic server available');
 browser=process.env.WEBKIT==='1'?await webkit.launch(process.env.WEBKIT_BIN?{executablePath:process.env.WEBKIT_BIN}:{}):await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote']});
 const {page:g,context:guest}=await newPage();
 for(const width of [941,1024,1280,1440,1920]){
  await g.setViewportSize({width,height:860});await g.waitForTimeout(140);
  assert.ok(await trigger(g).isVisible());assert.equal(await trigger(g).getAttribute('aria-expanded'),'false');
  assert.ok(await g.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await opened(g);await checkLinks(g);
  if(width>=1440)assert.ok(await g.locator('.global-navbar nav a[href="/talepler"]').isVisible(),'main request link promoted');
  if(width>=1920)for(const path of ['/talepler','/liderler','/magaza','/ekip','/basvuru'])assert.ok(await g.locator(`.global-navbar nav a[href="${path}"]`).isVisible(),`wide shortcut ${path}`);
  if(shots&&[941,1440].includes(width))await g.screenshot({path:`${shots}/desktop-explore-${width}.png`,animations:'disabled'});
  const geometry=await region(g).evaluate(panel=>{
   const nav=document.querySelector('.global-navbar'),primary=nav.querySelector('nav'),r=panel.getBoundingClientRect(),header=nav.getBoundingClientRect(),button=panel.previousElementSibling.getBoundingClientRect();
   return {x:r.x,right:r.right,y:r.y,bottom:r.bottom,headerBottom:header.bottom,headerH:header.height,buttonLeft:button.left,buttonRight:button.right,navW:primary.clientWidth,navScroll:primary.scrollWidth,width:innerWidth,height:innerHeight,rootWidth:document.documentElement.scrollWidth};
  });
  assert.ok(geometry.x>=-1&&geometry.right<=geometry.width+1&&geometry.y>=geometry.headerBottom&&geometry.bottom<=geometry.height+1,JSON.stringify(geometry));
  assert.ok(geometry.buttonLeft>=0&&geometry.buttonRight<=geometry.width&&geometry.headerH===68&&geometry.navScroll<=geometry.navW+1&&geometry.rootWidth<=geometry.width+1,JSON.stringify(geometry));
  for(const path of ['/','/mangalar','/turler','/populer','/haberler'])assert.ok(await g.locator(`.global-navbar nav a[href="${path}"], .global-navbar [aria-label="Keşfet bağlantıları"] a[href="${path}"]`).first().isVisible(),`configured link ${path} available`);
  await g.keyboard.press('Escape');await closed(g);assert.equal(await trigger(g).evaluate(el=>document.activeElement===el),true);
  console.log('desktop width',width,'fit, shortcut visibility, dropdown geometry, Escape PASS');
 }
 await trigger(g).focus();await g.keyboard.press('Enter');await region(g).locator('a').first().waitFor();
 assert.equal(await trigger(g).getAttribute('aria-expanded'),'true');
 await g.keyboard.press('Tab');assert.equal(await g.evaluate(()=>document.activeElement?.closest('[aria-label="Keşfet bağlantıları"]')!==null),true);
 await g.keyboard.press('Escape');await closed(g);
 await trigger(g).focus();await g.keyboard.press('ArrowDown');await region(g).locator('a').first().waitFor();
 await g.waitForFunction(()=>document.activeElement?.closest('[aria-label="Keşfet bağlantıları"]')!==null);
 assert.equal(await g.evaluate(()=>document.activeElement.tagName),'A');
 await g.keyboard.press('Escape');await closed(g);
 await opened(g);await g.locator('main h1').first().click();await closed(g);
 await opened(g);await g.locator('.global-navbar nav a[href="/liderler"], .global-navbar [aria-label="Keşfet bağlantıları"] a[href="/liderler"]').click();await g.waitForURL(base+'/liderler');await closed(g);
 await opened(g);assert.equal(await g.locator('.global-navbar nav a[href="/liderler"], .global-navbar [aria-label="Keşfet bağlantıları"] a[href="/liderler"]').getAttribute('aria-current'),'page');
 await g.setViewportSize({width:390,height:844});await closed(g);assert.equal(await trigger(g).isVisible(),false);assert.equal(await g.locator('.dock').locator('a').count(),5);
 await g.getByRole('button',{name:'Menü',exact:true}).click();await g.locator('.drawer').waitFor();for(const path of ['/talepler','/magaza','/liderler','/ekip','/basvuru'])assert.equal(await g.locator(`.drawer a[href="${path}"]`).count(),1);await g.keyboard.press('Escape');
 await guest.close();
 for(const [id,admin] of [[userB,false],[userA,true]]){
  const {page,context}=await newPage(id);await opened(page);await checkLinks(page,admin);
  if(!admin)assert.equal(await page.locator('.global-navbar a[href="/yonetim"]').count(),0);
  await page.keyboard.press('Escape');await closed(page);
  await page.setViewportSize({width:390,height:844});
  assert.equal(await trigger(page).isVisible(),false);
  assert.equal(await page.locator('.dock a[href="/yonetim"]').count(),admin?1:0);
  await context.close();console.log('synthetic',admin?'founder':'ordinary member','desktop/mobile permissions PASS');
 }
 assert.deepEqual(errors,[]);
 console.log('Desktop Keşfet responsive, keyboard, outside click, active route and mobile compatibility PASS');
}finally{await browser?.close();server.kill();}
