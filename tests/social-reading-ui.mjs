// Local browser integration only: synthetic reader/identity fixture plus deterministic social API responses.
// Run after npm run build (CHROME=/tmp/chromium node tests/social-reading-ui.mjs).
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright-core';
import {cookie,userA,userB} from './fixtures/reading-discussion-session.mjs';
const base='http://localhost:3198',book='qa-story',cid='11111111-1111-4111-8111-111111111111';
const env={...process.env,MOE_PROJECT_REF:'abcdefghijklmnopqrst',MOE_SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',MOE_PUBLISHABLE_KEY:'qa-public-only',MOE_SECRET_KEY:'qa-server-only',MOE_IMPORT_HOSTS:'images.example.org',MOE_QA_PANEL_FIXTURE:'true',NODE_OPTIONS:'--require='+fileURLToPath(new URL('./fixtures/reading-discussion-db.cjs',import.meta.url))};
delete env.VERCEL;delete env.VERCEL_ENV;
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','localhost','--port','3198'],{env,stdio:'inherit'});
let browser;
const errors=[];
try{
 let ready=false;for(let i=0;i<45;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await sleep(1000);}
 assert.ok(ready,'local server starts');
 browser=process.env.WEBKIT==='1'?await webkit.launch({executablePath:process.env.WEBKIT_BIN}):await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote']});
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await ctx.addCookies([cookie(userA)]);
 await ctx.route('https://images.example.org/**',r=>r.fulfill({status:200,contentType:'image/webp',body:readFileSync('public/cover-0.webp')}));
 await ctx.route('https://cdn.toontaku.com/**',r=>r.fulfill({status:200,contentType:'image/webp',body:readFileSync('public/cover-0.webp')}));
 await ctx.route('https://abcdefghijklmnopqrst.supabase.co/**',r=>r.abort());
 await ctx.routeWebSocket('wss://abcdefghijklmnopqrst.supabase.co/**',ws=>ws.close());
 let preferences={visibility:'none',chapterVisibility:'none',waves:'mutual',introductions:'mutual',dndUntil:null,invisible:false};
 let waved=false,requested=false,accepted=false;const calls=[];
 const person={id:userB,username:'qa_beta',role:'Üye',avatar:'/cover-1.webp',banner:'/ronin.webp'};
 const readers=()=>preferences.visibility==='none'||preferences.invisible?[]:[{...person,book,bookTitle:'QA Özgün Hikâye',chapter:'1',following:true,canWave:!waved,canIntroduce:!requested}];
 const incoming={id:'44444444-4444-4444-8444-444444444444',direction:'incoming',book,bookTitle:'QA Özgün Hikâye',createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+3600000).toISOString(),person};
 await ctx.route('**/api/social**',async r=>{
   const req=r.request();
   if(req.method()==='POST'){
     const data=req.postDataJSON();calls.push(data);assert.equal(data.expectedMember,userA);
     if(data.action==='preferences')preferences={visibility:data.visibility,chapterVisibility:data.chapterVisibility,waves:data.waves,introductions:data.introductions,dndUntil:data.dndUntil,invisible:data.invisible};
     if(data.action==='wave')waved=true;
     if(data.action==='introduce')requested=true;
     if(data.action==='respond'&&data.decision==='accepted')accepted=true;
     return r.fulfill({json:{ok:true}});
   }
   const q=new URL(req.url()).searchParams;assert.equal(q.get('expectedMember'),userA);
   const choice=readers();
   return r.fulfill({json:{preferences,readers:choice,readerCount:choice.length,reader:q.has('target')?choice[0]:null,requests:[{...incoming,status:accepted?'accepted':'pending'}],waves:[],blocks:[],mutes:[],contactSharingAvailable:false}});
 });
 const p=await ctx.newPage();p.on('pageerror',e=>errors.push(String(e)));
 await p.goto(base+'/profil?sekme=social',{waitUntil:'domcontentloaded'});
 await p.getByRole('heading',{name:'Gizlilik ve Etkileşim'}).waitFor();
 const visibility=p.getByLabel('Beni canlı okuyucularda kimler görebilir?');
 assert.equal(await visibility.inputValue(),'none','visibility requires opt-in');
 await visibility.selectOption('mutual');
 await p.getByRole('button',{name:'Değişiklikleri kaydet'}).click();
 await p.getByText('Gizlilik ayarların kaydedildi.').waitFor();
 assert.equal(preferences.visibility,'mutual');
 // Real browser reader mount, not an external production page.
 await p.goto(base+'/oku/'+book+'/'+cid,{waitUntil:'domcontentloaded'});
 await p.getByRole('button',{name:/Canlı okuyanlar/i}).waitFor();
 await p.getByRole('button',{name:/Canlı okuyanlar/i}).click();
 await p.getByRole('heading',{name:'Canlı Okuyanlar'}).waitFor();
 await p.getByText('@qa_beta',{exact:true}).waitFor();
 await p.getByRole('button',{name:'El Salla',exact:true}).click();
 await p.getByText('El salladın.',{exact:true}).waitFor();
 assert.ok(calls.some(x=>x.action==='wave'&&x.target===userB));
 await p.getByRole('button',{name:'Tanışmak İste'}).click();
 await p.getByRole('button',{name:'İstek Gönder'}).click();
 assert.ok(calls.some(x=>x.action==='introduce'&&x.target===userB));
 for(const width of [320,360,390,430,768,1366,1920]){
   await p.setViewportSize({width,height:width>=1000?768:844});
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+' no horizontal overflow');
 }
 await p.getByRole('button',{name:'Sosyal paneli kapat'}).click();
 await p.getByRole('button',{name:'Gizli okumayı aç'}).click();
 await p.getByText('Gizli okuma etkin.',{exact:true}).waitFor();
 assert.equal(preferences.invisible,true);
 await p.goto(base+'/profil?sekme=social');
 await p.getByLabel('Gizli okumayı etkinleştir').uncheck();
 await p.getByLabel('Rahatsız Etme modu').check();
 await p.getByLabel('Süre',{exact:true}).selectOption('30');
 await p.getByRole('button',{name:'Değişiklikleri kaydet'}).click();
 await p.getByText('Gizlilik ayarların kaydedildi.').waitFor();
 assert.ok(Date.parse(preferences.dndUntil)>Date.now());assert.equal(preferences.invisible,false);
 await p.getByLabel('Rahatsız Etme modu').uncheck();
 await p.getByRole('button',{name:'Değişiklikleri kaydet'}).click();
 await p.getByText('Geçerli durum: Rahatsız Etme kapalı.').waitFor();
 assert.equal(preferences.dndUntil,null);
 await p.goto(base+'/bildirimler?sekme=social',{waitUntil:'domcontentloaded'});
 await p.getByRole('region',{name:'Tanışma istekleri'}).waitFor();
 await p.getByRole('button',{name:'Kabul Et'}).click();
 await p.getByRole('button',{name:'Kabul Edilenler'}).click();
 await p.getByText(/Bu istek herhangi bir iletişim bilgisi paylaşmadı/).waitFor();
 assert.ok(calls.some(x=>x.action==='respond'&&x.decision==='accepted'));
 assert.equal(await p.getByRole('textbox',{name:/Instagram|Discord/i}).count(),0);
 // Real server route rejects impersonation; bypass the mocked URL interception for this context.
 const guest=await browser.newContext();const g=await guest.newPage();await g.goto(base);
 const denied=await g.evaluate(async({member})=>(await fetch('/api/social',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'heartbeat',expectedMember:member,book:'qa-story',tab:crypto.randomUUID()})})).status,{member:userA});
 assert.equal(denied,403);await guest.close();
 const memberCtx=await browser.newContext();await memberCtx.addCookies([cookie(userA)]);const mp=await memberCtx.newPage();await memberCtx.route('https://abcdefghijklmnopqrst.supabase.co/**',r=>r.abort());await mp.goto(base);const wrong=await mp.evaluate(async({member})=>(await fetch('/api/social',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'heartbeat',expectedMember:member,book:'qa-story',tab:crypto.randomUUID()})})).status,{member:userB});assert.equal(wrong,403);await memberCtx.close();
 assert.deepEqual(errors,[]);
 console.log('Social reading integration: default-off, opt-in, reader waves, request, acceptance, hidden reading, DND, no private contact reveal, guest rejected, 7 widths PASS');
}finally{await browser?.close();server.kill();}
