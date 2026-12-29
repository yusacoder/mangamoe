import { approvedUrl } from "./sources.ts";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { resolve4 } from "node:dns/promises";
import { get } from "node:https";
import ipaddr from "ipaddr.js";
export const maxBytes = 32 * 1024 ** 2;
export async function validate(buf: Buffer) {
  if (!buf.length || buf.length > maxBytes) throw Error("size");
  const image = sharp(buf, { limitInputPixels: 50000000, failOn: "warning" });
  const { format, width, height, pages, compression } = await image.metadata();
  if (
    !["jpeg", "png", "webp", "heif"].includes(format) ||
    (format === "heif" && compression !== "av1") ||
    (pages || 1) > 1 ||
    !width ||
    !height
  )
    throw Error("format");
  const oriented = image.autoOrient();
  const clean = await (
    Math.max(width, height) > 16383
      ? oriented.png()
      : oriented.webp({ quality: 91 })
  ).toBuffer({ resolveWithObject: true });
  if (clean.data.length > maxBytes) throw Error("size");
  return {
    ...clean,
    hash: createHash("sha256").update(clean.data).digest("hex"),
  };
}
export async function remote(src: string) {
  return download(new URL(approvedUrl(src)), true);
}
export async function download(u: URL, image: boolean) {
  if (
    u.protocol !== "https:" ||
    u.port ||
    u.username ||
    u.password ||
    !u.hostname.includes(".") ||
    ipaddr.isValid(u.hostname) ||
    u.hostname.endsWith(".local") ||
    u.hostname.endsWith(".localhost")
  )
    throw Error("host");
  const [address] = await resolve4(u.hostname);
  if (!address || ipaddr.parse(address).range() !== "unicast")
    throw Error("ip");
  return new Promise<Buffer>((resolve, reject) => {
    const req = get(
      u,
      {
        agent: false,
        lookup: (_host, _opts, cb) => cb(null, address, 4),
        family: 4,
        signal: AbortSignal.timeout(15000),
      },
      (res) => {
        if (
          res.statusCode !== 200 ||
          !(
            image
              ? /^image\/(jpeg|png|webp|avif)(;|$)/i
              : /^(?:application\/(?:json|xml|rss\+xml|atom\+xml)|text\/(?:xml|html|plain))(;|$)/i
          ).test(res.headers["content-type"] || "")
        ) {
          res.destroy();
          reject(
            Error(res.statusCode === 200 ? "mime" : "http-" + res.statusCode),
          );
          return;
        }
        const pieces: Buffer[] = [];
        let total = 0;
        res.on("data", (x: Buffer) => {
          total += x.length;
          if (total > (image ? maxBytes : 8 * 1024 ** 2))
            res.destroy(Error("size"));
          else pieces.push(x);
        });
        res.on("end", () => resolve(Buffer.concat(pieces))).on("error", reject);
      },
    );
    req.on("error", reject);
  });
}
