// Shared dimensions and safe crop geometry, with no network or user data.
export const PROFILE_IMAGES = {
  avatar: { bucket: "avatars", max: 5 * 1024 * 1024, width: 512, height: 512 },
  banner: {
    bucket: "profile-banners",
    max: 10 * 1024 * 1024,
    width: 1600,
    height: 600,
  },
} as const;
export type ImageKind = keyof typeof PROFILE_IMAGES;
export type ImageCrop = { zoom: number; x: number; y: number };
export const imageTypes = ["image/jpeg", "image/png", "image/webp"];
export const uuidPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export const filePattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.webp$/;
export function validCrop(c: ImageCrop) {
  return (
    Number.isFinite(c.zoom) &&
    c.zoom >= 1 &&
    c.zoom <= 4 &&
    Number.isFinite(c.x) &&
    c.x >= 0 &&
    c.x <= 100 &&
    Number.isFinite(c.y) &&
    c.y >= 0 &&
    c.y <= 100
  );
}
export function cropRect(
  width: number,
  height: number,
  kind: ImageKind,
  crop: ImageCrop,
) {
  if (
    !validCrop(crop) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 16 ||
    height < 16
  )
    throw Error("image");
  const target = PROFILE_IMAGES[kind],
    ratio = target.width / target.height;
  const w = Math.max(
    1,
    Math.min(width, Math.floor(Math.min(width, height * ratio) / crop.zoom)),
  );
  const h = Math.max(1, Math.min(height, Math.floor(w / ratio)));
  return {
    left: Math.round(((width - w) * crop.x) / 100),
    top: Math.round(((height - h) * crop.y) / 100),
    width: w,
    height: h,
  };
}
export function profileUrl(uid: string, kind: ImageKind, file: string) {
  if (!uuidPattern.test(uid) || !filePattern.test(file)) throw Error("path");
  return "/api/profile-media/" + uid + "/" + kind + "/" + file;
}
export function ownImagePath(existing: string, uid: string, kind: ImageKind) {
  const prefix = "/api/profile-media/" + uid + "/" + kind + "/";
  if (!existing.startsWith(prefix)) return null;
  const file = existing.slice(prefix.length);
  return uuidPattern.test(uid) && filePattern.test(file)
    ? uid + "/" + file
    : null;
}
