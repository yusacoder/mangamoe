import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import {
  cleanProfileImage,
  prepareProfileImages,
} from "../lib/profile-image-process.ts";
import {
  cropRect,
  ownImagePath,
  profileUrl,
  boundCrop,
  allImagePaths,
  profileImageVariant,
} from "../lib/profile-media.ts";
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
      readFileSync("supabase/migrations/009_profile_media_quality.sql", "utf8"),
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
    const settings = {
      desktop: { zoom: 2, x: 40, y: 70 },
      mobile: { zoom: 3, x: 70, y: 20 },
    };
    await db.query("select save_profile_media_v2($1,'avatar',$2,$3)", [
      owner,
      own,
      settings,
    ]);
    const cropProfile = (
      await db.query("select profile from members where id=$1", [owner])
    ).rows[0].profile;
    assert.deepEqual(JSON.parse(cropProfile.avatarCrop), settings);
    await db.exec("set role authenticated");
    await assert.rejects(
      db.query("select save_profile_media_v2($1,'avatar',$2,$3)", [
        owner,
        own,
        settings,
      ]),
    );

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
test("high-resolution master, small variants, independent mobile crop, no enlargement, no EXIF", async () => {
  const input = await sharp({
    create: { width: 3000, height: 2100, channels: 3, background: "#a35567" },
  })
    .jpeg({ quality: 95 })
    .withMetadata()
    .toBuffer();
  const a = await prepareProfileImages(
    input,
    "avatar",
    { zoom: 1, x: 50, y: 50 },
    { zoom: 1, x: 50, y: 50 },
  );
  assert.deepEqual(
    [
      ...(await Promise.all(
        [a.master, a.variants["512"], a.variants["256"]].map(
          async (b) => (await sharp(b).metadata()).width,
        ),
      )),
    ],
    [1024, 512, 256],
  );
  const b = await prepareProfileImages(
    input,
    "banner",
    { zoom: 1, x: 5, y: 50 },
    { zoom: 1, x: 95, y: 50 },
  );
  const desktop = await sharp(b.master).metadata(),
    mobile = await sharp(b.variants.mobile).metadata();
  assert.ok(desktop.width >= 2556 && desktop.width <= 2560);
  assert.ok(desktop.height >= 648 && desktop.height <= 650);
  assert.ok(mobile.width >= 1198 && mobile.width <= 1200);
  assert.ok(mobile.height >= 498 && mobile.height <= 500);
  assert.equal((await sharp(b.variants.source).metadata()).exif, undefined);
  const reused = await prepareProfileImages(
    b.variants.source,
    "banner",
    { zoom: 2, x: 50, y: 50 },
    { zoom: 1, x: 50, y: 50 },
    true,
  );
  assert.deepEqual(reused.variants.source, b.variants.source);
  const small = await sharp({
    create: {
      width: 50,
      height: 70,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .png()
    .toBuffer();
  const low = await prepareProfileImages(
    small,
    "avatar",
    { zoom: 1, x: 50, y: 50 },
    { zoom: 1, x: 50, y: 50 },
  );
  const lowM = await sharp(low.master).metadata();
  assert.equal(lowM.width, 50);
  assert.equal(lowM.height, 50);
  assert.equal(lowM.hasAlpha, false);
  assert.deepEqual(boundCrop({ zoom: 12, x: -20, y: 160 }), {
    zoom: 4,
    x: 0,
    y: 100,
  });
  const path = ownImagePath(profileUrl(owner, "avatar", file), owner, "avatar");
  assert.equal(allImagePaths(path, "avatar").length, 4);
  assert.equal(
    profileImageVariant(profileUrl(owner, "avatar", file), 256),
    profileUrl(owner, "avatar", file) + "?size=256",
  );
  assert.equal(
    profileImageVariant("https://example.com/photo.png", 256),
    "https://example.com/photo.png",
  );
  console.log("fixture output bytes", {
    input: input.length,
    avatar: a.master.length,
    thumb: a.variants["256"].length,
    desktop: b.master.length,
    mobile: b.variants.mobile.length,
    source: b.variants.source.length,
  });
});
test("actual image route: second-phase or variant failure cannot remove old asset; success cleans only own versions", async () => {
  const ts = (await import("typescript")).default;
  const media = await import("../lib/profile-media.ts");
  const { prepareProfileImages } =
    await import("../lib/profile-image-process.ts");
  const { z } = await import("zod");
  const compiled = ts.transpileModule(
    readFileSync("app/api/profile-media/route.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const oldUrl = profileUrl(owner, "avatar", file),
    oldPath = ownImagePath(oldUrl, owner, "avatar");
  let current = oldUrl,
    removed = [],
    uploads = [],
    failPhase = "variant";
  const buffer = await sharp({
    create: { width: 1200, height: 900, channels: 3, background: "#a33" },
  })
    .jpeg()
    .toBuffer();
  const bucket = {
    download: async () => ({
      data: new Blob([buffer], { type: "image/jpeg" }),
      error: null,
    }),
    upload: async (path) => {
      uploads.push(path);
      return failPhase === "variant" && uploads.length === 2
        ? { error: "failure" }
        : { data: {}, error: null };
    },
    remove: async (paths) => {
      removed.push(...paths);
      return { data: {}, error: null };
    },
  };
  const d = {
    storage: { from: () => bucket },
    rpc: async (_name, values) => {
      if (failPhase === "rpc") return { error: "failure" };
      const previous = current;
      current = values.new_url;
      return { data: previous, error: null };
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: { profile: { avatar: current } },
            error: null,
          }),
        }),
      }),
    }),
  };
  const mocks = {
    "node:crypto": await import("node:crypto"),
    zod: { z },
    "@/lib/server": {
      gate: async () => ({
        user: { id: owner, profile: { avatar: current } },
        d,
      }),
      limit: async () => {},
      check: (x) => {
        if (x.error) throw Error("failure");
        return x.data;
      },
    },
    "@/lib/http": { post: (fn) => fn },
    "@/lib/profile-image-process": { prepareProfileImages },
    "@/lib/profile-media": media,
  };
  const exports = {};
  new Function("require", "exports", compiled)((name) => mocks[name], exports);
  const body = {
    op: "finish",
    kind: "avatar",
    uploadId: "44444444-4444-4444-8444-444444444444",
    crop: { zoom: 1, x: 50, y: 50 },
  };
  for (const failure of ["variant", "rpc"]) {
    failPhase = failure;
    removed = [];
    uploads = [];
    await assert.rejects(exports.POST(body));
    assert.equal(current, oldUrl);
    assert.equal(removed.includes(oldPath), false);
    assert.ok(removed.some((p) => p.includes("/incoming/")));
  }
  failPhase = "none";
  removed = [];
  uploads = [];
  const result = await exports.POST(body);
  assert.equal(result.url, current);
  assert.notEqual(current, oldUrl);
  assert.ok(removed.includes(oldPath));
  assert.equal(removed.includes(ownImagePath(current, owner, "avatar")), false);
});
test("actual media GET: conditional requests avoid Storage only after current visibility and URL checks; source is own-only", async () => {
  const ts = (await import("typescript")).default;
  const media = await import("../lib/profile-media.ts");
  const compiled = ts.transpileModule(
    readFileSync("app/api/profile-media/[uid]/[kind]/[file]/route.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const url = profileUrl(owner, "avatar", file);
  let me = other,
    privateMode = "",
    banned = false,
    activePath = url,
    reads = 0;
  const d = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              profile: { avatar: activePath, private: privateMode },
              banned,
            },
            error: null,
          }),
        }),
      }),
    }),
    storage: {
      from: () => ({
        download: async () => {
          reads++;
          return {
            data: new Blob([Buffer.from("mock")], { type: "image/webp" }),
            error: null,
          };
        },
      }),
    },
  };
  const mocks = {
    "@/lib/server": {
      active: true,
      db: () => d,
      identity: async () => ({ user: { id: me } }),
    },
    "@/lib/profile-media": media,
  };
  const exports = {};
  new Function("require", "exports", compiled)((name) => mocks[name], exports);
  const invoke = (suffix = "", etag) =>
    exports.GET(
      new Request("https://www.mangamoe.net" + url + suffix, {
        headers: etag ? { "If-None-Match": etag } : {},
      }),
      { params: Promise.resolve({ uid: owner, kind: "avatar", file }) },
    );
  const first = await invoke("?size=256");
  assert.equal(first.status, 200);
  assert.equal(reads, 1);
  const tag = first.headers.get("etag");
  assert.equal((await invoke("?size=256", tag)).status, 304);
  assert.equal(reads, 1);
  assert.equal((await invoke("?size=source")).status, 404);
  assert.equal(reads, 1);
  privateMode = "Evet";
  assert.equal((await invoke("?size=256", tag)).status, 404);
  assert.equal(reads, 1);
  me = owner;
  assert.equal(
    (await invoke("?size=source")).headers.get("cache-control"),
    "private, no-store",
  );
  assert.equal(reads, 2);
  activePath = "";
  assert.equal((await invoke("?size=256", tag)).status, 404);
  assert.equal(reads, 2);
  activePath = url;
  banned = true;
  assert.equal((await invoke()).status, 404);
});
