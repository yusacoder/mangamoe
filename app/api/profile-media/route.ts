import { randomUUID } from "node:crypto";
import { z } from "zod";
import { gate, limit, check } from "@/lib/server";
import { post } from "@/lib/http";
import { cleanProfileImage } from "@/lib/profile-image-process";
import {
  PROFILE_IMAGES,
  profileUrl,
  ownImagePath,
  imageTypes,
  uuidPattern,
} from "@/lib/profile-media";

export const maxDuration = 60;
export const POST = post(async (v) => {
  const { user, d } = await gate();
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
      await d.rpc("save_profile_image", {
        member_id: user.id,
        image_kind: kind,
        new_url: "",
      }),
    );
    const oldPath = ownImagePath(old, user.id, kind);
    if (oldPath) await bucket.remove([oldPath]);
    return { url: "" };
  }
  const uploadId = z.uuid().parse(v.uploadId);
  const crop = z
    .object({
      zoom: z.number().min(1).max(4),
      x: z.number().min(0).max(100),
      y: z.number().min(0).max(100),
    })
    .parse(v.crop);
  const incoming = user.id + "/incoming/" + uploadId;
  const finalName = randomUUID() + ".webp",
    finalPath = user.id + "/" + finalName,
    url = profileUrl(user.id, kind, finalName);
  let stored = false,
    saveAttempted = false;
  try {
    const raw = check(await bucket.download(incoming));
    if (raw.size > spec.max) throw Error("size");
    const data = await cleanProfileImage(
      Buffer.from(await raw.arrayBuffer()),
      kind,
      crop,
    );
    check(
      await bucket.upload(finalPath, data, {
        contentType: "image/webp",
        upsert: false,
        cacheControl: "0",
      }),
    );
    stored = true;
    saveAttempted = true;
    const old = check(
      await d.rpc("save_profile_image", {
        member_id: user.id,
        image_kind: kind,
        new_url: url,
      }),
    );
    const oldPath = ownImagePath(old, user.id, kind);
    if (oldPath && oldPath !== finalPath) await bucket.remove([oldPath]);
    return { url };
  } catch (error) {
    // A network failure after DB commit is ambiguous. Don't remove a new
    // object unless the database confirms it is not the current photo.
    if (stored) {
      if (!saveAttempted) await bucket.remove([finalPath]);
      else {
        const current = await d
          .from("members")
          .select("profile")
          .eq("id", user.id)
          .single();
        if (!current.error && current.data?.profile?.[kind] !== url)
          await bucket.remove([finalPath]);
      }
    }
    throw error;
  } finally {
    await bucket.remove([incoming]);
  }
});
