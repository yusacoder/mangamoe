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
test("Initial catalogue preserves stories and captions without consuming Storage", async () => {
  const fresh = new PGlite();
  try {
    await fresh.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email_confirmed_at timestamptz,raw_user_meta_data jsonb);create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[]);",
    );
    for (const path of [
      "migrations/001_moe",
      "migrations/002_linked_pages",
      "migrations/003_captions",
      "initial-catalog",
    ])
      await fresh.exec(readFileSync("supabase/" + path + ".sql", "utf8"));
    const count = async (table) =>
      Number(
        (await fresh.query("select count(*) from " + table)).rows[0].count,
      );
    assert.equal(await count("items"), 7);
    assert.equal(await count("chapters"), 6);
    assert.equal(
      await count("media where bytes=0 and caption is not null"),
      24,
    );
  } finally {
    await fresh.close();
  }
});
