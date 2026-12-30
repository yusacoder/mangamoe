/* eslint-disable @typescript-eslint/no-require-imports */
if (
  process.env.MOE_PROJECT_REF !== "abcdefghijklmnopqrst" ||
  process.env.VERCEL
)
  throw Error("Test fixtures only");
require("./reading-discussion-db.cjs");
const { PGlite } = require("@electric-sql/pglite");
const { readFileSync, readdirSync } = require("node:fs");
const upstream = global.fetch;
const a = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  b = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
async function init() {
  const db = new PGlite();
  await db.exec(
    "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(bucket_id text);alter table storage.objects enable row level security;",
  );
  for (const file of readdirSync("supabase/migrations")
    .filter((x) => x.endsWith(".sql"))
    .sort())
    await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,'first@example.invalid',now(),'{}'),($2,'second@example.invalid',now(),'{\"username\":\"qa_beta\"}')",
    [a, b],
  );
  await db.query("select claim_founder($1)", [a]);
  await db.exec(
    "set role service_role;insert into items(id,kind,data,publish_at) values('qa-story','manga','{\"title\":\"QA Özgün Hikâye\"}',now())",
  );
  return db;
}
let ready;
global.fetch = async (input, options) => {
  const req = new Request(input, options),
    u = new URL(req.url);
  const name = u.pathname.split("/").pop();
  if (
    u.origin !== "https://abcdefghijklmnopqrst.supabase.co" ||
    !["desk_access", "foundation", "desk_read", "desk_write"].includes(name)
  )
    return upstream(input, options);
  const db = await (ready ??= init());
  try {
    if (name === "foundation") return Response.json({ id: true });
    if (name === "desk_access") {
      const id = u.searchParams.get("id")?.slice(3);
      const rows = (
        await db.query(
          "select * from desk_access where $1::uuid is null or id=$1",
          [id || null],
        )
      ).rows;
      return Response.json(id ? rows[0] : rows);
    }
    const args = await req.json();
    const x = await db.query("select " + name + "($1,$2,$3) as result", [
      args.a,
      args.op || args.section,
      args.p,
    ]);
    return Response.json(x.rows[0].result);
  } catch (e) {
    console.error("mock database", name, e.message);
    return Response.json({ message: e.message, code: e.code }, { status: 400 });
  }
};
