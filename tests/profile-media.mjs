import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { cleanProfileImage } from "../lib/profile-image-process.ts";
import { cropRect, ownImagePath, profileUrl } from "../lib/profile-media.ts";
const owner = "11111111-1111-4111-8111-111111111111",
  other = "22222222-2222-4222-8222-222222222222",
  file = "33333333-3333-4333-8333-333333333333.webp";
test("profile photo security and atomic replacement", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email_confirmed_at timestamptz,raw_user_meta_data jsonb);create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(bucket_id text);alter table storage.objects enable row level security;",
    );
    await db.exec(readFileSync("supabase/migrations/001_moe.sql", "utf8"));
    await db.exec(
      readFileSync("supabase/migrations/003_profile_media.sql", "utf8"),
    );
    await db.exec(
      `insert into auth.users(id) values('${owner}'),('${other}');update members set profile='{"avatar":"https://example.com/original.png","badge":"verified"}' where id='${owner}';`,
    );
    const own = profileUrl(owner, "avatar", file);
    assert.equal(
      (
        await db.query("select save_profile_image($1,'avatar',$2) old", [
          owner,
          own,
        ])
      ).rows[0].old,
      "https://example.com/original.png",
    );
    await db.query("select save_profile_details($1,$2)", [
      owner,
      { avatar: "https://evil.invalid/a.png", badge: "forged", bio: "hello" },
    ]);
    const profile = (
      await db.query("select profile from members where id=$1", [owner])
    ).rows[0].profile;
    assert.equal(profile.avatar, own);
    assert.equal(profile.badge, "verified");
    assert.equal(profile.bio, "hello");
    await assert.rejects(
      db.query("select save_profile_image($1,'avatar',$2)", [
        owner,
        profileUrl(other, "avatar", file),
      ]),
    );
    await db.exec("set role authenticated");
    await assert.rejects(
      db.query("select save_profile_image($1,'avatar','')", [owner]),
    );
    await db.exec("reset role");
    assert.equal(
      (await db.query("select save_profile_image($1,'avatar','') old", [owner]))
        .rows[0].old,
      own,
    );
    assert.equal(
      (
        await db.query(
          "select count(*) from storage.buckets where name in ('avatars','profile-banners') and not public",
        )
      ).rows[0].count,
      2,
    );
  } finally {
    await db.close();
  }
});
test("raster validation and re-encoding only", async () => {
  const jpeg = await sharp({
    create: { width: 120, height: 80, channels: 3, background: "#cc2244" },
  })
    .jpeg()
    .withMetadata()
    .toBuffer();
  const out = await cleanProfileImage(jpeg, "avatar", {
    zoom: 1,
    x: 50,
    y: 50,
  });
  const m = await sharp(out).metadata();
  assert.equal(m.format, "webp");
  assert.equal(m.width, m.height);
  assert.equal(m.exif, undefined);
  const banner = await cleanProfileImage(jpeg, "banner", {
    zoom: 1,
    x: 50,
    y: 50,
  });
  assert.equal((await sharp(banner).metadata()).format, "webp");
  await assert.rejects(
    cleanProfileImage(
      Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"),
      "avatar",
      { zoom: 1, x: 50, y: 50 },
    ),
  );
  await assert.rejects(
    cleanProfileImage(Buffer.alloc(5 * 1024 * 1024 + 1), "avatar", {
      zoom: 1,
      x: 50,
      y: 50,
    }),
  );
  assert.equal(
    ownImagePath(profileUrl(other, "avatar", file), owner, "avatar"),
    null,
  );
  assert.equal(
    ownImagePath(profileUrl(owner, "avatar", file), owner, "avatar"),
    owner + "/" + file,
  );
  assert.deepEqual(cropRect(200, 100, "avatar", { zoom: 2, x: 100, y: 0 }), {
    left: 150,
    top: 0,
    width: 50,
    height: 50,
  });
});
