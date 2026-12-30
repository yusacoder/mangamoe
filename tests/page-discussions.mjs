import test from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {readFileSync,readdirSync} from "node:fs";

test("Unified native/page/external discussion scopes and privacy",async t=>{
 const d=new PGlite();t.after(()=>d.close());
 const q=async(sql,params=[])=>(await d.query(sql,params)).rows;
 const one=async(sql,params=[])=>(await q(sql,params))[0];
 await d.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(bucket_id text);alter table storage.objects enable row level security;");
 for(const file of readdirSync("supabase/migrations").filter(x=>x.endsWith(".sql")).sort())await d.exec(readFileSync("supabase/migrations/"+file,"utf8"));
 const [a,b]=[crypto.randomUUID(),crypto.randomUUID()];
 for(const [id,name] of [[a,"readerone"],[b,"readertwo"]])
  await q("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,now(),$3)",[id,id+"@example.invalid",{username:name}]);
 await d.exec("insert into items(id,kind,data,publish_at) values('story','manga','{}',now()),('other','manga','{}',now());");
 const c=(await one("insert into chapters(book,num,title,publish_at) values('story',1,'Chapter',now()) returning id")).id;
 const other=(await one("insert into chapters(book,num,title,publish_at) values('other',1,'Chapter',now()) returning id")).id;
 const draft=(await one("insert into chapters(book,num,title) values('story',2,'Draft') returning id")).id;
 const legacy=(await one("insert into chapter_comments(member,chapter,body) values($1,$2,'legacy') returning id",[a,c])).id;
 const root=(await one("insert into manga_comments(member,book,body,chapter_id,page_id,page_position) values($1,'story','page-root',$2,$3,1) returning id",[a,c,"a".repeat(64)])).id;
 const general=(await one("insert into manga_comments(member,book,body) values($1,'story','general') returning id",[b])).id;
 await t.test("Legacy plus scoped comments share one visible view, page identity immutable",async()=>{
  assert.equal((await q("select id from manga_comment_list where book='story'")).length,3);
  assert.deepEqual(await one("select source,chapter_id,chapter_label,page_id from manga_comment_list where id=$1",[legacy]),{source:"legacy",chapter_id:c,chapter_label:"1",page_id:null});
  assert.equal((await one("select page_id from manga_comment_list where id=$1",[root])).page_id,"a".repeat(64));
  await assert.rejects(q("update manga_comments set page_id=$1 where id=$2",["b".repeat(64),root]),/immutable/);
  assert.equal((await q("select id from manga_comment_list where chapter_id=$1",[c])).length,2);
  assert.equal((await q("select id from manga_comment_list where chapter_id=$1 and page_id=$2",[c,"a".repeat(64)])).length,1);
  assert.equal((await q("select id from manga_comment_list where chapter_id is null and external_label is null")).length,1);
 });
 await t.test("Wrong or unpublished chapter rejected, replies inherit immutable anchor",async()=>{
  for(const chapter of [other,draft])await assert.rejects(q("insert into manga_comments(member,book,body,chapter_id) values($1,'story','bad',$2)",[a,chapter]),/invalid chapter/);
  const reply=await one("insert into manga_comments(member,book,body,parent,chapter_id,page_id,page_position) values($1,'story','reply',$2,$3,$4,4) returning root,chapter_id,page_id,page_position",[b,root,other,"b".repeat(64)]);
  assert.deepEqual(reply,{root,chapter_id:c,page_id:"a".repeat(64),page_position:1});
  const lreply=(await one("insert into chapter_comments(member,chapter,body,parent) values($1,$2,'legacy reply',$3) returning id",[b,c,legacy])).id;
  const nested=(await one("insert into chapter_comments(member,chapter,body,parent) values($1,$2,'nested',$3) returning id",[a,c,lreply])).id;
  assert.equal((await one("select root from manga_comment_list where id=$1",[nested])).root,legacy);
 });
 await t.test("External labels remain exact, disabled or unapproved source hides scope",async()=>{
  const source=(await one("select id from moe_sources where name='Toontaku'")).id;
  const url="https://toontaku.com/seri/qa/bolum/10.10";
  await q("insert into moe_matches(source,external,book,title,meta,score,reasons,automatic,decision,links) values($1,'https://toontaku.com/sitemap-series/qa.xml','story','Story','{}',100,'{}',true,'yes',$2)",[source,[url]]);
  const ext=(await one("insert into manga_comments(member,book,body,external_label,external_url,page_id,page_position) values($1,'story','ext',$2,$3,$4,1) returning id",[a,"10.10",url,"c".repeat(64)])).id;
  assert.equal((await one("select chapter_label from manga_comment_list where id=$1",[ext])).chapter_label,"10.10");
  await assert.rejects(q("insert into manga_comments(member,book,body,external_label,external_url) values($1,'story','wrong','10.1',$2)",[a,url]),/invalid chapter/);
  await q("update moe_sources set enabled=false where id=$1",[source]);
  assert.equal((await q("select id from manga_comment_list where id=$1",[ext])).length,0);
  await q("update moe_sources set enabled=true where id=$1",[source]);
  assert.equal((await one("select reader_external,reader_position from desk_comments where id=$1",[ext])).reader_external,"10.10");
 });
 await t.test("Likes, mentions, reports and moderation reuse current structures",async()=>{
  await q("insert into manga_comment_likes(member,comment) values($1,$2) on conflict do nothing",[b,root]);
  await q("delete from manga_comment_likes where member=$1 and comment=$2",[b,root]);
  await q("insert into manga_comment_likes(member,comment) values($1,$2) on conflict do nothing",[b,root]);
  assert.equal((await one("select count(*)::int n from alerts where event like 'manga-like:%' and member=$1",[a])).n,1);
  await q("insert into manga_comments(member,book,body) values($1,'story','@readertwo @readertwo mention test')",[a]);
  assert.equal((await one("select count(*)::int n from alerts where event like 'manga-mention:%' and member=$1",[b])).n,1);
  await q("insert into community_reports(member,discussion,reason) values($1,$2,'report')",[b,root]);
  assert.equal((await one("select reports::int,reader_position from desk_comments where id=$1",[root])).reports,1);
  assert.equal((await one("select reader_position from desk_comments where id=$1",[root])).reader_position,1);
  await q("update manga_comments set hidden=true where id=$1",[root]);
  assert.equal((await q("select id from manga_comment_list where id=$1 or root=$1",[root])).length,0);
  await q("update manga_comments set hidden=false where id=$1",[root]);
  await q("insert into activity(member,kind,subject,body) values($1,'block',$2,'')",[a,b]);
  await assert.rejects(q("insert into manga_comments(member,book,body,parent) values($1,'story','blocked reply',$2)",[b,root]),/forbidden/);
 });
 await t.test("Data API roles cannot read or mutate scoped comments",async()=>{
  for(const role of ["anon","authenticated"]){
   await d.exec("set role "+role);
   await assert.rejects(d.exec("select * from manga_comment_list"));
   await assert.rejects(q("update manga_comments set page_position=2 where id=$1",[root]));
   await d.exec("reset role");
  }
  assert.equal((await q("select id from manga_comment_list where id=$1",[general])).length,1);
 });
});
