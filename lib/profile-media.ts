// Safe crop geometry shared by the browser and server.
export const PROFILE_IMAGES = {
  avatar: {
    bucket: "avatars",
    max: 5 * 1024 * 1024,
    width: 1024,
    height: 1024,
  },
  banner: {
    bucket: "profile-banners",
    max: 10 * 1024 * 1024,
    width: 2560,
    height: 650,
  },
} as const;
export type ImageKind = keyof typeof PROFILE_IMAGES;
export type ImageCrop = { zoom: number; x: number; y: number };
export type CropSize = ImageKind | "mobile";
export const MOBILE_BANNER = { width: 1200, height: 500 };
export const imageTypes = ["image/jpeg", "image/png", "image/webp"];
export const uuidPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export const filePattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.webp$/;
export const defaultCrop: ImageCrop = { zoom: 1, x: 50, y: 50 };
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
export function boundCrop(c: ImageCrop): ImageCrop {
  const clamp = (n: number, min: number, max: number, fallback: number) =>
    Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  return {
    zoom: clamp(c.zoom, 1, 4, 1),
    x: clamp(c.x, 0, 100, 50),
    y: clamp(c.y, 0, 100, 50),
  };
}
export function cropRect(
  width: number,
  height: number,
  kind: CropSize,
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
  const target = kind === "mobile" ? MOBILE_BANNER : PROFILE_IMAGES[kind],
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
export function cropOutput(
  rect: { width: number; height: number },
  kind: CropSize,
) {
  const target = kind === "mobile" ? MOBILE_BANNER : PROFILE_IMAGES[kind];
  const scale = Math.min(
    1,
    target.width / rect.width,
    target.height / rect.height,
  );
  return {
    width: Math.max(1, Math.floor(rect.width * scale)),
    height: Math.max(1, Math.floor(rect.height * scale)),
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
export type ProfileVariant = "256" | "512" | "mobile" | "source";
export function variantPath(path: string, variant: ProfileVariant) {
  return path.replace(/\.webp$/, "." + variant + ".webp");
}
export function allImagePaths(path: string, kind: ImageKind) {
  const variants: ProfileVariant[] =
    kind === "avatar" ? ["256", "512", "source"] : ["mobile", "source"];
  return [path, ...variants.map((v) => variantPath(path, v))];
}
export function profileImageVariant(
  url: string | undefined,
  variant: ProfileVariant | 256 | 512,
) {
  return url &&
    /^\/api\/profile-media\/[a-f0-9-]{36}\/(avatar|banner)\/[a-f0-9-]{36}\.webp$/.test(
      url,
    )
    ? url + "?size=" + variant
    : url;
}
export function readCrops(value: string | undefined): {
  desktop: ImageCrop;
  mobile: ImageCrop;
} {
  try {
    const parsed = JSON.parse(value || "");
    if (validCrop(parsed.desktop) && validCrop(parsed.mobile)) return parsed;
  } catch {}
  return { desktop: defaultCrop, mobile: defaultCrop };
}
