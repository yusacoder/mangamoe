import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
test("Community migration, real ratings and RLS", async (t) => {
  const db = new PGlite();
  await db.exec(
    `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email_confirmed_at timestamptz,raw_user_meta_data jsonb);create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(bucket_id text);alter table storage.objects enable row level security;`,
  );
  for (const migration of [
    "001_moe.sql",
    "002_linked_pages.sql",
    "003_profile_media.sql",
  ])
    await db.exec(readFileSync("supabase/migrations/" + migration, "utf8"));
  await db.exec(
    "insert into auth.users(raw_user_meta_data) values ('{\"username\":\"alpha\"}'), ('{\"username\":\"beta\"}');insert into items(id,kind,data,publish_at) values ('one','manga','{}',now());insert into chapters(book,num,title,publish_at) values('one',1,'first',now());insert into shelf(member,book,stars) select id,'one',5 from members where username='alpha';insert into activity(member,kind,subject,body) select m.id,'comment',c.id::text,'Legacy text' from members m cross join chapters c where m.username='alpha';",
  );
  await db.exec(readFileSync("supabase/migrations/005_community.sql", "utf8"));
  await t.test("Preserve existing stars and chapter comments", async () => {
    assert.equal(
      (await db.query("select stars,body from manga_reviews")).rows[0].body,
      null,
    );
    assert.equal(
      (await db.query("select body from chapter_comments")).rows[0].body,
      "Legacy text",
    );
    assert.equal(
      Number((await db.query("select stars from metrics")).rows[0].stars),
      5,
    );
  });
  await t.test("Unique ratings and correct distribution", async () => {
    await assert.rejects(
      db.exec(
        "insert into manga_reviews(member,book,stars) select id,'one',4 from members where username='alpha'",
      ),
    );
    await assert.rejects(
      db.exec(
        "insert into manga_reviews(member,book,stars) select id,'one',6 from members where username='beta'",
      ),
    );
    await db.exec(
      "insert into manga_reviews(member,book,stars,body) select id,'one',2,'Real review' from members where username='beta'",
    );
    const r = (
      await db.query("select stars,count,two,five from review_public_metrics")
    ).rows[0];
    assert.equal(Number(r.stars), 3.5);
    assert.equal(r.count, 2);
    assert.equal(r.two, 1);
    assert.equal(r.five, 1);
    await db.exec("update manga_reviews set hidden=true where stars=5");
    assert.equal(
      Number((await db.query("select stars from metrics")).rows[0].stars),
      2,
    );
  });
  await t.test(
    "Performance migration preserves metric semantics and permissions",
    async () => {
      await db.exec(
        "insert into items(id,kind,data) values ('empty','manga','{}'); update shelf set status='Favorilerim'; insert into visits(item,visitor,day) values ('one','x',current_date),('one','y',current_date-2),('one','x',current_date-8);",
      );
      const before = (await db.query("select * from metrics order by id")).rows;
      await db.exec(
        readFileSync("supabase/migrations/006_performance.sql", "utf8"),
      );
      assert.deepEqual(
        (await db.query("select * from metrics order by id")).rows,
        before,
      );
      assert.equal(before.find((r) => r.id === "one").fans, 1);
      assert.equal(before.find((r) => r.id === "one").views, 3);
      assert.equal(before.find((r) => r.id === "one").daily, 1);
      assert.equal(before.find((r) => r.id === "one").weekly, 2);
      assert.equal(before.find((r) => r.id === "empty").views, 0);
      for (const role of ["anon", "authenticated"]) {
        await db.exec("set role " + role);
        await assert.rejects(db.exec("select * from metrics"));
        await db.exec("reset role");
      }
    },
  );
  await t.test(
    "No direct database reads or writes for visitors and users",
    async () => {
      for (const role of ["anon", "authenticated"]) {
        await db.exec("set role " + role);
        for (const query of [
          "select * from manga_reviews",
          "select * from review_list",
          "select * from chapter_comments",
          "select * from community_reports",
          "update community_restrictions set reason='x'",
        ])
          await assert.rejects(db.exec(query));
        await db.exec("reset role");
      }
    },
  );
  await db.close();
});
