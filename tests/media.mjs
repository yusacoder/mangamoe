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
