import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import {
  defaultShellConfig,
  parseShellConfig,
  normalizeShellConfig,
  validShellHref,
  validShellLogo,
  validShellSocial,
  visibleShellLinks,
  unconfiguredHamburgerPaths,
  visibleShellSocials,
} from "../lib/shell.ts";
test("Safe defaults and legacy branding stay compatible; audiences and support email are correct", () => {
  const config = parseShellConfig(undefined);
  assert.deepEqual(normalizeShellConfig(config), config);
  assert.deepEqual(config.socials, []);
  assert.equal(config.supportEmail, "destek@mangamoe.net");
  const legacy = parseShellConfig(undefined, {
    logo: "/custom.png",
    nav: "haberler,mangalar",
    social: "https://instagram.com/eternalproduction",
  });
  assert.equal(legacy.navbarLogo, "/custom.png");
  assert.deepEqual(
    legacy.navLinks.map((x) => x.href),
    ["/haberler", "/mangalar"],
  );
  assert.deepEqual(legacy.socials, []);
  assert.equal(
    parseShellConfig(JSON.stringify(config), {
      supportEmail: "yardim@mangamoe.net",
    }).supportEmail,
    "yardim@mangamoe.net",
  );
  const links = config.footerColumns.find((x) => x.id === "account").links;
  assert.ok(
    visibleShellLinks(links, false, false).some((x) => x.id === "f-login"),
  );
  assert.ok(
    !visibleShellLinks(links, false, false).some((x) => x.id === "f-admin"),
  );
  assert.ok(
    !visibleShellLinks(links, true, false).some((x) => x.id === "f-login"),
  );
  assert.ok(
    visibleShellLinks(links, true, true).some((x) => x.id === "f-admin"),
  );
});
test("Unsafe route/URL, unverified account, duplicate ID, invalid email and forbidden visibility rejected", () => {
  for (const path of [
    "javascript:alert(1)",
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "/%2f%2fevil",
    "/api/admin",
    "/secret",
    "/profil?next=https://evil.com",
    "/mangalar/../yonetim",
  ]) {
    assert.equal(validShellHref(path), false, path);
  }
  for (const path of [
    "/",
    "/mangalar?format=Manhwa",
    "/populer?trend=1",
    "/profil?sekme=reviews",
    "/yardim#moe-destek",
    "/iletisim#hata",
  ])
    assert.equal(validShellHref(path), true, path);
  for (const logo of [
    "javascript:alert(1)",
    "//evil",
    "/api/settings",
    "http://x.com/a.png",
    "https://u:p@host/a.png",
    "/a/../b.svg",
  ])
    assert.equal(validShellLogo(logo), false, logo);
  for (const social of [
    "https://instagram.com.evil.test/x",
    "https://u:p@instagram.com/x",
    "https://instagram.com/",
    "https://instagram.com/eternalproduction",
    "https://evil.test/profile",
    "javascript:alert(1)",
  ])
    assert.equal(validShellSocial(social), false, social);
  const conf = structuredClone(defaultShellConfig);
  const social = {
    id: "x",
    label: "Instagram",
    href: "https://www.instagram.com/moe.example",
    enabled: true,
    verified: false,
  };
  assert.equal(normalizeShellConfig({ ...conf, socials: [social] }), null);
  assert.equal(
    normalizeShellConfig({
      ...conf,
      navLinks: [conf.navLinks[0], conf.navLinks[0]],
    }),
    null,
  );
  assert.equal(
    normalizeShellConfig({ ...conf, supportEmail: "attacker@example.org" }),
    null,
  );
  assert.equal(
    normalizeShellConfig({
      ...conf,
      navLinks: [
        {
          id: "bad",
          label: "Panel",
          href: "/yonetim",
          enabled: true,
          audience: "all",
        },
      ],
    }),
    null,
  );
  assert.equal(
    visibleShellSocials([
      { ...social, verified: true, enabled: false },
      { ...social, id: "y", verified: true },
    ]).length,
    1,
  );
  assert.deepEqual(parseShellConfig('{"navLinks":"broken"}'), conf);
});
test("Atomic shell write and unrelated JSON patches; only service role and actual founder may save", async () => {
  const db = new PGlite();
  const uid = "11111111-1111-4111-8111-111111111111",
    other = "22222222-2222-4222-8222-222222222222";
  try {
    await db.exec(
      `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email_confirmed_at timestamptz,raw_user_meta_data jsonb);create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[]);`,
    );
    await db.exec(readFileSync("supabase/migrations/001_moe.sql", "utf8"));
    await db.exec(readFileSync("supabase/migrations/008_support.sql", "utf8"));
    await db.exec(
      readFileSync("supabase/migrations/010_shell_settings.sql", "utf8"),
    );
    await db.exec(
      `insert into auth.users(id,email_confirmed_at) values('${uid}',now()),('${other}',now());select claim_founder('${uid}');`,
    );
    await db.exec("set role service_role");
    const config = {
      ...defaultShellConfig,
      supportEmail: "yardim@mangamoe.net",
    };
    await assert.rejects(
      db.query("select save_shell_config($1,$2)", [
        JSON.stringify(config),
        other,
      ]),
    );
    await db.query("select save_support_config($1)", ["original support"]);
    await db.query("select patch_site_settings($1)", [
      JSON.stringify({ algorithm: "retain", maintenance: "Hayır" }),
    ]);
    await db.query("select save_shell_config($1,$2)", [
      JSON.stringify(config),
      uid,
    ]);
    await db.query("select patch_site_settings($1)", [
      JSON.stringify({ maintenance: "Evet" }),
    ]);
    const data = (await db.query("select data from settings where id")).rows[0]
      .data;
    assert.equal(
      JSON.parse(data.shellConfig).supportEmail,
      "yardim@mangamoe.net",
    );
    assert.equal(data.supportEmail, "yardim@mangamoe.net");
    assert.equal(data.supportConfig, "original support");
    assert.equal(data.algorithm, "retain");
    assert.equal(data.maintenance, "Evet");
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from audit where action='shell_config'",
        )
      ).rows[0].n,
      1,
    );
    for (const key of ["shellConfig", "supportConfig", "supportEmail"])
      await assert.rejects(
        db.query("select patch_site_settings($1)", [
          JSON.stringify({ [key]: "invalid" }),
        ]),
      );
    await db.exec("reset role");
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await assert.rejects(
        db.query("select save_shell_config($1,$2)", [
          JSON.stringify(config),
          uid,
        ]),
      );
      await assert.rejects(db.query("select patch_site_settings($1)", ["{}"]));
      await db.exec("reset role");
    }
  } finally {
    await db.close();
  }
});

test("Hamburger and desktop shortcuts share the same configured visibility and admin gate", () => {
  const defaults=unconfiguredHamburgerPaths(defaultShellConfig.navLinks,false);
  assert.deepEqual(defaults,["talepler","magaza","liderler","ekip","basvuru"]);
  assert.ok(unconfiguredHamburgerPaths(defaultShellConfig.navLinks,true).includes("yonetim"));
  const custom=[...defaultShellConfig.navLinks,
    {id:"hide",label:"Mağaza",href:"/magaza",enabled:false,audience:"all"},
    {id:"team-only",label:"Ekibimiz",href:"/ekip",enabled:true,audience:"member"},
    {id:"manage",label:"Panel",href:"/yonetim",enabled:false,audience:"admin"}];
  assert.deepEqual(unconfiguredHamburgerPaths(custom,true),["talepler","liderler","basvuru"]);
  assert.ok(!visibleShellLinks(custom,false,false).some(x=>x.href==="/ekip"));
  assert.ok(!visibleShellLinks(custom,true,true).some(x=>x.href==="/yonetim"));
});
