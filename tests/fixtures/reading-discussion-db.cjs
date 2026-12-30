/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS preload patches built-ins before the isolated test server starts. */
// In-memory fake PostgREST/auth only for integration browser QA. No real credentials or data.
const origin='https://abcdefghijklmnopqrst.supabase.co';
const realFetch=global.fetch;
const userA='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',userB='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',cid='11111111-1111-4111-8111-111111111111';
const iso='2026-12-26T00:00:00.000Z', book='qa-story';
const users=[userA,userB].map((id,i)=>({id,username:i?'qa_beta':'qa_alpha',role:'Üye',profile:{},banned:false,created_at:iso}));
const panelBook='qa-panel', panelLink='https://toontaku.com/seri/qa-panel/bolum/', panelSeries='https://toontaku.com/sitemap-series/qa-panel.xml';
const data={items:[{id:book,kind:'manga',data:{title:'QA Özgün Hikâye',genres:'Macera',description:'Yerel test eseri',cover:'/cover-0.webp',banner:'/ronin.webp',status:'Devam Ediyor',format:'Manga',featured:'Evet'},publish_at:iso,created_at:iso},{id:panelBook,kind:'manga',data:{title:'QA Panel Hikâyesi',genres:'Macera',description:'Yerel panel test eseri',cover:'/cover-1.webp',status:'Devam Ediyor',format:'Manga'},publish_at:iso,created_at:iso}],chapters:[{id:cid,book,num:1,title:'İlk bölüm',volume:'1',created_at:iso,publish_at:iso}],progress:[],panel_reading_progress:[],moe_matches:[{source:'33333333-3333-4333-8333-333333333333',book:panelBook,external:panelSeries,links:[panelLink+'10.1',panelLink+'10.10'],decision:'yes',moe_sources:{name:'Toontaku',enabled:true,publish:false}}],manga_comments:[],manga_reviews:[],manga_comment_likes:[],alerts:[],reading_cutoff:[]};
const json=(v,status=200,headers={})=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json',...headers}});
const matches=(r,key,val)=>{const value=key.split('.').reduce((x,k)=>x?.[k],r);if(!val)return true; if(val.startsWith('eq.'))return String(value)===val.slice(3);if(val==='is.null')return value==null;if(val.startsWith('lte.'))return !value||value<=val.slice(4);if(val.startsWith('in.'))return val.slice(4,-1).split(',').map(x=>x.replace(/^"|"$/g,'')).includes(String(value));return true};
if(process.env.MOE_QA_PANEL_FIXTURE!=='true'){data.items=data.items.filter(x=>x.id!==panelBook);data.moe_matches=[];}
const ratings=()=>{const values=data.manga_reviews.map(r=>r.stars);return values.length?{book,stars:Math.round(values.reduce((a,b)=>a+b,0)*10/values.length)/10,count:values.length,...Object.fromEntries([1,2,3,4,5].map((n,i)=>[['one','two','three','four','five'][i],values.filter(v=>v===n).length]))}:null};
const comments=()=>data.manga_comments.filter(r=>!r.hidden).map(r=>({...r,source:"native",chapter_label:r.chapter_id?String(data.chapters.find(c=>c.id===r.chapter_id)?.num||1):r.external_label,body:r.deleted?null:r.body,likes:data.manga_comment_likes.filter(x=>x.comment===r.id).length,replies:data.manga_comments.filter(x=>x.root===r.id&&!x.hidden).length}));
global.fetch=async(input,init)=>{
 const req=new Request(input,init),u=new URL(req.url);
 if(u.hostname.endsWith('.supabase.co')&&u.origin!==origin) throw Error('QA refuses production database');
 if(u.origin!==origin)return realFetch(input,init);
 const method=req.method,auth=req.headers.get('authorization')||'',accept=req.headers.get('accept')||'',single=accept.includes('vnd.pgrst.object');
 if(u.pathname==='/auth/v1/user'){
  let id;try{id=JSON.parse(Buffer.from(auth.split('.')[1],'base64url')).sub;}catch{}
  const person=users.find(x=>x.id===id);return !person?json({msg:'no session'},401):json({id,aud:'authenticated',role:'authenticated',email:'qa@example.invalid',app_metadata:{provider:'email'},user_metadata:{username:person.username},created_at:iso,email_confirmed_at:iso});
 }
 const name=u.pathname.split('/').pop();
 const body=method==='GET'||method==='HEAD'?null:await req.json().catch(()=>null);
 if(u.pathname.includes('/rpc/')){
  if(name==='allow_request')return json(true);
  if(name==='algorithm_summary')return json([]);
  if(name==='moe_panel_history')return json(data.panel_reading_progress.filter(x=>x.member===body.p_member&&(!body.p_book||x.book===body.p_book)).map(x=>({data:x.data})));
  if(name==='moe_home_progress'){const all=[...data.progress,...data.panel_reading_progress].filter(x=>x.member===body.p_member).sort((a,b)=>b.data.time-a.data.time);return json([...new Map(all.reverse().map(x=>[x.data.id,{data:x.data}])).values()].reverse());}
  if(name==='moe_save_panel_progress'){const idx=data.panel_reading_progress.findIndex(x=>x.member===body.p_member&&x.book===body.p_book&&x.label===body.p_label);const row={member:body.p_member,book:body.p_book,label:body.p_label,link:body.p_link,page:body.p_page,event_ms:body.p_time,total:body.p_total,data:{id:body.p_book,chapter:'panel:'+body.p_label,readerType:'panel',label:body.p_label,nextLabel:body.p_next_label,totalPages:body.p_total,page:body.p_page,time:body.p_time,offset:0,seen:[body.p_page],seconds:0,marks:[],completed:body.p_page===body.p_total-1,hidden:false}};if(idx<0)data.panel_reading_progress.push(row);else data.panel_reading_progress[idx]=row;return json(true);}
  if(name==='moe_save_progress'){const old=data.progress.find(x=>x.member===body.p_member&&x.chapter===body.p_data.chapter);const row={member:body.p_member,chapter:body.p_data.chapter,data:{...body.p_data,totalPages:4,completed:body.p_data.page===3,hidden:false},updated_at:new Date().toISOString()};if(old)Object.assign(old,row);else data.progress.push(row);return json(true);}
  if(name==='moe_manage_progress'){if(body.p_delete){data.progress=data.progress.filter(x=>x.member!==body.p_member);data.panel_reading_progress=data.panel_reading_progress.filter(x=>x.member!==body.p_member);}else for(const r of [...data.progress,...data.panel_reading_progress].filter(x=>x.member===body.p_member&&x.data.id===body.p_book))r.data.hidden=true;return json(true);}
  if(name==='profile_read_stats')return json({manga:0,chapters:0,completed:0,favorites:0});
  if(name==='record_reading')return json(true);
  return json(true);
 }
 let rows= name==='settings'?[{data:{members:'Evet'}}]:(name==='members'||name==='desk_access')?users:name==='metrics'?[{id:book,views:0,stars:ratings()?.stars??0,fans:0,daily:0,weekly:0}]:name==='pages'?Array.from({length:4},(_,i)=>({chapter:cid,path:'qa'+i,position:i,media:{width:414,height:623,source_url:'https://images.example.org/p'+i+'.webp'}})):name==='manga_comment_list'?comments():name==='review_public_metrics'?(ratings()?[ratings()]:[]):data[name]||[];
 const filter=row=>[...u.searchParams].filter(([k])=>!['select','order','limit','offset','on_conflict'].includes(k)).every(([k,v])=>matches(row,k,v));
 if(method==='POST'&&data[name]){
   const a=Array.isArray(body)?body:[body];for(const r of a){
    if(name==='manga_comments'){const p=data.manga_comments.find(x=>x.id===r.parent);data[name].push({...r,...(p?{chapter_id:p.chapter_id,external_label:p.external_label,external_url:p.external_url,page_id:p.page_id,page_position:p.page_position}:{}),root:p?p.root||p.id:null,created_at:new Date().toISOString(),updated_at:new Date().toISOString(),deleted:false,hidden:false,pinned:false});if(p&&p.member!==r.member)data.alerts.push({id:crypto.randomUUID(),member:p.member,body:'Yanıt geldi',event:'manga-reply:'+r.book+':'+(p.root||p.id)+':'+r.id,seen:false,created_at:new Date().toISOString()});}
    else if(name==='manga_reviews'){const prior=data[name].find(x=>x.member===r.member&&x.book===r.book);if(prior)Object.assign(prior,r);else data[name].push({...r,id:crypto.randomUUID(),hidden:false});}
    else if(name==='manga_comment_likes'){if(!data[name].some(x=>x.comment===r.comment&&x.member===r.member))data[name].push(r);}
    else data[name].push(r);
   }return json(null,201);
 }
 if(method==='PATCH'&&data[name]){for(const r of data[name].filter(filter))Object.assign(r,body);return json(null);}
 if(method==='DELETE'&&data[name]){data[name]=data[name].filter(x=>!filter(x));return json(null);}
 if(method==='POST')return json(null,201);
 rows=rows.filter(filter);
 const rangeCount=rows.length;
 if(method==='HEAD')return new Response(null,{status:200,headers:{'content-range':'*/'+rangeCount}});
 const off=Number(u.searchParams.get('offset')||0),n=Number(u.searchParams.get('limit')||10000);rows=rows.slice(off,off+n);
 if(single){if(rows.length===1)return json(rows[0]);if(!rows.length)return json({code:'PGRST116',message:'no rows',details:'The result contains 0 rows'},406);}
 return json(rows,200,{'content-range':rangeCount?'0-'+(rows.length-1)+'/'+rangeCount:'*/0'});
};
// The external-reader fixture is entirely synthetic. Do not make network
// requests to the named source in this test process; return an owned local
// manifest and intercept the panel images in Playwright.
const dnsPromises=require('node:dns/promises'), https=require('node:https');
const realResolve4=dnsPromises.resolve4,realGet=https.get;
dnsPromises.resolve4=async(host,...args)=>host==='toontaku.com'?['93.184.216.34']:realResolve4(host,...args);
https.get=function(input,options,cb){
 const u=input instanceof URL?input:typeof input==='string'?new URL(input):null;
 if(u?.hostname!=='toontaku.com')return realGet.apply(this,arguments);
 const matches=u.pathname.match(/^\/seri\/qa-panel\/bolum\/(10\.1|10\.10)$/);
 if(!matches)throw Error('QA refuses non-fixture panel requests');
 const label=matches[1];
 const manifest='{"chapterNumber":'+label+',"isAccessDenied":false,"accessDecision":{"canRead":true,"isPurchased":false,"accessType":"full"},"isLocked":false,"readerContent":{"readerContentKind":"images","imageUrls":'+JSON.stringify(Array.from({length:4},(_,i)=>'https://cdn.toontaku.com/series/qa-panel/'+label+'/p'+i+'.webp'))+',"totalPages":4}}';
 const req=new (require('node:events').EventEmitter)();
 queueMicrotask(()=>{const res=require('node:stream').Readable.from([Buffer.from(manifest)]);res.statusCode=200;res.headers={'content-type':'text/html'};cb(res);});
 return req;
};
require('node:module').syncBuiltinESMExports();
