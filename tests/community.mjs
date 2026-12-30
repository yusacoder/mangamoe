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

  await t.test(
    "Algorithm schema rejects forged pages, tracks elapsed reading and atomic shelf",
    async () => {
      await db.exec(
        readFileSync("supabase/migrations/007_algorithm.sql", "utf8"),
      );
      await db.exec(
        "insert into media(path,width,height,bytes,hash) values('algo1',100,100,1,'algo1'); insert into pages(chapter,position,path) select id,1,'algo1' from chapters where book='one';",
      );
      const actor = "a".repeat(64),
        guest = "b".repeat(64);
      const chapter = (
        await db.query("select id from chapters where book='one'")
      ).rows[0].id;
      await db.query("select record_reading($1,true,'one',$2,0,0,true)", [
        actor,
        chapter,
      ]);
      // First event must not credit arbitrary client duration.
      assert.equal(
        (await db.query("select active_seconds from algorithm_reading_hour"))
          .rows[0].active_seconds,
        0,
      );
      await assert.rejects(
        db.query("select record_reading($1,true,'one',$2,0,2,true)", [
          actor,
          chapter,
        ]),
      );
      await assert.rejects(
        db.query("select record_reading($1,true,'one',$2,46,1,true)", [
          actor,
          chapter,
        ]),
      );
      await db.exec(
        "update algorithm_reading_hour set last_at=now()-interval '12 seconds'",
      );
      await db.query("select record_reading($1,true,'one',$2,45,1,false)", [
        actor,
        chapter,
      ]);
      let row = (
        await db.query(
          "select active_seconds,completed from algorithm_reading_hour where actor=$1",
          [actor],
        )
      ).rows[0];
      assert.ok(row.active_seconds >= 11 && row.active_seconds <= 13);
      assert.equal(row.completed, true);
      await db.query("select record_reading($1,false,'one',$2,45,1,true)", [
        guest,
        chapter,
      ]);
      row = (
        await db.query(
          "select active_seconds from algorithm_reading_hour where actor=$1",
          [guest],
        )
      ).rows[0];
      assert.equal(row.active_seconds, 0);
      const uid = (
        await db.query("select id from members where username='alpha'")
      ).rows[0].id;
      // Establish the pre-window shelf state (the preceding metrics test used a favorite).
      await db.query(
        "update shelf set status='Okuyorum' where member=$1 and book='one'",
        [uid],
      );
      await db.query("select save_algorithm_shelf($1,$2,'one','Favorilerim')", [
        uid,
        actor,
      ]);
      await db.query("select save_algorithm_shelf($1,$2,'one','Favorilerim')", [
        uid,
        actor,
      ]);
      const stats = (
        await db.query(
          "select * from algorithm_summary(48,30) where book='one'",
        )
      ).rows[0];
      assert.equal(stats.popular.readers, 1);
      assert.equal(stats.popular.completed, 1);
      assert.equal(stats.popular.favorites, 1);
      assert.equal(stats.popular.guestReaderDays, 0);
      await db.query("select save_algorithm_shelf($1,$2,'one',null)", [
        uid,
        actor,
      ]);
      assert.equal(
        (await db.query("select removed from algorithm_favorite_hour")).rows[0]
          .removed,
        true,
      );
      assert.equal(
        (
          await db.query(
            "select * from algorithm_summary(48,30) where book='one'",
          )
        ).rows[0].popular.favorites,
        0,
      );
      for (const role of ["anon", "authenticated"]) {
        await db.exec("set role " + role);
        await assert.rejects(db.query("select * from algorithm_reading_hour"));
        await assert.rejects(
          db.query("select * from algorithm_summary(48,30)"),
        );
        await assert.rejects(
          db.query("select record_reading($1,true,'one',$2,0,1,true)", [
            actor,
            chapter,
          ]),
        );
        await db.exec("reset role");
      }
      await db.exec(
        "update algorithm_reading_hour set hour=now()-interval '36 days';select clean_algorithm_history()",
      );
      assert.equal(
        (await db.query("select count(*)::int n from algorithm_reading_hour"))
          .rows[0].n,
        0,
      );
    },
  );
  await db.close();
});

import {
  DEFAULT_ALGORITHM,
  parseAlgorithm,
  rankAlgorithm,
  personalizedRecommendations,
} from "../lib/algorithm.ts";
test("Normalized rank uses strong behavior, trend growth and personalized signals", () => {
  const blank = {
    readers: 0,
    guestReaderDays: 0,
    opened: 0,
    completed: 0,
    seconds: 0,
    favorites: 0,
    views: 0,
    community: 0,
    newReaders: 0,
  };
  const a = { ...blank, readers: 3, seconds: 90, completed: 3 };
  const b = { ...blank, readers: 2, seconds: 60, completed: 2, newReaders: 2 };
  const views = { ...blank, views: 10000000 };
  const ranked = rankAlgorithm(
    [
      { book: "old", popular: a, recent: a, previous: a },
      { book: "new", popular: b, recent: b, previous: blank },
      { book: "clicks", popular: views, recent: views, previous: blank },
    ],
    DEFAULT_ALGORITHM,
  );
  assert.equal(ranked.trend[0], "new");
  assert.ok(!ranked.popular.includes("clicks"));
  assert.deepEqual(rankAlgorithm([], DEFAULT_ALGORITHM).popular, []);
  assert.equal(
    parseAlgorithm(JSON.stringify(DEFAULT_ALGORITHM)).weights.complete,
    25,
  );
  assert.equal(
    parseAlgorithm(
      JSON.stringify({ ...DEFAULT_ALGORITHM, weights: { readers: -1 } }),
    ),
    null,
  );
  const items = [
    {
      id: "read",
      kind: "manga",
      data: { format: "Manhwa", genres: "Romantizm" },
    },
    {
      id: "similar",
      kind: "manga",
      data: { format: "Manhwa", genres: "Romantizm" },
    },
    {
      id: "other",
      kind: "manga",
      data: { format: "Manga", genres: "Aksiyon" },
    },
    {
      id: "done",
      kind: "manga",
      data: { format: "Manhwa", genres: "Romantizm" },
    },
  ];
  assert.deepEqual(
    personalizedRecommendations(
      items,
      ["other"],
      [],
      { read: "Favorilerim", done: "Tamamladım" },
      [],
      true,
    ),
    ["similar", "other"],
  );
  assert.deepEqual(
    personalizedRecommendations(items, ["other"], [], {}, [], true),
    ["other"],
  );
  assert.deepEqual(
    personalizedRecommendations(
      items,
      ["other"],
      [],
      { read: "Favorilerim" },
      [],
      false,
    ),
    ["other"],
  );
});

test("Manga discussion migrates legacy text, separates ratings, enforces ownership boundaries", async (t)=>{
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email_confirmed_at timestamptz,raw_user_meta_data jsonb);create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(bucket_id text);alter table storage.objects enable row level security;`);
 for(const migration of ["001_moe.sql","002_linked_pages.sql","003_profile_media.sql","005_community.sql"])await db.exec(readFileSync("supabase/migrations/"+migration,"utf8"));
 await db.exec(`insert into auth.users(raw_user_meta_data) values ('{"username":"alpha"}'),('{"username":"beta"}');insert into items(id,kind,data,publish_at) values('one','manga','{}',now()),('two','manga','{}',now());insert into manga_reviews(member,book,stars,body) select id,'one',5,'Legacy review' from members where username='alpha';insert into review_helpful select m.id,r.id from members m cross join manga_reviews r where m.username='beta';`);
 await db.exec(readFileSync("supabase/migrations/016_community_discussions.sql","utf8"));
 const root=(await db.query("select id from manga_comments")).rows[0].id, alpha=(await db.query("select id from members where username='alpha'")).rows[0].id,beta=(await db.query("select id from members where username='beta'")).rows[0].id;
 await t.test("One legacy discussion and one independent rating",async()=>{
  assert.equal((await db.query("select body,likes from manga_comment_list")).rows[0].body,"Legacy review");
  assert.equal((await db.query("select body,likes from manga_comment_list")).rows[0].likes,1);
  assert.equal((await db.query("select body from review_list")).rows[0].body,null);
  assert.equal((await db.query("select body from manga_reviews")).rows[0].body,"Legacy review");
  await db.exec(`update manga_reviews set stars=4 where member='${alpha}'`);
  assert.equal(Number((await db.query("select stars from review_public_metrics")).rows[0].stars),4);
 });
 let reply,nested;
 await t.test("Nested reply notifications, same manga constraint, immutable relationship",async()=>{
  reply=(await db.query(`insert into manga_comments(member,book,body,parent) values('${beta}','one','Reply','${root}') returning id,root`)).rows[0];
  assert.equal(reply.root,root);
  nested=(await db.query(`insert into manga_comments(member,book,body,parent,spoiler) values('${alpha}','one','Secret reply','${reply.id}',true) returning id,root`)).rows[0];
  assert.equal(nested.root,root);
  const alerts=(await db.query("select * from alerts where event like 'manga-reply:%'")).rows;
  assert.equal(alerts.length,2);assert.ok(alerts.every(a=>!a.body.includes("Secret")));
  await assert.rejects(db.exec(`insert into manga_comments(member,book,body,parent) values('${beta}','two','Wrong manga','${root}')`));
  await assert.rejects(db.exec(`update manga_comments set parent='${nested.id}' where id='${root}'`));
  assert.equal(Number((await db.query("select stars from review_public_metrics")).rows[0].stars),4);
 });
 await t.test("Duplicate id and reactions, restricted members, self-reply suppression",async()=>{
  const same="99999999-9999-4999-8999-999999999999";
  await db.exec(`insert into manga_comments(id,member,book,body,parent) values('${same}','${beta}','one','Own reply','${reply.id}')`);
  await assert.rejects(db.exec(`insert into manga_comments(id,member,book,body,parent) values('${same}','${beta}','one','Duplicate','${reply.id}')`));
  assert.equal((await db.query("select count(*)::int n from alerts where event like 'manga-reply:%'")).rows[0].n,2);
  await db.exec(`insert into manga_comment_likes(member,comment) values('${alpha}','${reply.id}'),('${alpha}','${reply.id}') on conflict do nothing`);
  assert.equal((await db.query(`select likes from manga_comment_list where id='${reply.id}'`)).rows[0].likes,1);
  await db.exec(`insert into community_restrictions(member,reason) values('${beta}','test')`);
  await assert.rejects(db.exec(`insert into manga_comments(member,book,body) values('${beta}','one','Restricted')`));
  await db.exec(`delete from community_restrictions where member='${beta}';delete from manga_comments where id='${same}'`);
 });
 await t.test("Soft delete preserves reply thread and removes hidden text",async()=>{
  await db.exec(`update manga_comments set deleted=true where id='${root}'`);
  const r=(await db.query(`select body,replies from manga_comment_list where id='${root}'`)).rows[0];
  assert.equal(r.body,null);assert.equal(r.replies,2);
  assert.equal((await db.query("select body from review_list")).rows[0].body,null);
  assert.equal((await db.query("select body from manga_reviews")).rows[0].body,"Legacy review");
  await db.exec(`update manga_comments set hidden=true where id='${nested.id}'`);
  assert.equal((await db.query(`select id from manga_comment_list where id='${nested.id}'`)).rows.length,0);
 });
 await t.test("Hidden root excludes descendant reactions and rejects new nested replies",async()=>{
  await db.exec(`update manga_comments set hidden=true where id='${root}'`);
  assert.equal((await db.query(`select id from manga_comment_list where id='${reply.id}'`)).rows.length,0);
  await assert.rejects(db.exec(`insert into manga_comments(member,book,body,parent) values('${alpha}','one','Hidden root','${reply.id}')`));
 });
 await t.test("Anon/authenticated cannot bypass the server",async()=>{
  for(const role of ["anon","authenticated"]){await db.exec("set role "+role);await assert.rejects(db.exec("select * from manga_comments"));await assert.rejects(db.exec("select * from manga_comment_list"));await assert.rejects(db.exec("delete from manga_comment_likes"));await db.exec("reset role")}
 });
 await db.close();
});
