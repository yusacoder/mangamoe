import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const db = new PGlite();
const uid = "11111111-1111-4111-8111-111111111111";
test("Fresh database / emulated Supabase schemas", async (t) => {
  await db.exec(
    `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email_confirmed_at timestamptz,raw_user_meta_data jsonb);create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[]);`,
  );
  await db.exec(readFileSync("supabase/migrations/001_moe.sql", "utf8"));
  await db.exec(
    readFileSync("supabase/migrations/002_linked_pages.sql", "utf8"),
  );
  await t.test("UUID only + confirmed email + immutable founder", async () => {
    await assert.rejects(
      db.exec(
        `insert into auth.users(raw_user_meta_data) values('{"username":"Yusha"}')`,
      ),
    );
    await db.exec(`insert into auth.users(id) values('${uid}')`);
    await assert.rejects(db.exec(`select claim_founder('${uid}')`));
    await db.exec(
      `update auth.users set email_confirmed_at=now();select claim_founder('${uid}')`,
    );
    for (const q of [
      "update members set banned=true",
      "update members set role='Üye'",
      "delete from members",
      "delete from auth.users",
    ])
      await assert.rejects(db.exec(q));
  });
  await t.test("Atomic publishing + duplicate protection", async () => {
    await db.exec(
      `insert into items(id,kind,data) values ('one','manga','{"mal_id":"23"}');insert into media(path,owner_id,width,height,bytes,hash) values('x',null,1,1,12,'a');select save_chapter('one',1,'first','1',now(),array['x']);`,
    );
    for (const q of [
      `insert into items(id,kind,data) values ('two','manga','{"mal_id":"023"}')`,
      ...["'x','x'", "'invalid'", ""].map(
        (x) =>
          `select save_chapter('one',1,'new','1',now(),array[${x}]::text[])`,
      ),
    ])
      await assert.rejects(db.exec(q));
    assert.equal(
      (await db.query("select title from chapters")).rows[0].title,
      "first",
    );
  });
  await t.test(
    "Guest & member cannot read pages, drafts or change role",
    async () => {
      for (const role of ["anon", "authenticated"]) {
        await db.exec("set role " + role);
        for (const q of [
          "select * from pages",
          "select * from items",
          "update members set role='Kurucu'",
          `select claim_founder('${uid}')`,
        ])
          await assert.rejects(db.exec(q));
        await db.exec("reset role");
      }
    },
  );
  await t.test("Rate limit", async () => {
    for (const expect of [true, true, false])
      assert.equal(
        (await db.query("select allow_request('test',2,30) ok")).rows[0].ok,
        expect,
      );
  });
  await t.test("Scheduled releases and idempotent alerts", async () => {
    await db.exec(
      "insert into shelf(member,book,status) select id,'one','Okuyorum' from members;update items set publish_at=now(),data=jsonb_build_object('title','Kısa öykü');update chapters set publish_at=now()+interval '1 hour';select notify_chapters()",
    );
    assert.equal((await db.query("select * from alerts")).rows.length, 0);
    await db.exec(
      "update chapters set publish_at=now();select notify_chapters();select notify_chapters()",
    );
    assert.equal((await db.query("select * from alerts")).rows.length, 1);
  });
  await t.test("Direct links only store metadata", async () => {
    await db.exec(
      "insert into media(path,width,height,bytes,hash,source_url) values ('link:a',800,900,0,'link:a','https://images.example.org/a.png');select save_chapter('one',2,'mixed','1',now(),array['link:a','x']);",
    );
    assert.deepEqual(
      (
        await db.query(
          "select path from pages join chapters c on c.id=chapter where num=2 order by position",
        )
      ).rows.map((x) => x.path),
      ["link:a", "x"],
    );
    await assert.rejects(
      db.exec("update media set bytes=1 where path='link:a'"),
    );
  });
  await db.close();
});

import { requireExpectedMember } from "../lib/expected-member.ts";
test("Account transition assertion rejects old-account writes after cookies rotate", () => {
  assert.doesNotThrow(()=>requireExpectedMember(uid,uid));
  assert.doesNotThrow(()=>requireExpectedMember(null,undefined));
  assert.doesNotThrow(()=>requireExpectedMember(undefined,uid)); // old browser
  assert.throws(()=>requireExpectedMember(uid,undefined),/forbidden/);
  assert.throws(()=>requireExpectedMember(null,uid),/forbidden/);
  assert.throws(()=>requireExpectedMember("22222222-2222-4222-8222-222222222222",uid),/forbidden/);
});

test("Storage restrictions, badge CAS and scoped reaction RPC", async () => {
  const local = new PGlite();
  try {
    await local.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email_confirmed_at timestamptz,raw_user_meta_data jsonb);create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(bucket_id text);alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated;grant select,insert,update,delete on storage.objects to anon,authenticated;create policy accidental_allow_all on storage.objects for all to authenticated,anon using(true) with check(true);");
    await local.exec(readFileSync("supabase/migrations/001_moe.sql", "utf8"));
    await local.exec(readFileSync("supabase/migrations/003_profile_media.sql", "utf8"));
    await local.exec(readFileSync("supabase/migrations/011_security.sql", "utf8"));
    await local.exec("insert into storage.objects values ('moe-pages'),('moe-incoming'),('avatars'),('profile-banners'),('other')");
    for(const role of ["anon","authenticated"]){
      await local.exec("set role "+role);
      assert.deepEqual((await local.query("select bucket_id from storage.objects")).rows,[{bucket_id:"other"}]);
      await assert.rejects(local.exec("insert into storage.objects values ('moe-pages')"));
      await assert.rejects(local.exec("select public.save_member_badge('"+uid+"','Üye','forged')"));
      await assert.rejects(local.exec("select public.discussion_reactions('comment','first')"));
      await local.exec("reset role");
    }
    const other="22222222-2222-4222-8222-222222222222";
    await local.exec("insert into auth.users(id) values ('"+uid+"'),('"+other+"')");
    await local.exec("update members set profile='{ \"avatar\":\"new\",\"private\":\"Evet\" }' where id='"+uid+"'");
    await local.exec("set role service_role");
    assert.equal((await local.query("select public.save_member_badge($1,'Üye','check') as ok",[uid])).rows[0].ok,true);
    assert.equal((await local.query("select public.save_member_badge($1,'Yönetici','bad') as ok",[uid])).rows[0].ok,false);
    assert.deepEqual((await local.query("select profile from members where id=$1",[uid])).rows[0].profile,{avatar:"new",private:"Evet",badge:"check"});
    await local.exec("reset role");
    const post1=(await local.query("insert into activity(member,kind,subject,body) values ($1,'comment','first','visible') returning id",[uid])).rows[0].id;
    const post2=(await local.query("insert into activity(member,kind,subject,body) values ($1,'comment','second','unrelated') returning id",[uid])).rows[0].id;
    await local.query("insert into activity(member,kind,subject,body) values ($1,'like',$2,'private payload'),($1,'like',$3,'unrelated payload')",[other,post1,post2]);
    const rows=(await local.query("select * from public.discussion_reactions('comment','first')")).rows;
    assert.equal(rows.length,1);
    assert.equal(rows[0].subject,post1);
    assert.equal(Object.hasOwn(rows[0],"body"),false);
  }finally{await local.close()}
});

test("Actual algorithm endpoint rejects a cross-account write before RPC", async () => {
  const { default: ts } = await import("typescript");
  const { z } = await import("zod");
  const code = ts.transpileModule(readFileSync("app/api/algorithm/route.ts","utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText;
  let actual=uid,writes=0;
  const modules={
    zod:{z},
    "@/lib/expected-member":{requireExpectedMember},
    "@/lib/http":{post:fn=>fn,slug:z.string().regex(/^[a-z0-9-]{1,100}$/)},
    "@/lib/server":{
      identity:async()=>({user:actual?{id:actual}:undefined,owner:false}),
      freshSettings:async()=>({}),
      automatedCrawler:async()=>false,
      digest:()=> "a".repeat(64),ip:async()=> "mock",limit:async()=>{},
      db:()=>({rpc:async()=>{writes++;return {data:true}}}),
      check:r=>r.data
    }
  };
  const exports={};
  new Function("require","exports",code)(name=>modules[name],exports);
  const event={book:"sample",chapter:uid,activeSeconds:0,opened:true,seen:0,expectedMember:uid};
  await exports.POST(event);
  assert.equal(writes,1);
  actual="22222222-2222-4222-8222-222222222222";
  await assert.rejects(exports.POST(event),/forbidden/);
  actual=null;
  await assert.rejects(exports.POST(event),/forbidden/);
  assert.equal(writes,1);
  await exports.POST({...event,expectedMember:null});
  assert.equal(writes,2);
});
