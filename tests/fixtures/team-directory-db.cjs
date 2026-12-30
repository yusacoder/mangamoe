/* eslint-disable @typescript-eslint/no-require-imports -- isolated Node test-server preload. */
require("./reading-discussion-db.cjs");
const original=global.fetch;
const origin="https://abcdefghijklmnopqrst.supabase.co";
const iso="2026-12-26T12:00:00.000Z";
const profile={avatar:"/icon-192.png",banner:"/ronin.webp",badge:"Onaylı Üye",frame:"qa-frame",bio:"İzole ekip sayfası testi. ".repeat(22),social:"https://example.invalid/public, https://instagram.com/private, https://discord.gg/private"};
const rows=[
  {username:"qa_kurucu",founder:true,role:"Kurucu",duties:[],team_roles:[],sort_order:50,profile},
  {username:"qa_editor_uzun_kullanici_adi",duties:["chapters"],team_roles:["chapters"],sort_order:1,profile},
  {username:"qa_editor_iki",duties:[],team_roles:["news"],sort_order:2,profile:{}},
  {username:"qa_editor_uc",duties:[],team_roles:["news","chapters"],sort_order:0,featured:true,profile:{}},
  {username:"qa_private",duties:["users"],team_roles:["users"],profile:{...profile,private:"Evet",bio:"private-secret"}},
  {username:"qa_hidden",duties:["news"],team_roles:["news"],hidden:true,profile},
  {username:"qa_banned",duties:["news"],team_roles:["news"],banned:true,profile},
  {username:"qa_suspended",duties:["news"],team_roles:["news"],suspended:true,profile},
  {username:"qa_not_included",duties:[],team_roles:[],included:false,profile},
].map((row,i)=>({id:String(i+1).repeat(8)+"-"+String(i+1).repeat(4)+"-4"+String(i+1).repeat(3)+"-8"+String(i+1).repeat(3)+"-"+String(i+1).repeat(12),role:"Üye",founder:false,banned:false,suspended:false,hidden:false,featured:false,included:true,joined_at:iso,created_at:iso,sort_order:10,...row}));
const answer=value=>new Response(JSON.stringify(value),{status:200,headers:{"content-type":"application/json"}});
global.fetch=async(input,init)=>{
 const req=new Request(input,init),url=new URL(req.url);
 if(url.origin===origin&&url.pathname.endsWith("/moe_team_directory")){
  if(process.env.MOE_QA_TEAM_MODE==="legacy")return new Response(JSON.stringify({code:"PGRST205",message:"Could not find the table public.moe_team_directory"}),{status:404,headers:{"content-type":"application/json"}});
  return answer(rows.filter(row=>[...url.searchParams].every(([k,v])=>!v.startsWith("eq.")||String(row[k])===v.slice(3))));
 }
 if(url.origin===origin&&url.pathname.endsWith("/desk_access")&&process.env.MOE_QA_TEAM_MODE==="legacy"&&!url.searchParams.has("username"))return answer(rows.filter(row=>!row.hidden&&[...url.searchParams].every(([k,v])=>!v.startsWith("eq.")||String(row[k])===v.slice(3))));
 if(url.origin===origin&&url.pathname.endsWith("/chapters")&&url.searchParams.has("editor"))return answer([{editor:rows[1].id,book:"qa-story"}]);
 if(url.origin===origin&&url.pathname.endsWith("/desk_access")&&url.searchParams.has("username")){
  const found=rows.filter(r=>"eq."+r.username===url.searchParams.get("username"));
  return answer(req.headers.get("accept")?.includes("vnd.pgrst.object")?found[0]:found);
 }
 if(url.origin===origin&&url.pathname.endsWith("/resolve_member_username"))return answer(Object.values(await req.json()).find(v=>rows.some(r=>r.username===v))||null);
 if(url.origin===origin&&url.pathname.endsWith("/items")){
  const response=await original(input,init);
  if(!response.ok)return response;
  const data=await response.json();
  if(Array.isArray(data))return answer([...data,{id:"qa-frame",kind:"magaza",data:{title:"QA Çerçeve",cover:"/icon-32.png"},publish_at:iso}]);
  return answer(data);
 }
 return original(input,init);
};
