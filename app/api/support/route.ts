import { active,settings,db,limit,ip } from "@/lib/server";
import { post } from "@/lib/http";
import { parseSupport, categorySchema } from "@/lib/support";
import { z } from "zod";
import { malOAuthConfig } from "@/lib/mal-oauth";
export async function GET(req:Request) {
 const origin=new URL(req.url).origin;
 const oauth=malOAuthConfig(process.env);
 const mal=!!oauth&&new URL(oauth.callback).origin===origin;
 const config=parseSupport((await settings()).supportConfig);
 return Response.json({config,availability:{online:active,google:active&&process.env.MOE_GOOGLE_ENABLED==="true",mal:active&&mal}},{headers:{"Cache-Control":"private,no-store"}});
}
export const POST=post(async v=>{
 const {category}=z.object({category:categorySchema}).strict().parse(v);
 await limit("support-category:"+await ip(),3,3600);
 const config=parseSupport((await settings()).supportConfig);
 if(!config.enabled)throw Error("forbidden");
 await db().rpc("count_support_unanswered",{p_category:category}).throwOnError();
});
