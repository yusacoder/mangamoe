import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
const staff=process.argv.includes('staff');
const mock=fileURLToPath(new URL(staff?'./fixtures/staff-db.cjs':'./fixtures/reading-discussion-db.cjs',import.meta.url));
const env={...process.env,MOE_PROJECT_REF:'abcdefghijklmnopqrst',MOE_SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',MOE_PUBLISHABLE_KEY:'qa-public-only',MOE_SECRET_KEY:'qa-server-only',MOE_IMPORT_HOSTS:'images.example.org',NODE_OPTIONS:'--require='+mock};
delete env.VERCEL;delete env.VERCEL_ENV;env.MOE_QA_PANEL_FIXTURE=process.argv.includes('panel')?'true':'false';
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','localhost','--port','3198'],{env,stdio:'inherit'});
try {
 let ready=false;
 for(let i=0;i<30;i++){try{if((await fetch('http://localhost:3198/')).ok){ready=true;break;}}catch{}await sleep(1000);}
 if(!ready)throw new Error('Local QA server unavailable');
 const test=spawn(process.execPath,[staff?'tests/staff-ui.mjs':process.argv.includes('panel')?'tests/panel-reading-ui.mjs':'tests/reading-discussion-ui.mjs'],{env,stdio:'inherit'});
 const status=await new Promise(resolve=>test.on('exit',resolve));if(status!==0)process.exitCode=1;
}finally{server.kill();}
