import { z } from "zod";
import { gate, limit } from "@/lib/server";
import { post, slug } from "@/lib/http";
import { requireExpectedMember } from "@/lib/expected-member";
import { verifyPanelProgress } from "@/lib/panel-progress-ticket";

const uuid = z.uuid();
const scope = z.enum(["everyone", "followers", "mutual", "none"]);
const label = z.string().trim().min(1).max(64).refine(v=>![...v].some(ch=>ch.charCodeAt(0)<32||ch.charCodeAt(0)===127));
const reason = z.enum(["spam", "persistent", "harassment", "profile", "fake", "fraud", "contact", "other"]);
const preference = z.object({visibility:scope,chapterVisibility:scope,waves:scope,introductions:scope,invisible:z.boolean(),dndUntil:z.union([z.iso.datetime({offset:true}),z.literal("forever"),z.null()])});
const schema = z.discriminatedUnion("action",[
 z.object({action:z.literal("preferences"),...preference.shape}),
 z.object({action:z.literal("heartbeat"),book:slug,chapter:label.nullish(),cid:uuid.optional(),tab:uuid,ticket:z.string().max(6000).optional()}),
 z.object({action:z.literal("leave"),book:slug,tab:uuid}),
 z.object({action:z.literal("wave"),target:uuid,book:slug}),
 z.object({action:z.literal("introduce"),target:uuid,book:slug}),
 z.object({action:z.literal("replyWave"),id:uuid}),
 z.object({action:z.literal("respond"),id:uuid,decision:z.enum(["accepted","rejected"])}),
 z.object({action:z.literal("withdraw"),id:uuid}),
 z.object({action:z.literal("block"),target:uuid}),
 z.object({action:z.literal("unblock"),target:uuid}),
 z.object({action:z.literal("mute"),target:uuid}),
 z.object({action:z.literal("unmute"),target:uuid}),
 z.object({action:z.literal("report"),target:uuid,reason}),
 z.object({action:z.literal("saveContacts"),instagram:z.string().trim().regex(/^@?[A-Za-z0-9._]{1,30}$|^$/).optional(),discord:z.string().trim().regex(/^[a-z0-9_.]{2,32}$|^$/).optional()}),
 z.object({action:z.literal("share"),id:uuid}),
 z.object({action:z.literal("revoke"),id:uuid}),
 z.object({action:z.literal("moderate"),id:uuid,decision:z.enum(["resolve","restrict"]),reason:z.string().trim().min(1).max(500)})
]);
const headers={"Cache-Control":"private, no-store"};
function result<T>(r:{data:T,error:{message:string}|null}):NonNullable<T>{
 if(r.error){const m=r.error.message;throw Error(["forbidden","rate","conflict"].includes(m)?m:"database");}
 if(r.data===null||r.data===undefined)throw Error("database");return r.data;
}
export async function GET(req:Request){
 try{
  const {user,d,verified,access,owner}=await gate();
  const q=new URL(req.url).searchParams;
  requireExpectedMember(q.get("expectedMember")??undefined,user.id);
  await limit("reader-social:read:"+user.id,30);
  if(q.get("moderation")==="1"){
   if(!verified||(!owner&&!access.includes("staff:users")))throw Error("forbidden");
   return Response.json(result(await d.rpc("reader_social_reports_read",{p_actor:user.id})),{headers});
  }
  const book=q.has("book")?slug.parse(q.get("book")):null;
  const target=q.has("target")?uuid.parse(q.get("target")):null;
  return Response.json(result(await d.rpc("reader_social_read",{p_member:user.id,p_book:book,p_target:target})),{headers});
 }catch(e){const code=e instanceof Error?e.message:"";return Response.json({error:true},{headers,status:code==="offline"?503:code==="rate"?429:code==="database"?503:403});}
}
export const POST=post(async raw=>{
 const {user,d,verified,owner,access}=await gate();
 // All new social writes bind to the actual cookie-authenticated UUID.
 if(raw.expectedMember!==user.id)throw Error("forbidden");
 const v=schema.parse(raw);
 await limit("reader-social:"+user.id+":"+v.action, v.action==="heartbeat"?10:12,60);
 if(v.action==="moderate"){
  if(!verified||(!owner&&!access.includes("staff:users")))throw Error("forbidden");
  return result(await d.rpc("reader_social_moderate",{p_actor:user.id,p_report:v.id,p_decision:v.decision,p_reason:v.reason}));
 }
 if(v.action==="share")throw Error("forbidden");
 const p:Record<string,unknown>={...v};
 if(v.action==="heartbeat"){
  delete p.ticket;
  if(v.ticket&&v.cid)throw Error("forbidden");
  if(v.ticket){const ticket=verifyPanelProgress(v.ticket,user.id);if(ticket.book!==v.book||ticket.label!==v.chapter)throw Error("forbidden");p.link=ticket.link;}
 }
 if(v.action==="saveContacts"){
  if(v.instagram!==undefined)p.instagram=v.instagram.replace(/^@/,"");else delete p.instagram;
  if(v.discord!==undefined)p.discord=v.discord;else delete p.discord;
 }
 return result(await d.rpc("reader_social_write",{p_member:user.id,p_action:v.action,p}));
});
