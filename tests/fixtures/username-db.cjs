/* eslint-disable @typescript-eslint/no-require-imports */
// Synthetic server-side fixture; never permit launching against a real database.
if (process.env.MOE_PROJECT_REF !== "abcdefghijklmnopqrst" || process.env.VERCEL)
  throw Error("Test fixtures only");
require("./reading-discussion-db.cjs");
const upstream = global.fetch;
const origin = "https://abcdefghijklmnopqrst.supabase.co";
const member = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
let current = "qa_alpha";
const prior = new Set();
const json=(v,status=200) => new Response(JSON.stringify(v),{status,headers:{"content-type":"application/json"}});
global.fetch = async (input, options) => {
  const req = new Request(input, options), u = new URL(req.url);
  if(u.origin !== origin) return upstream(req);
  const name=u.pathname.split("/").pop();
  if(name==="resolve_member_username"){
    const {p_name}=await req.json(), normalized=p_name.toLowerCase();
    return json(normalized===current || prior.has(normalized) ? current : normalized==="qa_beta" ? "qa_beta":null);
  }
  if(name==="save_member_username"){
    const {p_member,p_name}=await req.json();
    if(p_member!==member) return json({message:"forbidden",code:"P0001"},403);
    if(p_name==="qa_beta"||p_name==="yusha") return json({message:"conflict",code:"23505"},409);
    if(!/^[a-z0-9_]{3,30}$/.test(p_name)) return json({message:"invalid",code:"P0001"},400);
    prior.add(current);current=p_name;return json(current);
  }
  const response=await upstream(req);
  if(name==="desk_access"&&response.ok&&req.method==="GET"){
    const body=await response.json();
    const map=x=>x?.id===member?{...x,username:current}:x;
    return new Response(JSON.stringify(Array.isArray(body)?body.map(map):map(body)),{status:response.status,headers:response.headers});
  }
  return response;
};
