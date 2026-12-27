import sharp from "sharp";
import {
  cropRect,
  PROFILE_IMAGES,
  type ImageCrop,
  type ImageKind,
} from "./profile-media.ts";
export async function cleanProfileImage(
  bytes: Buffer,
  kind: ImageKind,
  crop: ImageCrop,
) {
  const limits = PROFILE_IMAGES[kind];
  if (!bytes.length || bytes.length > limits.max) throw Error("size");
  const src = sharp(bytes, { limitInputPixels: 30_000_000, failOn: "warning" });
  const m = await src.metadata();
  if (
    !m.format ||
    !["jpeg", "png", "webp"].includes(m.format) ||
    !m.width ||
    !m.height ||
    m.width > 10000 ||
    m.height > 10000 ||
    (m.pages || 1) > 1
  )
    throw Error("format");
  // Auto-orient before cropping. Re-encoding strips metadata, including EXIF.
  const orientation = m.orientation || 1;
  const sw = orientation >= 5 ? m.height : m.width,
    sh = orientation >= 5 ? m.width : m.height;
  const rect = cropRect(sw, sh, kind, crop);
  const output = await src
    .autoOrient()
    .extract(rect)
    .resize(limits.width, limits.height, {
      fit: "cover",
      withoutEnlargement: true,
    })
    .webp({ quality: 84 })
    .toBuffer();
  if (!output.length || output.length > limits.max) throw Error("size");
  return output;
}
