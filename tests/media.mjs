import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { validate, remote } from "../lib/validate.ts";
test("Raster formats + re-encoding + duplicate digest", async () => {
  for (const format of ["png", "jpeg", "avif", "webp"]) {
    const file = await sharp({
      create: { width: 20, height: 40, channels: 3, background: "red" },
    })
      .toFormat(format)
      .toBuffer();
    const x = await validate(file);
    assert.equal(x.info.format, "webp");
    assert.equal(x.info.height, 40);
    assert.equal(x.hash, (await validate(file)).hash);
  }
});
test("Reject malformed and unapproved sources", async () => {
  await assert.rejects(validate(Buffer.from("not an image")));
  await assert.rejects(
    validate(Buffer.from('<svg width="1" height="1"></svg>')),
  );
  await assert.rejects(remote("https://example.org/not-allowed"));
});

import { ZipWriter, BlobWriter, TextReader } from "@zip.js/zip.js";
import { unpack, orderFiles } from "../lib/archive.ts";
test("Natural order and bounded ZIP extraction", async () => {
  const writer = new ZipWriter(new BlobWriter(), { useWebWorkers: false });
  for (const name of ["10.png", "2.png", "001.png", "note.txt"])
    await writer.add(name, new TextReader("small"));
  const file = new File([await writer.close()], "chapter.zip");
  const result = await unpack(file);
  assert.deepEqual(
    result.sort(orderFiles).map((x) => x.name),
    ["001.png", "2.png", "10.png"],
  );
  const unsafe = new ZipWriter(new BlobWriter(), { useWebWorkers: false });
  await unsafe.add("../file.png", new TextReader("small"));
  await assert.rejects(unpack(new File([await unsafe.close()], "chapter.zip")));
});
test("Long webtoon dimensions are retained", async () => {
  const file = await sharp({
    create: { width: 10, height: 17500, channels: 3, background: "blue" },
  })
    .png()
    .toBuffer();
  const result = await validate(file);
  assert.equal(result.info.height, 17500);
  assert.equal(result.info.format, "png");
});
import { resolveSources, approvedUrl } from "../lib/sources.ts";
test("Direct links skip Storage, mixed chapters sign only local pages in original order", async () => {
  const old = process.env.MOE_IMPORT_HOSTS;
  try {
    process.env.MOE_IMPORT_HOSTS = "images.example.org";
    const direct = {
      path: "link:a",
      source_url: "https://images.example.org/1.png",
    };
    assert.deepEqual(
      await resolveSources([direct], async () => assert.fail("Storage called")),
      [direct.source_url],
    );
    assert.deepEqual(
      await resolveSources(
        [{ path: "a" }, direct, { path: "b" }],
        async (paths) => {
          assert.deepEqual(paths, ["a", "b"]);
          return ["signedA", "signedB"];
        },
      ),
      ["signedA", direct.source_url, "signedB"],
    );
    for (const url of [
      "http://images.example.org/1.png",
      "https://other.example.org/1.png",
      "https://user@images.example.org/a",
      "https://images.example.org:8443/a",
    ])
      assert.throws(() => approvedUrl(url));
  } finally {
    if (old == null) delete process.env.MOE_IMPORT_HOSTS;
    else process.env.MOE_IMPORT_HOSTS = old;
  }
});

import { readJson, MAX_JSON_BYTES } from "../lib/body.ts";
test("JSON requests reject oversized streamed or non-object payloads", async () => {
  assert.deepEqual(
    await readJson(
      new Request("https://example.org", {
        method: "POST",
        body: '{"op":"x"}',
      }),
    ),
    { op: "x" },
  );
  for (const body of [
    "null",
    "[]",
    "true",
    '{"data":"' + "ü".repeat(MAX_JSON_BYTES / 2) + '"}',
  ])
    await assert.rejects(
      readJson(new Request("https://example.org", { method: "POST", body })),
    );
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(MAX_JSON_BYTES));
      controller.enqueue(new Uint8Array(1));
      controller.close();
    },
  });
  await assert.rejects(
    readJson(
      new Request("https://example.org", {
        method: "POST",
        body: stream,
        duplex: "half",
      }),
    ),
    /size/,
  );
});

import { offlineState, offlinePanels } from "../lib/stories.ts";
test("Disconnected catalog is empty except explicit local fixtures; Vercel is never seeded", () => {
  for (const env of [
    {},
    { MOE_LOCAL_TEST_FIXTURES: "false" },
    { MOE_LOCAL_TEST_FIXTURES: "true", VERCEL: "1" },
    { MOE_LOCAL_TEST_FIXTURES: "true", VERCEL_ENV: "production" },
    { MOE_LOCAL_TEST_FIXTURES: "true", VERCEL_ENV: "preview" },
  ]) {
    assert.deepEqual(offlineState(env).items, []);
    assert.deepEqual(offlineState(env).chapters, []);
    assert.deepEqual(offlinePanels(env, "kizil-yemin", "kizil-yemin-1"), []);
  }
  const env = { MOE_LOCAL_TEST_FIXTURES: "true" };
  assert.equal(
    offlineState(env).items.filter((i) => i.kind === "manga").length,
    6,
  );
  assert.equal(offlinePanels(env, "kizil-yemin", "kizil-yemin-1").length, 4);
  assert.deepEqual(offlinePanels(env, "kizil-yemin", "wrong-chapter"), []);
  assert.deepEqual(offlinePanels(env, "not-real", "not-real-1"), []);
});
