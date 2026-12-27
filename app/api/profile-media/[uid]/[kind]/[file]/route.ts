import { active, db, identity } from "@/lib/server";
import {
  PROFILE_IMAGES,
  profileUrl,
  uuidPattern,
  filePattern,
  type ImageKind,
} from "@/lib/profile-media";
export const dynamic = "force-dynamic";
export async function GET(
  _req: Request,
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
  if (owner.profile.private === "Evet" && (await identity()).user?.id !== uid)
    return missing();
  const { data, error: downloadError } = await d.storage
    .from(PROFILE_IMAGES[k].bucket)
    .download(uid + "/" + file);
  if (downloadError || !data) return missing();
  return new Response(data, {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(data.size),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
