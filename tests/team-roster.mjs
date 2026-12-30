import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync,readdirSync } from "node:fs";

test("Team directory presentation settings are separate from permissions, founder protected",async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(bucket_id text);alter table storage.objects enable row level security;");
 for(const f of readdirSync("supabase/migrations").filter(x=>x.endsWith(".sql")).sort()) await db.exec(readFileSync("supabase/migrations/"+f,"utf8"));
 const [owner,member,staff]=Array.from({length:3},()=>crypto.randomUUID());
 const q=(sql,p=[])=>db.query(sql,p);
 for(const id of [owner,member,staff])await q("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",[id,id+"@example.invalid"]);
 await q("select claim_founder($1)",[owner]);
 for(const role of ["anon","authenticated"]){
  await db.exec("set role "+role);
  await assert.rejects(db.exec("select * from moe_team_roster"));
  await assert.rejects(db.exec("select * from moe_team_directory"));
  await assert.rejects(q("select moe_team_save($1,$2,$3)",[owner,member,{}]));
  await db.exec("reset role");
 }
 await db.exec("set role service_role");
 await q("select desk_write($1,'staff',$2)",[owner,{action:"set",id:staff,roles:["news"],reason:"test"}]);
 const roster=async id=>(await q("select included,hidden,featured,sort_order,team_roles,joined_at,duties from moe_team_directory where id=$1",[id])).rows[0];
 assert.equal((await roster(owner)).included,true);
 assert.equal((await roster(staff)).included,true);
 assert.equal((await roster(member)).included,false);
 const payload={included:true,hidden:false,featured:true,order:-2,roles:["news","chapters"]};
 const set=(a,b,p=payload)=>q("select moe_team_save($1,$2,$3)",[a,b,p]);
 await assert.rejects(set(member,member),/forbidden/);
 await assert.rejects(set(staff,member),/forbidden/);
 await assert.rejects(set(owner,owner),/protected/);
 await assert.rejects(set(owner,member,{...payload,roles:["owner"]}),/invalid/);
 await set(owner,member);
 let r=await roster(member);
 assert.equal(r.included,true);assert.equal(r.featured,true);assert.equal(r.sort_order,-2);
 assert.deepEqual(r.team_roles,["chapters","news"]);assert.deepEqual(r.duties,[]);
 const joined=r.joined_at;
 await set(owner,member,{...payload,hidden:true});
 assert.equal((await roster(member)).hidden,true);
 await set(owner,member,{...payload,included:false});
 r=await roster(member);assert.equal(r.included,false);assert.deepEqual(r.joined_at,joined);
 await set(owner,staff,{...payload,included:false});
 assert.equal((await roster(staff)).included,false);
 assert.deepEqual((await roster(staff)).duties,["news"]);
 const logs=await q("select count(*)::int n from admin_activity_logs where action='teamSave'");
 assert.equal(logs.rows[0].n,4);
});
