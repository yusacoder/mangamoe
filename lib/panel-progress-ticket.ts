import "server-only";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { digest } from "./server";
const label=z.string().regex(/^\d+(?:[.-]\d+)?$/).max(32);
const schema=z.object({
 member:z.uuid(),book:z.string().regex(/^[a-z0-9-]{1,100}$/),label,
 link:z.string().url().max(1000),total:z.int().min(1).max(500),
 nextLabel:label.nullable(),nextLink:z.string().url().max(1000).nullable(),expires:z.int()
});
type Ticket=z.infer<typeof schema>;
const signature=(payload:string)=>digest("panel-progress-v1:"+payload);
export function signPanelProgress(data:Omit<Ticket,"expires">){
 const payload=Buffer.from(JSON.stringify(schema.parse({...data,expires:Date.now()+24*60*60*1000}))).toString("base64url");
 return payload+"."+signature(payload);
}
export function verifyPanelProgress(ticket:unknown,member:string){
 if(typeof ticket!=="string"||ticket.length>6000)throw Error("forbidden");
 const [payload,mac,extra]=ticket.split(".");
 if(!payload||!mac||extra||!/^[a-f0-9]{64}$/.test(mac)||!timingSafeEqual(Buffer.from(mac,"hex"),Buffer.from(signature(payload),"hex")))throw Error("forbidden");
 const data=schema.parse(JSON.parse(Buffer.from(payload,"base64url").toString("utf8")));
 if(data.member!==member||data.expires<Date.now())throw Error("forbidden");
 return data;
}
