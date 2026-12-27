import sharp from "sharp";
import {
  cropRect,
  cropOutput,
  PROFILE_IMAGES,
  type ImageCrop,
  type ImageKind,
  type CropSize,
} from "./profile-media.ts";

async function checkedRaster(bytes: Buffer, kind: ImageKind) {
  const limits = PROFILE_IMAGES[kind];
  if (!bytes.length || bytes.length > limits.max) throw Error("size");
  // Magic and actual decoder format are both required; no SVG or animation.
  const signature =
    bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
      ? "jpeg"
      : bytes
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        ? "png"
        : bytes.toString("ascii", 0, 4) === "RIFF" &&
            bytes.toString("ascii", 8, 12) === "WEBP"
          ? "webp"
          : "";
  if (!signature) throw Error("format");
  const src = sharp(bytes, { limitInputPixels: 30_000_000, failOn: "warning" });
  const m = await src.metadata();
  if (
    m.format !== signature ||
    !m.width ||
    !m.height ||
    m.width > 10000 ||
    m.height > 10000 ||
    (m.pages || 1) > 1
  )
    throw Error("format");
  const orientation = m.orientation || 1;
  return {
    src,
    width: orientation >= 5 ? m.height : m.width,
    height: orientation >= 5 ? m.width : m.height,
  };
}
async function cropRaster(
  bytes: Buffer,
  kind: ImageKind,
  size: CropSize,
  crop: ImageCrop,
) {
  const { src, width, height } = await checkedRaster(bytes, kind);
  const rect = cropRect(width, height, size, crop),
    output = cropOutput(rect, size);
  return src
    .autoOrient()
    .extract(rect)
    .resize(output.width, output.height, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .flatten({ background: "#111216" })
    .webp({ quality: 93, effort: 4 })
    .toBuffer();
}
export async function cleanProfileImage(
  bytes: Buffer,
  kind: ImageKind,
  crop: ImageCrop,
) {
  const output = await cropRaster(bytes, kind, kind, crop);
  if (!output.length || output.length > PROFILE_IMAGES[kind].max)
    throw Error("size");
  return output;
}
export async function prepareProfileImages(
  bytes: Buffer,
  kind: ImageKind,
  desktop: ImageCrop,
  mobile: ImageCrop,
  reuseSource = false,
) {
  const { src } = await checkedRaster(bytes, kind);
  // Preserve the oriented source for later crop changes. It is private,
  // metadata-free, bounded at 4096px and never artificially enlarged.
  const source = reuseSource
    ? bytes
    : await src
        .autoOrient()
        .resize({
          width: kind === "avatar" ? 2048 : 4096,
          height: kind === "avatar" ? 2048 : 4096,
          fit: "inside",
          withoutEnlargement: true,
        })
        .flatten({ background: "#111216" })
        .webp({ quality: 93, effort: 4 })
        .toBuffer();
  const master = await cleanProfileImage(bytes, kind, desktop);
  const variants: Partial<Record<"256" | "512" | "mobile" | "source", Buffer>> =
    { source };
  if (kind === "avatar") {
    variants["256"] = await sharp(master)
      .resize(256, 256, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 93 })
      .toBuffer();
    variants["512"] = await sharp(master)
      .resize(512, 512, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 93 })
      .toBuffer();
  } else variants.mobile = await cropRaster(bytes, kind, "mobile", mobile);
  for (const value of [master, ...Object.values(variants)])
    if (!value.length || value.length > PROFILE_IMAGES[kind].max)
      throw Error("size");
  return { master, variants };
}
