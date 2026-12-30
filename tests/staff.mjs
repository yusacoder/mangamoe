import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

test("Manga Moe staff permissions, approvals, delivery and audit", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const sql = async (q, params = []) => (await db.query(q, params)).rows;
  const first = async (q, params) =>
    Object.values((await sql(q, params))[0])[0];
  await db.exec(
    "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(bucket_id text);alter table storage.objects enable row level security;",
  );
  for (const file of readdirSync("supabase/migrations")
    .filter((x) => x.endsWith(".sql"))
    .sort())
    await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
  const [owner, ed, user, other] = Array.from({ length: 4 }, () =>
    crypto.randomUUID(),
  );
  for (const id of [owner, ed, user, other])
    await sql(
      "insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())",
      [id, id + "@example.invalid"],
    );
  await sql("select claim_founder($1)", [owner]);
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    for (const q of [
      "select * from user_admin_roles",
      "select * from desk_access",
      "select * from admin_activity_logs",
      "select desk_read(null,'home','{}')",
      "select desk_write(null,'staff','{}')",
    ])
      await assert.rejects(db.exec(q));
    await db.exec("reset role");
  }
  await db.exec("set role service_role");
  const write = (a, op, p = {}) =>
    first("select desk_write($1,$2,$3)", [a, op, { reason: "test", ...p }]);
  const read = (a, s, p = {}) => first("select desk_read($1,$2,$3)", [a, s, p]);
  const staff = (action, p = {}) =>
    write(owner, "staff", { action, id: ed, ...p });
  const decide = (id, action = "approved") =>
    write(owner, "decide", { id, action });
  const pending = async () =>
    (await read(owner, "approvals", { filter: "pending" })).rows[0];
  await assert.rejects(read(user, "home"), /forbidden/);
  await assert.rejects(staff("set", { roles: ["owner"] }));
  await staff("set", { roles: ["news", "comments"] });
  await assert.rejects(read(ed, "users"), /forbidden/);
  await assert.rejects(
    write(ed, "staff", { action: "set", id: user, roles: ["users"] }),
    /forbidden/,
  );
  await assert.rejects(
    write(ed, "sanction", { id: user, action: "ban" }),
    /forbidden/,
  );
  assert.deepEqual((await read(ed, "session")).duties, ["comments", "news"]);
  await staff("pause");
  await assert.rejects(read(ed, "home"));
  await staff("resume");
  await staff("remove", { role: "comments" });
  await assert.rejects(read(ed, "comments"));
  await staff("set", {
    roles: ["users", "comments", "chapters", "announcements"],
  });
  await staff("set", { id: other, roles: ["news", "chapters"] });
  await sql(
    "insert into items(id,kind,data,publish_at) values ('book','manga','{\"title\":\"Book\"}',now())",
  );
  const data = { title: "News", body: "body" };
  const news = await write(ed, "newsSave", { data });
  await assert.rejects(write(other, "newsSave", { id: news.id, data }));
  await write(ed, "newsDelete", { id: news.id });
  await assert.rejects(write(ed, "newsDelete", { id: news.id }));
  const old = await pending();
  await write(ed, "newsSave", {
    id: news.id,
    data: { ...data, title: "changed" },
  });
  assert.equal((await decide(old.id)).decision, "stale");
  await write(ed, "newsDelete", { id: news.id });
  await decide((await pending()).id, "revise");
  assert.equal(
    await first("select count(*)::int from items where kind='haber'"),
    1,
  );
  const target = await first(
    "insert into manga_comments(member,book,body) values ($1,'book','test') returning id",
    [user],
  );
  for (const id of [owner, ed])
    await sql(
      "insert into community_reports(member,discussion,reason) values ($1,$2,'spam')",
      [id, target],
    );
  assert.equal((await read(ed, "reports")).rows[0].reasons.length, 2);
  await write(ed, "moderate", { id: target, action: "hide" });
  assert.equal((await read(ed, "reports")).rows.length, 0);
  await write(ed, "moderate", { id: target, action: "show" });
  await write(ed, "moderate", { id: target, action: "mute", hours: 12 });
  await assert.rejects(
    sql("insert into manga_comments(member,book,body) values ($1,'book','x')", [
      user,
    ]),
  );
  await write(ed, "lift", { id: (await read(ed, "mutes")).rows[0].id });
  await write(ed, "commentDelete", { id: target });
  await decide((await pending()).id);
  assert.equal(await first("select body from manga_comments"), "[silindi]");
  for (const id of [owner, ed, other])
    await assert.rejects(
      write(ed, "sanction", { id, action: "warn" }),
      /protected/,
    );
  await assert.rejects(
    write(ed, "sanction", { id: user, action: "suspend", hours: 169 }),
  );
  await write(ed, "sanction", { id: user, action: "suspend", hours: 1 });
  assert.equal(
    await first("select suspended from desk_access where id=$1", [user]),
    true,
  );
  await write(ed, "lift", {
    id: (await read(ed, "history", { id: user })).rows[0].id,
  });
  await write(ed, "sanction", { id: user, action: "avatar" });
  await write(ed, "sanction", { id: user, action: "profile", hours: 24 });
  await write(ed, "ban", { id: user });
  await decide((await pending()).id, "rejected");
  assert.equal(
    await first("select banned from members where id=$1", [user]),
    false,
  );
  await sql(
    "insert into media(path,owner_id,width,height,bytes,hash) values ('a',$1,1,1,1,'a'),('b',$1,1,1,1,'b')",
    [ed],
  );
  const ch = {
    num: 1,
    book: "book",
    title: "Test",
    description: "desc",
    volume: "1",
    files: ["a"],
    publish: new Date().toISOString(),
  };
  const { id } = await write(ed, "chapterSave", ch);
  await assert.rejects(write(ed, "chapterSave", ch), /duplicate/);
  await assert.rejects(write(other, "chapterSave", { ...ch, id }), /forbidden/);
  await assert.rejects(
    write(ed, "chapterSave", { ...ch, id, files: [] }),
    /files/,
  );
  await write(ed, "chapterSave", { ...ch, id, files: ["b"] });
  assert.equal(await first("select path from pages"), "a");
  const req = await pending();
  await decide(req.id);
  await assert.rejects(decide(req.id), /closed/);
  assert.equal(await first("select path from pages"), "b");
  const msg = {
    id: crypto.randomUUID(),
    data: { audience: "all", title: "hello", body: "world" },
    action: "send",
  };
  await write(ed, "announce", msg);
  await assert.rejects(write(ed, "announce", msg));
  assert.equal(
    await first(
      "select count(*)::int from alerts where announcement is not null",
    ),
    0,
  );
  await decide((await pending()).id);
  await db.exec(
    "select desk_delivery();update alerts set seen=true,clicked=true where announcement is not null;",
  );
  assert.equal(await first("select reads from admin_announcements"), 4);
  assert.equal(await first("select clicks from admin_announcements"), 4);
  assert.equal(
    (await read(owner, "lookup", { search: ed + "@example.invalid" })).rows[0]
      .id,
    ed,
  );
  assert.equal(
    (await read(ed, "users", { search: ed + "@example.invalid" })).rows.length,
    0,
  );
  for (const section of [
    "staff",
    "lookup",
    "home",
    "users",
    "comments",
    "reports",
    "news",
    "books",
    "chapters",
    "drafts",
    "announcements",
    "approvals",
    "logs",
  ])
    await read(owner, section);
  for (const row of (await read(ed, "logs")).rows) assert.equal(row.actor, ed);
  await assert.rejects(db.exec("delete from admin_activity_logs"));
  await staff("clear");
  await assert.rejects(read(ed, "home"));
  await staff("set", {
    roles: ["users"],
    expires: new Date(Date.now() + 60000).toISOString(),
  });
  await sql(
    "update user_admin_roles set granted_at=now()-interval '1 day',expires=now()-interval '1 second' where member=$1 and role='users'",
    [ed],
  );
  await assert.rejects(read(ed, "home"));
  await db.exec("select desk_delivery()");
  assert.equal(
    await first("select role from members where id=$1", [ed]),
    "Üye",
  );
});
