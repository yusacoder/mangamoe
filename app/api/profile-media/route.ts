import { randomUUID } from "node:crypto";
import { z } from "zod";
import { gate, limit, check } from "@/lib/server";
import { post } from "@/lib/http";
import { prepareProfileImages } from "@/lib/profile-image-process";
import {
  PROFILE_IMAGES,
  profileUrl,
  ownImagePath,
  imageTypes,
  uuidPattern,
  allImagePaths,
  variantPath,
} from "@/lib/profile-media";

export const maxDuration = 60;
export const POST = post(async (v) => {
  const { user, d, restrictions } = await gate();
  if(restrictions?.includes("profile"))throw Error("forbidden");
  const kind = z.enum(["avatar", "banner"]).parse(v.kind);
  const mode = z.enum(["sign", "finish", "remove"]).parse(v.op);
  const spec = PROFILE_IMAGES[kind];
  const bucket = d.storage.from(spec.bucket);
  if (mode === "sign") {
    z.enum(imageTypes as [string, ...string[]]).parse(v.mime);
    z.int().positive().max(spec.max).parse(v.bytes);
    await limit("profile-sign:" + user.id, 6, 3600);
    await limit("profile-sign:global", 60, 3600);
    // Clean up expired incoming objects for this member. Never remove the
    // currently active avatar/banner, and never accept a client object key.
    const old = await bucket.list(user.id + "/incoming", {
      limit: 100,
      sortBy: { column: "created_at", order: "asc" },
    });
    const stale = (old.data || [])
      .filter(
        (o) =>
          uuidPattern.test(o.name) &&
          Date.now() - Date.parse(o.created_at || "") > 3 * 3600000,
      )
      .map((o) => user.id + "/incoming/" + o.name);
    if (stale.length) await bucket.remove(stale);
    const uploadId = randomUUID(),
      path = user.id + "/incoming/" + uploadId;
    const signed = check(
      await bucket.createSignedUploadUrl(path, { upsert: false }),
    );
    return { uploadId, path, token: signed.token };
  }
  await limit("profile-write:" + user.id, 12, 3600);
  if (mode === "remove") {
    const old = check(
      await d.rpc("save_profile_media_v2", {
        member_id: user.id,
        image_kind: kind,
        new_url: "",
        crop_settings: {},
      }),
    );
    const oldPath = ownImagePath(old, user.id, kind);
    if (oldPath) await bucket.remove(allImagePaths(oldPath, kind));
    return { url: "" };
  }
  const source =
    typeof v.source === "string" ? ownImagePath(v.source, user.id, kind) : null;
  if (v.source && (!source || user.profile[kind] !== v.source))
    throw Error("forbidden");
  const uploadId = source ? null : z.uuid().parse(v.uploadId);
  const cropSchema = z.object({
    zoom: z.number().min(1).max(4),
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
  });
  const crop = cropSchema.parse(v.crop);
  const mobile = v.mobileCrop ? cropSchema.parse(v.mobileCrop) : crop;
  const incoming = uploadId ? user.id + "/incoming/" + uploadId : null;
  const finalName = randomUUID() + ".webp",
    finalPath = user.id + "/" + finalName,
    url = profileUrl(user.id, kind, finalName);
  let stored = false,
    saveAttempted = false;
  try {
    let reusable = false;
    let raw: Blob;
    if (source) {
      const original = await bucket.download(variantPath(source, "source"));
      if (original.data && !original.error) {
        raw = original.data;
        reusable = true;
      } else raw = check(await bucket.download(source));
    } else raw = check(await bucket.download(incoming!));
    if (raw.size > spec.max) throw Error("size");
    const data = await prepareProfileImages(
      Buffer.from(await raw.arrayBuffer()),
      kind,
      crop,
      mobile,
      reusable,
    );
    // If any one of the new immutable assets fails, never commit the profile.
    // Attempt cleanup for every planned key, including ambiguous upload failures.
    stored = true;
    const output = [
      [finalPath, data.master] as const,
      ...Object.entries(data.variants).map(
        ([variant, bytes]) =>
          [
            variantPath(
              finalPath,
              variant as "source" | "mobile" | "256" | "512",
            ),
            bytes,
          ] as const,
      ),
    ];
    for (const [path, bytes] of output)
      check(
        await bucket.upload(path, bytes, {
          contentType: "image/webp",
          upsert: false,
          cacheControl: "0",
        }),
      );
    saveAttempted = true;
    const old = check(
      await d.rpc("save_profile_media_v2", {
        member_id: user.id,
        image_kind: kind,
        new_url: url,
        crop_settings: { desktop: crop, mobile },
      }),
    );
    const oldPath = ownImagePath(old, user.id, kind);
    if (oldPath && oldPath !== finalPath)
      await bucket.remove(allImagePaths(oldPath, kind));
    return { url };
  } catch (error) {
    // A network failure after DB commit is ambiguous. Don't remove a new
    // object unless the database confirms it is not the current photo.
    if (stored) {
      if (!saveAttempted) await bucket.remove(allImagePaths(finalPath, kind));
      else {
        const current = await d
          .from("members")
          .select("profile")
          .eq("id", user.id)
          .single();
        if (!current.error && current.data?.profile?.[kind] !== url)
          await bucket.remove(allImagePaths(finalPath, kind));
      }
    }
    throw error;
  } finally {
    if (incoming) await bucket.remove([incoming]);
  }
});
