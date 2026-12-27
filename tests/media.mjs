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
