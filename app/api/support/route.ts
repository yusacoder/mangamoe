import { active,db,check } from "@/lib/server";
import { parseSupport } from "@/lib/support";
import { publicCache,publicTags } from "@/lib/public-cache";
import { malOAuthConfig } from "@/lib/mal-oauth";
const getConfig=publicCache("support-catalog",process.env.MOE_PROJECT_REF||"",async()=>{
 if(!active)return parseSupport();
 const data=check(await db().from("settings").select("data").single()).data;
 return parseSupport(data.supportConfig,data.supportEmail);
},[publicTags.support],3600);
export async function GET(req:Request) {
 try{
  const origin=new URL(req.url).origin;
  const oauth=malOAuthConfig(process.env);
  const mal=!!oauth&&new URL(oauth.callback).origin===origin;
  const config=await getConfig();
  return Response.json({config,availability:{online:active,google:active&&process.env.MOE_GOOGLE_ENABLED==="true",mal:active&&mal}},{headers:{"Cache-Control":"private,no-store"}});
 }catch{return Response.json({error:true},{status:503,headers:{"Cache-Control":"private,no-store"}})}
}
