import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
const mock=fileURLToPath(new URL("./fixtures/reading-discussion-db.cjs",import.meta.url));
const env={...process.env,MOE_PROJECT_REF:"abcdefghijklmnopqrst",MOE_SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",MOE_PUBLISHABLE_KEY:"qa-public-only",MOE_SECRET_KEY:"qa-server-only",MOE_IMPORT_HOSTS:"images.example.org",MOE_QA_PANEL_FIXTURE:"true",NODE_OPTIONS:"--require="+mock};
delete env.VERCEL;delete env.VERCEL_ENV;
const server=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","localhost","--port","3197"],{env,stdio:"inherit"});
try{
 let ready=false;
 for(let i=0;i<40;i++){try{if((await fetch("http://localhost:3197/")).ok){ready=true;break;}}catch{}await sleep(1000)}
 if(!ready)throw Error("Local fixture server unavailable");
 const child=spawn(process.execPath,["tests/page-discussion-ui.mjs"],{env,stdio:"inherit"});
 if(await new Promise(resolve=>child.on("exit",resolve))!==0)process.exitCode=1;
}finally{server.kill()}
