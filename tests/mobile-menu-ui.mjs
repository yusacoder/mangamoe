import { chromium, webkit } from 'playwright-core';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

// Synthetic catalog, no actual credentials or member data.
const live = process.env.UI_BASE;
const base = live || 'http://127.0.0.1:4189';
const env = { ...process.env, MOE_PROJECT_REF:'abcdefghijklmnopqrst', MOE_SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co', MOE_PUBLISHABLE_KEY:'qa-public-only', MOE_SECRET_KEY:'qa-server-only', NODE_OPTIONS:'--require='+fileURLToPath(new URL('./fixtures/reading-discussion-db.cjs',import.meta.url)) };
delete env.VERCEL; delete env.VERCEL_ENV;
const server = live ? null : spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','4189'],{env,stdio:'inherit'});
let browser;
try {
  if (server) {
    let ready=false;
    for(let i=0;i<30;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await sleep(1000);}
    assert.ok(ready,'fixture server ready');
  }
  browser=process.env.WEBKIT==='1'?await webkit.launch(process.env.WEBKIT_BIN?{executablePath:process.env.WEBKIT_BIN}:{}):await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote']});
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,serviceWorkers:'block'});
  if(!live) await context.route('**/*',route=>{
    const url=route.request().url();
    if(url.startsWith(base+'/')||url===base)return route.continue();
    if(url.startsWith('https://images.example.org/'))return route.fulfill({status:200,contentType:'image/webp',body:readFileSync('public/cover-0.webp')});
    return route.abort();
  });
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  for(const width of [320,390,414,820,940]){
    await page.setViewportSize({width,height:844});
    assert.equal((await page.goto(base,{waitUntil:'domcontentloaded'})).status(),200);
    const trigger=page.getByRole('button',{name:'Menü',exact:true});
    await trigger.click();
    const menu=page.getByRole('dialog',{name:'Menü',exact:true});
    await menu.waitFor();
    const style=await menu.evaluate(el=>{
      const surface=getComputedStyle(el),back=getComputedStyle(el.parentElement),rect=el.getBoundingClientRect();
      return {color:surface.backgroundColor,opacity:surface.opacity,filter:surface.filter,blur:back.backdropFilter||back.webkitBackdropFilter,veil:back.backgroundColor,scrollWidth:document.documentElement.scrollWidth,width:innerWidth,menuWidth:rect.width};
    });
    assert.equal(style.color,'rgba(0, 0, 0, 0.4)');
    assert.equal(style.veil,'rgba(0, 0, 0, 0)');
    assert.match(style.blur,/blur\(20px\)/);
    assert.equal(style.opacity,'1');assert.equal(style.filter,'none');
    assert.ok(style.scrollWidth<=style.width);assert.ok(style.menuWidth<=width);
    assert.equal(await menu.locator('a[href="/yonetim"]').count(),0,'guest admin link not exposed');
    assert.ok(await menu.getByRole('link',{name:'Haberler',exact:true}).isVisible());
    if(width===390&&process.env.SHOTS){await page.waitForTimeout(400);await page.screenshot({path:process.env.SHOTS});}
    await page.keyboard.press('Escape');await menu.waitFor({state:'detached'});
    assert.ok(await trigger.evaluate(el=>document.activeElement===el),'focus restored');
    await trigger.click();await menu.getByRole('link',{name:'Haberler',exact:true}).click();
    await page.waitForURL('**/haberler');await menu.waitFor({state:'detached'});
    console.log(`mobile ${width}: glass, menu navigation, focus PASS`);
  }
  await page.setViewportSize({width:1440,height:900});await page.goto(base,{waitUntil:'domcontentloaded'});
  assert.equal(await page.getByRole('button',{name:'Menü',exact:true}).isVisible(),false);
  await page.getByRole('button',{name:'Ara',exact:true}).click();
  const search=page.getByRole('dialog',{name:'Ara',exact:true});await search.waitFor();
  assert.equal(await search.evaluate(el=>el.parentElement.classList.contains('menuVeil')),false);
  await search.getByRole('button',{name:'Kapat'}).click();await search.waitFor({state:'detached'});
  assert.deepEqual(errors,[]);console.log('desktop search unchanged, no uncaught errors PASS');
} finally { await browser?.close(); server?.kill(); }
