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
      `insert into items(id,kind,data) values ('one','manga','{"mal_id":"23"}');insert into media values('x',null,1,1,12,'a');select save_chapter('one',1,'first','1',now(),array['x']);`,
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
  await db.close();
});
