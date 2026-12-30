import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
test('Member reading saves, stale requests, deletion cutoff and privacy',async()=>{
 const db=new PGlite();
 try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email_confirmed_at timestamptz,raw_user_meta_data jsonb);create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[])");
 for(const f of ['001_moe.sql','015_reading_progress.sql']) await db.exec(readFileSync('supabase/migrations/'+f,'utf8'));
 const a='12345678-1111-4111-8111-111111111111',b='22345678-2222-4222-8222-222222222222';
 await db.query("insert into auth.users(id) values ($1),($2)",[a,b]);
 await db.exec("insert into items(id,kind,data,publish_at) values ('one','manga','{}',now()),('two','manga','{}',now());insert into media(path,width,height,bytes,hash) values('x',800,900,10,'x'),('y',800,900,10,'y');");
 const c=(await db.query("select save_chapter('one',1,'translation','1',now(),array['x','y']) as id")).rows[0].id;
 const time=Date.now()-100;
 const data={id:'one',chapter:c,time,page:1,seen:[0,1],marks:[],seconds:10,offset:0};
 const save=async(member,d)=>(await db.query('select public.moe_save_progress($1,$2) ok',[member,d])).rows[0].ok;
 assert.equal(await save(a,data),true);
 assert.equal(await save(a,{...data,page:0,time:time-1}),false);
 assert.equal(await save(b,{...data,page:0,seen:[0]}),true);
 assert.equal((await db.query("select data from progress where member=$1",[a])).rows[0].data.completed,true);
 assert.equal((await db.query("select data from progress where member=$1",[b])).rows[0].data.completed,false);
 await assert.rejects(save(a,{...data,id:'two'}));
 for(const role of ['anon','authenticated']){
 await db.exec('set role '+role);
 await assert.rejects(db.query('select * from progress'));
 await assert.rejects(db.query('select * from reading_cutoff'));
 await assert.rejects(save(a,data));
 await db.exec('reset role');
 }
 await db.query('select public.moe_manage_progress($1,$2,false)',[a,'one']);
 assert.equal((await db.query("select data from progress where member=$1",[a])).rows[0].data.hidden,true);
 assert.equal(await save(a,{...data,time:Date.now()+1000}),true);
 assert.equal((await db.query("select data from progress where member=$1",[a])).rows[0].data.hidden,false);
 await db.query('select public.moe_manage_progress($1,$2,true)',[a,'one']);
 assert.equal(await save(a,data),false);
 assert.equal((await db.query("select member from progress")).rows[0].member,b);
 await db.exec("update chapters set publish_at=null");
 await assert.rejects(save(a,{...data,time:Date.now()+2000}));
 }finally{await db.close()}
});
