/* eslint-disable @typescript-eslint/no-require-imports -- isolated synthetic database preload, never a real Supabase project. */
require('./reading-discussion-db.cjs');
const baseFetch=global.fetch;
const origin='https://abcdefghijklmnopqrst.supabase.co';
const userA='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',userB='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',book='qa-story';
let preferences={visibility:'none',chapterVisibility:'none',waves:'mutual',introductions:'mutual',dndUntil:null,invisible:false},waved=false,requested=false,accepted=false;
const person={id:userB,username:'qa_beta',role:'Üye',avatar:'/cover-1.webp',banner:'/ronin.webp'};
const incoming={id:'44444444-4444-4444-8444-444444444444',direction:'incoming',book,bookTitle:'QA Özgün Hikâye',createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+3600000).toISOString(),person};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
global.fetch=async(input,init)=>{
 const req=new Request(input,init),u=new URL(req.url);
 if(u.origin!==origin||!u.pathname.includes('/rpc/reader_social_'))return baseFetch(input,init);
 const body=await req.json();if(body.p_member!==userA)return json({message:'forbidden'},403);
 if(u.pathname.endsWith('/reader_social_read')){
  const readers=preferences.visibility==='none'||preferences.invisible?[]:[{...person,book,bookTitle:'QA Özgün Hikâye',chapter:'1',following:true,canWave:!waved,canIntroduce:!requested}];
  return json({preferences,readers,readerCount:readers.length,reader:body.p_target?readers[0]||null:null,requests:[{...incoming,status:accepted?'accepted':'pending'}],waves:[],blocks:[],mutes:[],contactSharingAvailable:false});
 }
 if(u.pathname.endsWith('/reader_social_write')){
  const p=body.p;
  if(p.action==='preferences') preferences={visibility:p.visibility,chapterVisibility:p.chapterVisibility,waves:p.waves,introductions:p.introductions,dndUntil:p.dndUntil,invisible:p.invisible};
  if(p.action==='wave'&&p.target===userB)waved=true;
  if(p.action==='introduce'&&p.target===userB)requested=true;
  if(p.action==='respond'&&p.decision==='accepted')accepted=true;
  return json({ok:true});
 }
 return json({message:'forbidden'},403);
};
