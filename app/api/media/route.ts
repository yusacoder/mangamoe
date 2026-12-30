import { approvedUrl } from "@/lib/sources";
import { createHash } from "node:crypto";
import { pageStorage } from "@/lib/storage";
import { post, str } from "@/lib/http";
import { gate, check } from "@/lib/server";
import { validate, remote } from "@/lib/validate";
export const maxDuration = 60;
export const POST = post(async (v) => {
  const { user, d, verified,owner,access } = await gate();
  if(!verified||(!owner&&!access.includes("staff:chapters"))) throw Error("forbidden");
  const record=async(path:string)=>{
    await d.from("admin_media").upsert({member:user.id,path},{onConflict:"member,path",ignoreDuplicates:true}).throwOnError();
    await d.from("admin_activity_logs").insert({actor:user.id,role:owner?"owner":"chapters",kind:"chapters",action:"upload",target:path}).throwOnError();
  };
  const incoming = d.storage.from("moe-incoming"),
    store = d.storage.from("moe-pages");
  if (v.op === "sign") {
    const path = user.id + "/" + crypto.randomUUID();
    const { token } = check(await incoming.createSignedUploadUrl(path));
    return {
      path,
      token,
      endpoint:
        process.env.MOE_SUPABASE_URL!.replace(
          ".supabase.co",
          ".storage.supabase.co",
        ) + "/storage/v1/upload/resumable",
    };
  }
  if (v.op === "preview") {
    const path = str.parse(v.path);
    if(!owner&&!check(await d.from("admin_media").select("path").eq("member",user.id).eq("path",path)).length)throw Error("forbidden");
    const file = check(
      await d.from("media").select("path,source_url").eq("path", path).single(),
    );
    if (file.source_url) return { signedUrl: approvedUrl(file.source_url) };
    return check(await store.createSignedUrl(path, 600));
  }
  if (!["link", "import", "finish"].includes(String(v.op))) throw Error();
  const source = v.op === "finish" ? null : approvedUrl(str.parse(v.url));
  const path = source ? null : str.parse(v.path);
  if (
    path &&
    (!path.startsWith(user.id + "/") || !/^[a-f0-9-]+\/[a-f0-9-]+$/.test(path))
  )
    throw Error();
  try {
    const bytes = path
      ? Buffer.from(await check(await incoming.download(path)).arrayBuffer())
      : await remote(source!);
    const { data, info, hash } = await validate(bytes);
    if (v.op === "link" && source) {
      const key = "link:" + createHash("sha256").update(source).digest("hex");
      await d
        .from("media")
        .upsert({
          path: key,
          hash: key,
          source_url: source,
          owner_id: user.id,
          width: info.width,
          height: info.height,
          bytes: 0,
        },{onConflict:"path",ignoreDuplicates:true})
        .throwOnError();
      await record(key);
      return { path: key, src: source, bytes: 0 };
    }
    const target = hash + (info.format === "png" ? ".png" : ".webp");
    const old = await d
      .from("media")
      .select("path")
      .eq("path", target)
      .maybeSingle();
    if (!old.data) {
      await pageStorage.store(target, data);
      await d
        .from("media")
        .upsert({
          path: target,
          owner_id: user.id,
          width: info.width,
          height: info.height,
          bytes: info.size,
          hash,
        },{onConflict:"path",ignoreDuplicates:true})
        .throwOnError();
    }
    await record(target);
    return {
      path: target,
      bytes: info.size,
      src: check(await store.createSignedUrl(target, 600)).signedUrl,
    };
  } finally {
    if (path) await incoming.remove([path]);
  }
});
