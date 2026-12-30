import { z } from "zod";
import { invalidatePublic, publicTags } from "@/lib/public-cache";
import { check, gate, limit } from "@/lib/server";
import { post } from "@/lib/http";
const headers = { "Cache-Control": "private, no-store" };
export async function GET() {
  try {
    const { d } = await gate("moderasyon");
    const reports = check(
      await d
        .from("community_reports")
        .select(
          "*,manga_reviews(id,book,hidden,member),chapter_comments(id,chapter,body,hidden,deleted,member),manga_comments(id,book,body,hidden,deleted,member)",
        )
        .eq("resolved", false)
        .order("created_at", { ascending: false })
        .limit(100),
    );
    const restrictions = check(
      await d
        .from("community_restrictions")
        .select(
          "member,reason,created_at,members!community_restrictions_member_fkey(username)",
        )
        .order("created_at", { ascending: false })
        .limit(100),
    );
    return Response.json({ reports, restrictions }, { headers });
  } catch {
    return Response.json({ error: true }, { status: 403, headers });
  }
}
export const POST = post(async (v) => {
  const { d, user } = await gate("moderasyon");
  if(v.expectedMember!==undefined && v.expectedMember!==user.id) throw Error("forbidden");
  await limit("moderation:" + user.id, 30);
  const action = z
      .enum([
        "hide",
        "restore",
        "restrict",
        "unrestrict",
        "resolve",
        "pin",
        "unpin",
        "delete",
      ])
      .parse(v.action),
    id = z.uuid().parse(v.id);
  if (action === "resolve")
    await d
      .from("community_reports")
      .update({ resolved: true })
      .eq("id", id)
      .throwOnError();
  else if (action === "restrict" || action === "unrestrict") {
    const m = check(
      await d.from("members").select("id,role").eq("id", id).single(),
    );
    if (m.role === "Kurucu" || id === user.id) throw Error("forbidden");
    if (action === "restrict")
      await d
        .from("community_restrictions")
        .upsert({
          member: id,
          actor: user.id,
          reason: z.string().trim().min(1).max(1000).parse(v.reason),
        })
        .throwOnError();
    else
      await d
        .from("community_restrictions")
        .delete()
        .eq("member", id)
        .throwOnError();
  } else {
    const k = z.enum(["review", "comment", "discussion"]).parse(v.kind);
    if (k !== "discussion" && ["pin", "unpin", "delete"].includes(action))
      throw Error("forbidden");
    await d
      .from(
        k === "discussion"
          ? "manga_comments"
          : k === "review"
            ? "manga_reviews"
            : "chapter_comments",
      )
      .update(
        action === "pin" || action === "unpin"
          ? { pinned: action === "pin" }
          : action === "delete"
            ? { deleted: true }
            : { hidden: action === "hide" },
      )
      .eq("id", id)
      .throwOnError();
    if (k === "review") invalidatePublic(publicTags.metrics);
  }
  await d
    .from("audit")
    .insert({ actor: user.id, action: "community_" + action, resource: id })
    .throwOnError();
});
