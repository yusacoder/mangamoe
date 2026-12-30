import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {defaultShellConfig} from "../lib/shell.ts";
import {defaultSupport} from "../lib/support.ts";
test("Apply the complete migration series to existing data without changing records",async()=>{
 const db=new PGlite();
 try {
  await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email_confirmed_at timestamptz,raw_user_meta_data jsonb);create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(bucket_id text);alter table storage.objects enable row level security;");
  const migrations=readdirSync("supabase/migrations").filter(s=>s.endsWith(".sql")).sort();
  for(const file of migrations.filter(s=>s<"009"))await db.exec(readFileSync("supabase/migrations/"+file,"utf8"));
  const founder="11111111-1111-4111-8111-111111111111",member="22222222-2222-4222-8222-222222222222";
  await db.query("insert into auth.users(id,email_confirmed_at) values ($1,now()),($2,now())",[founder,member]);
  await db.query("select public.claim_founder($1)",[founder]);
  await db.exec("insert into public.items(id,kind,data,publish_at) values('sample','manga','{\"title\":\"Existing\"}',now());update settings set data=data||'{\"hero\":\"preserve\",\"supportConfig\":\"{\\\"enabled\\\":true}\"}';select count_support_unanswered('Teknik');insert into storage.objects values ('avatars'),('profile-banners'),('moe-pages');");
  const snapshot=async()=>({members:(await db.query("select id,username,role,profile from members order by id")).rows,items:(await db.query("select id,kind,data,publish_at from items order by id")).rows,settings:(await db.query("select data from settings")).rows,storage:(await db.query("select bucket_id from storage.objects order by bucket_id")).rows,counts:(await db.query("select * from support_unanswered")).rows});
  const before=await snapshot();
  for(const file of migrations.filter(s=>s>="009"))await db.exec(readFileSync("supabase/migrations/"+file,"utf8"));
  // The only intentional account-field migration changes the reserved founder display handle.
  before.members=before.members.map(p=>({...p,username:p.username.toLowerCase()}));
  assert.deepEqual(await snapshot(),before);
  for(const role of ["anon","authenticated"]){
   await db.exec("set role "+role);
   for(const sql of ["select save_profile_media_v2(null,'avatar','', '{}')","select save_member_badge(null,'Üye','x')","select save_shell_config('{}',null)","select patch_site_settings('{}')","select save_support_config('{}')","select discussion_reactions('comment','x')"])
    await assert.rejects(db.exec(sql));
   await db.exec("reset role");
  }
  await db.exec("set role service_role");
  await db.query("select save_shell_config($1,$2)",[JSON.stringify({...defaultShellConfig,supportEmail:"yardim@mangamoe.net"}),founder]);
  await db.query("select save_support_config($1)",[JSON.stringify({...defaultSupport,email:"destek@mangamoe.net"})]);
  await db.query("select patch_site_settings($1)",[JSON.stringify({title:"Manga Moe"})]);
  await db.exec("reset role");
  const data=(await db.query("select data from settings")).rows[0].data;
  assert.equal(data.hero,"preserve");assert.equal(data.supportEmail,"destek@mangamoe.net");assert.ok(data.shellConfig&&data.supportConfig);assert.equal(data.title,"Manga Moe");
 }finally{await db.close()}
});
