import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cookie,userA,userB} from './fixtures/reading-discussion-session.mjs';
const base='http://localhost:3198',detail=base+'/manga/qa-panel',chap=base+'/paneller/qa-panel/10.1';
const b=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote']});
const errors=[];
async function create(id){
 const c=await b.newContext({viewport:{width:390,height:844}});
 if(id)await c.addCookies([cookie(id)]);
 await c.route('https://cdn.toontaku.com/**',r=>{
  if(!r.request().url().startsWith('https://cdn.toontaku.com/series/qa-panel/'))return r.abort();
  return r.fulfill({status:200,contentType:'image/webp',body:readFileSync('public/cover-1.webp')});
 });
 await c.route('https://abcdefghijklmnopqrst.supabase.co/**',r=>r.abort());
 await c.routeWebSocket('wss://abcdefghijklmnopqrst.supabase.co/**',ws=>ws.close());
 const p=await c.newPage();p.setDefaultTimeout(18000);p.on('pageerror',e=>errors.push(String(e)));return p;
}
const rail=p=>p.getByRole('region',{name:'Kaldığın Yerden Devam Et'});
try{
 const a=await create(userA),b2=await create(userB),g=await create(null);
 for(const p of [a,b2,g]){await p.goto(base);assert.equal(await rail(p).count(),0);}
 await a.goto(detail);await a.getByRole('link',{name:'İlk bölümü oku'}).click();await a.waitForURL(chap);
 await a.getByLabel('Sayfaya git').selectOption('2');
 await a.waitForFunction(()=>document.querySelector('[data-panel="2"] img')?.complete);
 const r=await a.waitForResponse(r=>r.url().endsWith('/api/mutate')&&r.request().postData()?.includes('"op":"panelProgress"')&&r.request().postData()?.includes('"page":1'),{timeout:18000});
 assert.equal(r.status(),200);
 const payload=r.request().postDataJSON();
 const cross=await b2.evaluate(async payload=>(await fetch('/api/mutate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)})).status,{...payload,expectedMember:userB,time:Date.now()});assert.equal(cross,403);
 await a.goto(base);await rail(a).waitFor();assert.ok(await rail(a).getByText('QA Panel Hikâyesi',{exact:true}).isVisible());assert.ok((await rail(a).locator('a[href*="/paneller/qa-panel/10.1"]').count())>=1);
 await a.goto(detail);await a.getByRole('link',{name:/Kaldığın yerden devam et/i}).click();await a.waitForURL(chap);
 await a.waitForFunction(()=>document.querySelector('select[aria-label="Sayfaya git"]')?.value==='2');
 const a2=await create(userA);await a2.goto(base);await rail(a2).waitFor();await rail(a2).locator('a[href*="/paneller/qa-panel/10.1"]').first().click();await a2.waitForURL(chap);
 await a2.waitForFunction(()=>document.querySelector('select[aria-label="Sayfaya git"]')?.value==='2');
 for(const p of [b2,g]){await p.reload();assert.equal(await rail(p).count(),0);}
 // Both 10.1 and 10.10 must remain separate identities.
 await a.goto(detail);assert.equal(await a.locator('a[href="/paneller/qa-panel/10.1"]').count()>0,true);assert.equal(await a.locator('a[href="/paneller/qa-panel/10.10"]').count()>0,true);
 await a2.context().close();await a.goto(base);await rail(a).waitFor();await rail(a).getByLabel('Okuma işlemleri').click();a.once('dialog',d=>d.accept());await rail(a).getByRole('button',{name:'Okuma geçmişini sil'}).click();await rail(a).waitFor({state:'hidden'});await a.reload();assert.equal(await rail(a).count(),0);
 assert.deepEqual(errors,[]);console.log('PASS owned-fixture panel to member progress; same-account device restore, cross-account ticket denied, guest and other member excluded; distinct labels; delete clears rail');
}finally{await b.close();}
