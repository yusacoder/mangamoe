import { active, db, identity } from "@/lib/server";
import {
  PROFILE_IMAGES,
  profileUrl,
  uuidPattern,
  filePattern,
  type ImageKind,
  variantPath,
  type ProfileVariant,
} from "@/lib/profile-media";
export const dynamic = "force-dynamic";
export async function GET(
  req: Request,
  { params }: { params: Promise<{ uid: string; kind: string; file: string }> },
) {
  const missing = () =>
    new Response(null, {
      status: 404,
      headers: {
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  if (!active) return missing();
  const { uid, kind, file } = await params;
  if (
    !uuidPattern.test(uid) ||
    !Object.hasOwn(PROFILE_IMAGES, kind) ||
    !filePattern.test(file)
  )
    return missing();
  const k = kind as ImageKind,
    d = db();
  const { data: owner, error } = await d
    .from("members")
    .select("profile,banned")
    .eq("id", uid)
    .maybeSingle();
  if (
    error ||
    !owner ||
    owner.banned ||
    owner.profile[k] !== profileUrl(uid, k, file)
  )
    return missing();
  const variant = new URL(req.url).searchParams.get("size");
  if (
    variant &&
    !(
      variant === "source" ||
      (k === "avatar" && ["256", "512"].includes(variant)) ||
      (k === "banner" && variant === "mobile")
    )
  )
    return missing();
  const isPrivate = owner.profile.private === "Evet" || variant === "source";
  if (isPrivate && (await identity()).user?.id !== uid) return missing();
  const tag = '"' + file + "-" + (variant || "main") + '"';
  // Revalidate access on every request: a profile can become private or
  // replace its picture. Conditional hits avoid any Storage read.
  const caching = isPrivate
    ? "private, no-store"
    : "private, max-age=0, must-revalidate";
  const common = {
    "Cache-Control": caching,
    ETag: tag,
    Vary: "Cookie",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
  if (!isPrivate && req.headers.get("if-none-match") === tag)
    return new Response(null, { status: 304, headers: common });
  const bucket = d.storage.from(PROFILE_IMAGES[k].bucket),
    master = uid + "/" + file;
  let result = await bucket.download(
    variant ? variantPath(master, variant as ProfileVariant) : master,
  );
  // Existing files were saved before variants were introduced. They remain
  // usable as the original master; never expose a private source to others.
  if ((result.error || !result.data) && variant)
    result = await bucket.download(master);
  if (result.error || !result.data) return missing();
  return new Response(result.data, {
    headers: {
      ...common,
      "Content-Type": "image/webp",
      "Content-Length": String(result.data.size),
    },
  });
}
