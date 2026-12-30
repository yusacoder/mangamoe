import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cookie,userA,userB} from './fixtures/reading-discussion-session.mjs';
// This harness only accepts the local synthetic fixture server. Never point at production.
const base='http://localhost:3198', item=base+'/manga/qa-story';
const b=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote']});
const A=await b.newContext(),B=await b.newContext(),G=await b.newContext();
const contexts=[A,B,G],errors=[];
for(const c of contexts){
 await c.route('https://images.example.org/**',r=>r.fulfill({status:200,contentType:'image/webp',body:readFileSync('public/cover-0.webp')}));
 await c.route('https://abcdefghijklmnopqrst.supabase.co/**',r=>r.abort());
 await c.routeWebSocket('wss://abcdefghijklmnopqrst.supabase.co/**',ws=>ws.close());
}
await A.addCookies([cookie(userA)]);await B.addCookies([cookie(userB)]);
const [a,z,g]=await Promise.all(contexts.map(c=>c.newPage()));
for(const p of [a,z,g]){p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(String(e)));p.on('console',m=>{if(m.type()==='error')console.log('console',m.text().slice(0,150));});}
try{
 const resume=p=>p.getByRole('region',{name:'Kaldığın Yerden Devam Et'});
 for(const p of [a,z,g]){await p.goto(base,{waitUntil:'domcontentloaded'});await p.locator('.hero').waitFor();assert.equal(await resume(p).count(),0,'no history no rail');}
 // Server gate, no guest mutation.
 const progress={id:'qa-story',chapter:'11111111-1111-4111-8111-111111111111',page:1,offset:0,time:Date.now(),seen:[0,1],marks:[],seconds:8};
 async function post(p,path,data){return await p.evaluate(async({path,data})=>{const r=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});return [r.status,await r.json()];},{path,data});}
 assert.equal((await post(g,'/api/mutate',{op:'progress',expectedMember:userA,data:progress}))[0],403);
 assert.equal((await post(a,'/api/mutate',{op:'progress',expectedMember:userB,data:progress}))[0],403);
 await a.goto(item,{waitUntil:'domcontentloaded'});await a.getByRole('link',{name:'İlk bölümü oku'}).click();await a.waitForURL('**/oku/**');
 await a.getByRole('button',{name:'Okuma ayarları'}).click();await a.locator('.options select').first().selectOption('1');
 await a.getByRole('button',{name:'Okuma ayarlarını kapat'}).click();
 await a.getByRole('button',{name:'Sonraki sayfa'}).click();await a.waitForFunction(()=>document.querySelector('.readbottom b')?.textContent?.replace(/\s/g,'')==='2/4');
 const seen=await a.waitForResponse(r=>r.url().endsWith('/api/mutate')&&r.request().postData()?.includes('"op":"progress"')&&r.request().postData()?.includes('"page":1'),{timeout:18000});
 assert.equal(seen.status(),200);console.log('real reader action through local API PASS');
 await a.goto(base,{waitUntil:'domcontentloaded'});
 await a.reload({waitUntil:'domcontentloaded'});await resume(a).waitFor();
 const y=await resume(a).boundingBox(),h=await a.locator('.hero').boundingBox();assert.ok(y.y>=h.y+h.height);
 assert.equal(await resume(z).count(),0);await z.reload();assert.equal(await resume(z).count(),0);
 await a.goto(item);await a.getByRole('link',{name:'Kaldığın yerden devam et'}).waitFor();
 await a.getByRole('link',{name:'Kaldığın yerden devam et'}).click();await a.waitForURL('**/oku/**');await a.locator('.readbottom').waitFor();
 await a.waitForFunction(()=>document.querySelector('.readbottom b')?.textContent?.replace(/\s/g,'')==='2/4');
 const A2=await b.newContext();await A2.addCookies([cookie(userA)]);await A2.route('https://abcdefghijklmnopqrst.supabase.co/**',r=>r.abort());await A2.routeWebSocket('wss://abcdefghijklmnopqrst.supabase.co/**',ws=>ws.close());const a2=await A2.newPage();await a2.goto(base);await resume(a2).waitFor();await A2.close();
 console.log('member resume, cross-device and account isolation PASS');
 await a.goto(item,{waitUntil:'domcontentloaded'});await z.goto(item,{waitUntil:'domcontentloaded'});await g.goto(item,{waitUntil:'domcontentloaded'});
 const discussion=p=>p.getByRole('region',{name:'Yorumlar ve Değerlendirmeler'});
 for(const p of [a,z,g]){await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await discussion(p).waitFor();}
 await a.getByRole('button',{name:'5 yıldız',exact:true}).click();await a.waitForFunction(()=>[...document.querySelectorAll('button[aria-label="5 yıldız"]')].some(x=>x.getAttribute('aria-pressed')==='true'));
 const body='QA yorum örneği yalnızca yerel';
 await a.getByRole('textbox',{name:'Bu manga hakkında ne düşünüyorsun?'}).fill(body);
 await a.getByRole('textbox',{name:'Bu manga hakkında ne düşünüyorsun?'}).press('Control+Enter');
 await a.getByText(body,{exact:true}).waitFor();
 await a.getByRole('button',{name:'4 yıldız',exact:true}).click();await a.waitForFunction(()=>[...document.querySelectorAll('button[aria-label="4 yıldız"]')].some(x=>x.getAttribute('aria-pressed')==='true'));
 assert.equal(await a.getByText('1 değerlendirme',{exact:true}).count(),1);
 await z.reload();await z.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await z.getByText(body,{exact:true}).waitFor();
 await z.getByRole('button',{name:'Yanıtla',exact:true}).first().click();
 await z.getByRole('textbox',{name:/kullanıcısına yanıt ver/}).fill('Yerel yanıt');
 await z.getByRole('textbox',{name:/kullanıcısına yanıt ver/}).press('Control+Enter');
 await z.getByText('Yerel yanıt',{exact:true}).waitFor();
 await a.reload();await a.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await a.getByRole('button',{name:/yanıtı görüntüle/i}).first().click();await a.getByText('Yerel yanıt',{exact:true}).waitFor();
 const replyId=await a.getByText('Yerel yanıt',{exact:true}).evaluate(el=>el.closest('article').id.slice(6));const rootId=await a.getByText(body,{exact:true}).evaluate(el=>el.closest('article').id.slice(6));await a.goto(item+'#yorum-'+rootId+'-'+replyId);await a.reload();await a.getByText('Yerel yanıt',{exact:true}).waitFor();console.log('reply deep link PASS');
 for(const width of [320,360,375,390,414,430,768,820,1024,1280,1366,1440,1536,1920]){
  await a.setViewportSize({width,height:844});
  assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'overflow detail '+width);
  await a.goto(base,{waitUntil:'domcontentloaded'});await resume(a).waitFor();
  assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'overflow home '+width);
  await a.goto(item,{waitUntil:'domcontentloaded'});await a.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await discussion(a).waitFor();
  console.log('width',width,'PASS');
 }
 assert.deepEqual(errors,[]);
 console.log('integrated local browser QA passed');
}finally{await b.close();}
