import { gate, check, freshSettings, limit } from "@/lib/server";
import { post } from "@/lib/http";
import { parseSupport, supportSchema } from "@/lib/support";
import { invalidatePublic,publicTags } from "@/lib/public-cache";
export async function GET(){
 try{
  const {d,owner}=await gate("owner");
  if(!owner)throw Error("forbidden");
  const config=parseSupport((await freshSettings()).supportConfig);
  const unanswered=check(await d.from("support_unanswered").select("category,count").order("count",{ascending:false}));
  return Response.json({config,unanswered},{headers:{"Cache-Control":"private,no-store"}});
 }catch{return Response.json({error:true},{status:403,headers:{"Cache-Control":"private,no-store"}})}
}
export const POST=post(async v=>{
 const {user,d,owner}=await gate("owner");
 if(!owner)throw Error("forbidden");
 await limit("support-config:"+user.id,10,60);
 const config=supportSchema.parse(v);
 await d.rpc("save_support_config",{p_config:JSON.stringify(config)}).throwOnError();
 await d.from("audit").insert({actor:user.id,action:"support_config",resource:"support"}).throwOnError();
 invalidatePublic(publicTags.settings);
});
