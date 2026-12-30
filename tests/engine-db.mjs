import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
test("Leases, recovery, RLS, protected chapters, atomic URL publication and replay", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email_confirmed_at timestamptz,raw_user_meta_data jsonb);create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(bucket_id text);alter table storage.objects enable row level security;",
    );
    for (const file of readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort())
      await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await assert.rejects(db.exec("select * from moe_jobs"));
      await assert.rejects(db.exec("select moe_claim()"));
      await db.exec("reset role");
    }
    const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];
    await db.exec(`insert into items(id,kind,data,publish_at) values('book','manga','{"title":"Test","mal_id":"1","format":"Manga"}',now());
 update moe_sources set enabled=name='MangaBul',publish=name='MangaBul';`);
    const j = await one("select * from moe_claim()");
    assert.equal(await one("select * from moe_claim()"), undefined);
    await db.exec("update moe_jobs set due=now()-interval '3 minutes'");
    const next = await one("select * from moe_claim()");
    assert.equal(next.id, j.id);
    assert.notEqual(next.lease, j.lease);
    await db.exec(`update moe_jobs set state='done';
 insert into moe_matches(source,external,book,title,meta,score,reasons,automatic) select id,'series','book','Title','{}',100,'{}',true from moe_sources where enabled;
 insert into chapters(book,num,title) values ('book',2,'Manual');`);
    const payload = {
      book: "book",
      mal: "1",
      series: "series",
      number: "1",
      volume: "1",
      publishedAt: "2026-01-01",
      language: "tr",
      pageCount: 2,
      externalChapterId: "c",
    };
    const images = ["a", "b"].map((x) => ({
      url: "https://example.org/" + x,
      path: "link:" + x,
      width: 300,
      height: 400,
    }));
    const release = async (p, imgs) => {
      await db.query(
        "insert into moe_jobs(source,task,payload) values($1,'import',$2)",
        [j.source, p],
      );
      const job = await one("select * from moe_claim()");
      try {
        return (
          await one("select moe_release($1,$2,$3) result", [
            job.id,
            job.lease,
            JSON.stringify(imgs),
          ])
        ).result;
      } finally {
        await db.query("update moe_jobs set state='done' where id=$1", [
          job.id,
        ]);
      }
    };
    await assert.rejects(release(payload, images.slice(1)));
    assert.equal((await one("select count(*)::int n from media")).n, 0);
    assert.equal(await release(payload, images), "published");
    assert.equal(await release(payload, images), "version");
    assert.equal(
      await release(
        { ...payload, number: "2", externalChapterId: "c2" },
        images,
      ),
      "protected",
    );
    assert.equal(
      (await one("select title from chapters where num=2")).title,
      "Manual",
    );
    assert.deepEqual(
      (await db.query("select path from pages order by position")).rows.map(
        (x) => x.path,
      ),
      ["link:a", "link:b"],
    );
    assert.equal((await one("select sum(bytes)::int n from media")).n, 0);
    for (const number of ["10.1", "10.10", "omake"]) {
      assert.equal(
        await release(
          { ...payload, number, externalChapterId: "x" + number },
          images,
        ),
        "published",
      );
    }
    assert.equal(
      (await one("select count(*)::int n from chapters where num=10.1")).n,
      2,
    );
    await db.query("select moe_decide($1,'series','book','yes')", [j.source]);
    const target = await one("select * from moe_claim()");
    assert.equal(target.stage, "discovery");
    assert.equal(target.payload.series, "series");
    await db.exec(
      "update moe_jobs set state='cancelled',lease=null where state='running'",
    );
    await assert.rejects(
      one("select moe_release($1,$2,$3)", [
        target.id,
        target.lease,
        JSON.stringify(images),
      ]),
    );
  } finally {
    await db.close();
  }
});
