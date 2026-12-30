import { gate, limit, check } from "@/lib/server";
import { validate } from "@/lib/validate";
import { allowed } from "@/lib/staff";
export async function POST(req: Request) {
  try {
    if (
      req.headers.get("origin") !== new URL(req.url).origin ||
      !/^image\/(png|jpeg|webp|avif)$/.test(
        req.headers.get("content-type") || "",
      )
    )
      throw Error();
    const { d, user, verified, access } = await gate();
    if (
      !verified ||
      (!allowed(access, "news") && !allowed(access, "announcements"))
    )
      throw Error();
    await limit("desk-asset:" + user.id, 12);
    const size = Number(req.headers.get("content-length"));
    if (!size || size > 4 * 1024 ** 2)
      return new Response(null, { status: 413 });
    const { data, info } = await validate(Buffer.from(await req.arrayBuffer()));
    const bucket = d.storage.from("moe-editorial");
    const path = user.id + "/" + crypto.randomUUID() + "." + info.format;
    check(
      await bucket.upload(path, data, { contentType: "image/" + info.format }),
    );
    await d
      .from("admin_activity_logs")
      .insert({
        actor: user.id,
        action: "image",
        kind: "media",
        role: access.join(","),
        target: path,
      })
      .throwOnError();
    return Response.json({ url: bucket.getPublicUrl(path).data.publicUrl });
  } catch {
    return new Response(null, { status: 400 });
  }
}
