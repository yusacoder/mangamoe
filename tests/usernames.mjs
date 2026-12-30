import {test} from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {readFileSync,readdirSync} from "node:fs";
import {normalizeUsername,validUsername} from "../lib/username.ts";

const founder="11111111-1111-4111-8111-111111111111";
const a="22222222-2222-4222-8222-222222222222", b="33333333-3333-4333-8333-333333333333", c="44444444-4444-4444-8444-444444444444";
const migration="20261230163500_lowercase_usernames.sql";
test("Username folding, migration collisions, archive and founder protections",async()=>{
 const db=new PGlite();
 try{
  await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email_confirmed_at timestamptz,raw_user_meta_data jsonb,raw_app_meta_data jsonb);create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(bucket_id text);alter table storage.objects enable row level security;");
  for(const file of readdirSync("supabase/migrations").filter(s=>s.endsWith(".sql")&&s<migration).sort()) await db.exec(readFileSync("supabase/migrations/"+file,"utf8"));
  // Simulate a legacy database lacking the case-folded uniqueness index.
  await db.exec("drop index usernames");
  await db.query("insert into auth.users(id,email_confirmed_at,raw_user_meta_data) values($1,now(),'{}'),($2,now(),'{\"username\":\"ALI\"}'),($3,now(),'{\"username\":\"ali\"}'),($4,now(),'{\"username\":\"ali_2\"}')",[founder,a,b,c]);
  await db.query("select claim_founder($1)",[founder]);
  await db.query("update members set profile=jsonb_build_object('bio','survives') where id=$1",[a]);
  await db.query("insert into activity(member,kind,subject,body) values($1,'follow',$2,'')",[a,b]);
  await db.exec(readFileSync("supabase/migrations/"+migration,"utf8"));
  const rows=(await db.query("select id,username,role,profile from members order by id")).rows;
  assert.equal(rows[0].username,"yusha");assert.equal(rows[0].role,"Kurucu");
  assert.equal(rows[1].username,"ali_3");assert.equal(rows[1].profile.bio,"survives");
  assert.equal(rows[2].username,"ali");assert.equal(rows[3].username,"ali_2");
  assert.equal((await db.query("select owner_id from foundation")).rows[0].owner_id,founder);
  assert.equal((await db.query("select member from activity")).rows[0].member,a);
  assert.equal((await db.query("select subject from activity")).rows[0].subject,b);
  assert.equal((await db.query("select count(*)::int n from alerts where event='username-lowercase-20261230'")).rows[0].n,2);
  const lookup=async name=>(await db.query("select resolve_member_username($1) name",[name])).rows[0].name;
  assert.equal(await lookup("Yusha"),"yusha");assert.equal(await lookup("YUSHA"),"yusha");
  assert.equal(await lookup("ALI"),"ali_3");assert.equal(await lookup("ali"),"ali");
  for(const name of ["Yusha"," YUSHA ","AnimeFan123","İŞIK_ı","ＦＯＯ","ÉVE","MÃK","ünlü","x y","a-b","a\u0301li"]){
   const value=normalizeUsername(name);
   assert.equal((await db.query("select normalize_member_username($1) normalized",[name])).rows[0].normalized,value);
  }
  assert.equal(normalizeUsername("İŞIK_ı"),"isik_i");assert.ok(validUsername("isik_i")); assert.ok(!validUsername(normalizeUsername("iki kelime")));
  for(const sql of ["update members set role='Üye' where id=$1","update members set banned=true where id=$1","update members set username='elsewhere' where id=$1","delete from members where id=$1"])await assert.rejects(db.query(sql,[founder]));
  await assert.rejects(db.exec("insert into auth.users(raw_user_meta_data) values ('{\"username\":\"YuSha\"}')"));
  await assert.rejects(db.exec("insert into auth.users(raw_user_meta_data) values ('{\"username\":\"Ali\"}')"));
  await db.exec("insert into auth.users(raw_user_meta_data) values ('{\"username\":\"NEW_USER\"}')");
  const user=(await db.query("select id from members where username='new_user'")).rows[0];
  assert.ok(user);
  await db.exec("set role service_role");
  assert.equal((await db.query("select save_member_username($1,'Renamed') name",[user.id])).rows[0].name,"renamed");
  await assert.rejects(db.query("select save_member_username($1,'another')",[user.id]),/rate/);
  assert.equal(await lookup("new_user"),"renamed");
  assert.equal(await lookup("NEW_USER"),"renamed");
  await assert.rejects(db.query("select save_member_username($1,'otherfounder')",[founder]),/forbidden/);
  await db.exec("reset role");
  await assert.rejects(db.exec("insert into auth.users(raw_user_meta_data) values ('{\"username\":\"NEW_USER\"}')"));
  // Same canonical metadata cannot prevent OAuth registration (including
  // founder, reserved aliases and existing generated UUID-style handles).
  for(const name of ["YuSha","new_user","Renamed","BÜYÜK","*)?",""]){
   const row=(await db.query("insert into auth.users(raw_user_meta_data,raw_app_meta_data) values ($1,'{\"provider\":\"google\"}') returning id",[JSON.stringify({username:name})])).rows[0];
   const saved=(await db.query("select username from members where id=$1",[row.id])).rows[0].username;
   if(name==="BÜYÜK") assert.equal(saved,"buyuk");
   else assert.match(saved,/^u_[a-f0-9]{20}$/);
  }
  await db.query("delete from auth.users where id=$1",[user.id]);
  assert.equal(await lookup("new_user"),null);
  assert.equal(await lookup("NEW_USER"),null);
  await assert.rejects(db.exec("insert into auth.users(raw_user_meta_data) values ('{\"username\":\"NEW_USER\"}')"));
  for(const role of ["anon","authenticated"]){
   await db.exec("set role "+role);
   for(const sql of ["select * from username_history","select resolve_member_username('ali')","select save_member_username(null,'other')","update members set username='admin'"])await assert.rejects(db.exec(sql));
   await db.exec("reset role");
  }
 }finally{await db.close()}
})
