import { z } from "zod";
import { invalidatePublic, publicTags } from "@/lib/public-cache";
import { active, check, db, gate, identity, ip, limit } from "@/lib/server";
import { post, slug } from "@/lib/http";

const uuid=z.uuid(), kind=z.enum(["review","comment"]);
const text=z.string().trim().min(1).max(2500);
const pageSize=12;
async function published(k: "review"|"comment", target:string) {
  const d=db(), now=new Date().toISOString();
  let book=target;
  if(k==="comment"){
    const c=await d.from("chapters").select("book").eq("id",uuid.parse(target)).lte("publish_at",now).maybeSingle();
    if(c.error||!c.data) throw Error("forbidden");
    book=c.data.book;
  }
  const r=await d.from("items").select("id").eq("id",slug.parse(book)).eq("kind","manga").lte("publish_at",now).maybeSingle();
  if(r.error||!r.data) throw Error("forbidden");
}
const noCache={"Cache-Control":"private, no-store"};
export async function GET(req:Request){
 try{
  if(!active) throw Error("offline");
  await limit("community:read:"+await ip(), 180);
  const q=new URL(req.url).searchParams,k=kind.parse(q.get("kind")),target=z.string().parse(q.get("target")),page=z.coerce.number().int().min(0).max(10000).parse(q.get("page")||0);
  await published(k,target);
  const d=db(),{user}=await identity(), member=user?.id;
  const table=k==="review"?"review_list":"comment_list", key=k==="review"?"book":"chapter";
  let rows=d.from(table).select("*").eq(key,target);
  if(k==="comment"){
   const parent=q.get("parent");
   if(parent){
    const p=await d.from("comment_list").select("id").eq("chapter",target).eq("id",uuid.parse(parent)).maybeSingle();
    if(p.error||!p.data)throw Error("forbidden");
    rows=rows.eq("parent",parent);
   }else rows=rows.is("parent",null);
  }
  const order=q.get("sort");
  const col=k==="review"&&(order==="highest"||order==="lowest")?"stars":k==="review"&&order==="helpful"?"helpful":"created_at";
  rows=rows.order(col,{ascending:order==="oldest"||order==="lowest"}).order("id").range(page*pageSize,page*pageSize+pageSize);
  const result=check(await rows), data=result.slice(0,pageSize);
  const ids=[...new Set(data.map(r=>r.member))];
  const people=ids.length?check(await d.from("desk_access").select("id,username,role,profile,duties").in("id",ids).eq("banned",false)):[];
  const idkey=k==="review"?"review":"comment";
  const reacted=member&&data.length?check(await d.from(k==="review"?"review_helpful":"comment_likes").select(idkey).eq("member",member).in(idkey,data.map(r=>r.id))):[];
  const mapped=data.map(r=>{
   const p=people.find(p=>p.id===r.member);
   return {...r, body:k==="review"?null:r.deleted?"":r.body, person:p?{id:p.id,username:p.username,role:p.role,duties:p.duties,profile:p.profile.private==="Evet"&&p.id!==member?{}:{avatar:p.profile.avatar,badge:p.profile.badge,frame:p.profile.frame}}:undefined, reacted:reacted.some(x=>(x as unknown as Record<string,string>)[idkey]===r.id)};
  });
  const summary=k==="review"?await d.from("review_public_metrics").select("*").eq("book",target).maybeSingle():null;
  if(summary?.error)throw Error("database");
  const mine=k==="review"&&member?await d.from("manga_reviews").select("id,stars,hidden").eq("member",member).eq("book",target).maybeSingle():null;
  if(mine?.error)throw Error("database");
  return Response.json({rows:mapped,more:result.length>pageSize,summary:summary?.data??null,mine:mine?.data??null},{headers:noCache});
 }catch(e){return Response.json({error:true},{status:e instanceof Error&&e.message==="offline"?503:e instanceof Error&&e.message==="rate"?429:403,headers:noCache});}
}
export const POST=post(async v=>{
 const k=kind.parse(v.kind), target=z.string().parse(v.target), action=z.enum(["save","edit","delete","react","report"]).parse(v.action);
 const {user,d,restrictions}=await gate(), member=user.id;
 if(k==="comment"&&restrictions?.includes("mute")&&["save","edit"].includes(action))throw Error("forbidden");
 await published(k,target); await limit("community:"+member+":"+action,action==="save"?5:12,60);
 const restriction=await d.from("community_restrictions").select("member").eq("member",member).maybeSingle();
 if(restriction.error||restriction.data&&action!=="delete")throw Error("forbidden");
 const table=k==="review"?"manga_reviews":"chapter_comments", key=k==="review"?"book":"chapter";
 const now=new Date().toISOString();
 if(action==="save"&&k==="review"){
  if(typeof v.body==="string"&&v.body.trim())throw Error("conflict");
  const prior=await d.from(table).select("hidden").eq("member",member).eq(key,target).maybeSingle();
  if(prior.error||prior.data?.hidden)throw Error("forbidden");
  await d.from(table).upsert({member,book:target,stars:z.number().int().min(1).max(5).parse(v.stars),updated_at:now},{onConflict:"member,book"}).throwOnError();
  invalidatePublic(publicTags.metrics);return;
 }
 if(action==="save"&&k==="comment"){
  let parent:null|string=null;
  if(v.parent){
   const p=check(await d.from("comment_list").select("id,parent,deleted").eq("id",uuid.parse(v.parent)).eq(key,target).single());
   if(p.deleted)throw Error("forbidden");
   // Replies stay one level deep and share the root thread.
   parent=p.parent||p.id;
  }
  await d.from(table).insert({member,chapter:target,body:text.parse(v.body),spoiler:v.spoiler===true,parent}).throwOnError();return;
 }
 const id=uuid.parse(v.id);
 const row=check(await d.from(table).select("*").eq("id",id).eq(key,target).single());
 if(action==="delete"||action==="edit"){
  if(row.member!==member||row.deleted)throw Error("forbidden");
  if(action==="delete"){
   if(k==="review")await d.from(table).delete().eq("id",id).eq("member",member).throwOnError();
   else await d.from(table).update({deleted:true,body:"[silindi]",updated_at:now}).eq("id",id).eq("member",member).throwOnError();
  }else{
   if(row.hidden)throw Error("forbidden");
   if(k==="review"&&typeof v.body==="string"&&v.body.trim())throw Error("conflict");
   await d.from(table).update({updated_at:now,...(k==="review"?{stars:z.number().int().min(1).max(5).parse(v.stars)}:{body:text.parse(v.body),spoiler:v.spoiler===true})}).eq("id",id).eq("member",member).throwOnError();
  }
  if(k==="review") invalidatePublic(publicTags.metrics);
  return;
 }
 if(row.hidden||row.deleted||row.member===member)throw Error("forbidden");
 const visible=await d.from(k==="review"?"review_list":"comment_list").select("id").eq("id",id).maybeSingle();
 if(visible.error||!visible.data)throw Error("forbidden");
 const idkey=k==="review"?"review":"comment";
 if(action==="report"){
  await d.from("community_reports").upsert({member,[idkey]:id,reason:text.max(1000).parse(v.reason)},{onConflict:"member,"+idkey,ignoreDuplicates:true}).throwOnError();return;
 }
 const reaction=k==="review"?"review_helpful":"comment_likes";
 if(v.selected===false)await d.from(reaction).delete().eq("member",member).eq(idkey,id).throwOnError();
 else await d.from(reaction).upsert({member,[idkey]:id},{onConflict:"member,"+idkey,ignoreDuplicates:true}).throwOnError();
});
