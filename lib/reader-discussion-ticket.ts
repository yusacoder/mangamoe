import "server-only";
import {createHash, timingSafeEqual} from "node:crypto";
import {z} from "zod";
import {digest} from "./server";
import type {ReaderPageIdentity} from "./reader-discussion";

const details=z.object({
  member:z.uuid(), book:z.string().regex(/^[a-z0-9-]{1,100}$/),
  kind:z.enum(["native","external"]), ref:z.string().min(1).max(32+4),
  source:z.string().max(1200).optional(),
  page:z.string().regex(/^[a-f0-9]{64}$/), position:z.int().min(1).max(500),
  expires:z.int(),
});
type Details=z.infer<typeof details>;
const mac=(body:string)=>digest("reader-comment-v1:"+body);
export function stableReaderPageId(kind:"native"|"external",chapter:string,identity:string) {
  return createHash("sha256").update(JSON.stringify(["reader-page-v1",kind,chapter,identity])).digest("hex");
}
export function readerPageIdentity({member,book,kind,ref,source,path,position}:{member?:string,book:string,kind:"native"|"external",ref:string,source?:string,path:string,position:number}):ReaderPageIdentity {
  const id=stableReaderPageId(kind,kind==="native"?ref:source||ref,path);
  if(!member)return {id};
  const payload=Buffer.from(JSON.stringify(details.parse({member,book,kind,ref,source,page:id,position,expires:Date.now()+3*3600_000}))).toString("base64url");
  return {id,ticket:payload+"."+mac(payload)};
}
export function verifyReaderPageIdentity(value:unknown, member:string, book:string, kind:string, ref:string, source?:string):Details {
  if(typeof value!=="string"||value.length>4096)throw Error("forbidden");
  const [payload,signature,extra]=value.split(".");
  if(!payload||!signature||extra||!(/^[a-f0-9]{64}$/.test(signature))||!timingSafeEqual(Buffer.from(signature,"hex"),Buffer.from(mac(payload),"hex")))throw Error("forbidden");
  const d=details.parse(JSON.parse(Buffer.from(payload,"base64url").toString("utf8")));
  if(d.member!==member||d.book!==book||d.kind!==kind||d.ref!==ref||d.source!==source||d.expires<Date.now())throw Error("forbidden");
  return d;
}
