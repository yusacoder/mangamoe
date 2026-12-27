import { gate, freshSettings, limit } from "@/lib/server";
import { post } from "@/lib/http";
import { parseSupport, supportSchema } from "@/lib/support";
import { invalidatePublic,publicTags } from "@/lib/public-cache";
export async function GET(){
 try{
  const {owner}=await gate("owner");
  if(!owner)throw Error("forbidden");
  const prior=await freshSettings();
  const config=parseSupport(prior.supportConfig,prior.supportEmail);
  return Response.json({config},{headers:{"Cache-Control":"private,no-store"}});
 }catch{return Response.json({error:true},{status:403,headers:{"Cache-Control":"private,no-store"}})}
}
export const POST=post(async v=>{
 const {user,d,owner}=await gate("owner");
 if(!owner)throw Error("forbidden");
 await limit("support-config:"+user.id,10,60);
 const config=supportSchema.parse(v);
 const raw=await freshSettings();
 const previous=parseSupport(raw.supportConfig,raw.supportEmail);
 await d.rpc("save_support_config",{p_config:JSON.stringify(config)}).throwOnError();
 await d.from("audit").insert({actor:user.id,action:"support_config",resource:"support"}).throwOnError();
 invalidatePublic(publicTags.support);
 if(config.email!==previous.email||config.enabled!==previous.enabled)invalidatePublic(publicTags.settings);
});
