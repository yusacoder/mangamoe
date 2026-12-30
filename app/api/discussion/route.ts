import { z } from "zod";
import { active, check, db, gate, identity, ip, limit } from "@/lib/server";
import { post, slug } from "@/lib/http";
import { invalidatePublic, publicTags } from "@/lib/public-cache";
const uuid = z.uuid(),
  text = z.string().trim().min(1).max(2500);
const headers = { "Cache-Control": "private, no-store" };
async function published(book: string) {
  const d = db();
  const item = await d
    .from("items")
    .select("id")
    .eq("id", slug.parse(book))
    .eq("kind", "manga")
    .lte("publish_at", new Date().toISOString())
    .maybeSingle();
  if (item.error || !item.data) throw Error("forbidden");
}
export async function GET(req: Request) {
  try {
    if (!active) throw Error("offline");
    await limit("discussion:read:" + (await ip()), 180);
    const q = new URL(req.url).searchParams,
      book = slug.parse(q.get("book")),
      page = z.coerce
        .number()
        .int()
        .min(0)
        .max(10000)
        .parse(q.get("page") || 0);
    const root = q.get("root"),
      focus = q.get("focus"),
      sort = q.get("sort");
    await published(book);
    const d = db(),
      { user } = await identity(),
      size = root ? 10 : 15;
    let rows = d.from("manga_comment_list").select("*").eq("book", book);
    if (root) {
      const p = await d
        .from("manga_comment_list")
        .select("id")
        .eq("book", book)
        .eq("id", uuid.parse(root))
        .is("root", null)
        .maybeSingle();
      if (p.error || !p.data) throw Error("forbidden");
      rows = rows.eq("root", root);
    } else rows = rows.is("root", null).order("pinned", { ascending: false });
    const col = root
      ? "created_at"
      : sort === "oldest" || sort === "newest"
        ? "created_at"
        : sort === "replies"
          ? "replies"
          : "likes";
    const result = check(
        await rows
          .order(col, { ascending: !!root || sort === "oldest" })
          .order("created_at", { ascending: !!root || sort === "oldest" })
          .order("id")
          .range(page * size, page * size + size),
      ),
      data = result.slice(0, size);
    if (focus && page === 0) {
      let query = d
        .from("manga_comment_list")
        .select("*")
        .eq("book", book)
        .eq("id", uuid.parse(focus));
      query = root ? query.eq("root", root) : query.is("root", null);
      const found = await query.maybeSingle();
      if (
        !found.error &&
        found.data &&
        !data.some((r) => r.id === found.data.id)
      )
        data.unshift(found.data);
    }
    const ids = [...new Set(data.map((r) => r.member))];
    const people = ids.length
      ? check(
          await d
            .from("desk_access")
            .select("id,username,role,profile,duties")
            .in("id", ids)
            .eq("banned", false),
        )
      : [];
    const reactions =
      user && data.length
        ? check(
            await d
              .from("manga_comment_likes")
              .select("comment")
              .eq("member", user.id)
              .in(
                "comment",
                data.map((r) => r.id),
              ),
          )
        : [];
    const ratings = ids.length
      ? check(
          await d
            .from("manga_reviews")
            .select("member,stars")
            .eq("book", book)
            .eq("hidden", false)
            .in("member", ids),
        )
      : [];
    const mapped = data.map((r) => {
      const p = people.find((p) => p.id === r.member);
      return {
        ...r,
        body: r.deleted ? "" : r.body,
        stars: ratings.find((x) => x.member === r.member)?.stars,
        person: p
          ? {
              id: p.id,
              username: p.username,
              role: p.role, duties:p.duties,
              profile:
                p.profile.private === "Evet" && p.id !== user?.id
                  ? {}
                  : {
                      avatar: p.profile.avatar,
                      badge: p.profile.badge,
                      frame: p.profile.frame,
                    },
            }
          : undefined,
        reacted: reactions.some((x) => x.comment === r.id),
      };
    });
    if (root)
      return Response.json(
        { rows: mapped, more: result.length > size },
        { headers },
      );
    const [summary, mine, count] = await Promise.all([
      d
        .from("review_public_metrics")
        .select("*")
        .eq("book", book)
        .maybeSingle(),
      user
        ? d
            .from("manga_reviews")
            .select("stars,hidden")
            .eq("member", user.id)
            .eq("book", book)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      d
        .from("manga_comment_list")
        .select("id", { count: "exact", head: true })
        .eq("book", book)
        .eq("deleted", false),
    ]);
    if (summary.error || mine.error || count.error) throw Error("database");
    return Response.json(
      {
        rows: mapped,
        more: result.length > size,
        summary: summary.data,
        mine: mine.data,
        count: count.count ?? 0,
      },
      { headers },
    );
  } catch (e) {
    return Response.json(
      { error: true },
      {
        headers,
        status: e instanceof Error && e.message === "rate" ? 429 : 403,
      },
    );
  }
}
export const POST = post(async (v) => {
  const book = slug.parse(v.book),
    action = z
      .enum(["rate", "unrate", "save", "edit", "delete", "react", "report"])
      .parse(v.action);
  const { user, d, restrictions } = await gate(),
    member = user.id;
  if (restrictions?.includes("mute") && ["save","edit"].includes(action)) throw Error("forbidden");
  if (v.expectedMember !== member) throw Error("forbidden");
  await published(book);
  await limit(
    "discussion:" + member + ":" + action,
    action === "save" ? 5 : 12,
    60,
  );
  const restriction = await d
    .from("community_restrictions")
    .select("member")
    .eq("member", member)
    .maybeSingle();
  if (
    restriction.error ||
    (restriction.data && !["delete", "unrate"].includes(action))
  )
    throw Error("forbidden");
  if (action === "rate" || action === "unrate") {
    const prior = await d
      .from("manga_reviews")
      .select("hidden")
      .eq("member", member)
      .eq("book", book)
      .maybeSingle();
    if (prior.error || prior.data?.hidden) throw Error("forbidden");
    if (action === "unrate")
      await d
        .from("manga_reviews")
        .delete()
        .eq("member", member)
        .eq("book", book)
        .throwOnError();
    else
      await d
        .from("manga_reviews")
        .upsert(
          {
            member,
            book,
            stars: z.number().int().min(1).max(5).parse(v.stars),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "member,book" },
        )
        .throwOnError();
    invalidatePublic(publicTags.metrics);
    return;
  }
  if (action === "save") {
    const id = uuid.parse(v.id),
      parent = v.parent ? uuid.parse(v.parent) : null;
    // PostgreSQL's unique key arbitrates simultaneous retries. Never update an
    // existing row on conflict, and reveal success only for the initiating member.
    const payload = {
      id,
      member,
      book,
      parent,
      body: text.parse(v.body),
      spoiler: v.spoiler === true,
    };
    const result = await d.from("manga_comments").insert(payload);
    if (result.error) {
      if (result.error.code !== "23505") throw Error("database");
      const prior = await d
        .from("manga_comments")
        .select("id,member,book,parent,body,spoiler")
        .eq("id", id)
        .maybeSingle();
      if (
        prior.error ||
        !prior.data ||
        prior.data.member !== member ||
        prior.data.book !== book ||
        prior.data.parent !== parent ||
        prior.data.body !== payload.body ||
        prior.data.spoiler !== payload.spoiler
      )
        throw Error("conflict");
    }
    return { id };
  }
  const id = uuid.parse(v.id),
    row = check(
      await d
        .from("manga_comments")
        .select("*")
        .eq("id", id)
        .eq("book", book)
        .single(),
    );
  if (action === "edit" || action === "delete") {
    if (
      row.member !== member ||
      row.deleted ||
      (row.hidden && action === "edit")
    )
      throw Error("forbidden");
    await d
      .from("manga_comments")
      .update(
        action === "delete"
          ? { deleted: true, updated_at: new Date().toISOString() }
          : {
              body: text.parse(v.body),
              spoiler: v.spoiler === true,
              updated_at: new Date().toISOString(),
            },
      )
      .eq("id", id)
      .eq("member", member)
      .throwOnError();
    return;
  }
  if (row.deleted || row.hidden || row.member === member)
    throw Error("forbidden");
  const visible = await d
    .from("manga_comment_list")
    .select("id")
    .eq("id", id)
    .maybeSingle();
  if (visible.error || !visible.data) throw Error("forbidden");
  if (action === "report") {
    await d
      .from("community_reports")
      .upsert(
        { member, discussion: id, reason: text.max(1000).parse(v.reason) },
        { onConflict: "member,discussion", ignoreDuplicates: true },
      )
      .throwOnError();
    return;
  }
  if (v.selected === false)
    await d
      .from("manga_comment_likes")
      .delete()
      .eq("member", member)
      .eq("comment", id)
      .throwOnError();
  else
    await d
      .from("manga_comment_likes")
      .upsert(
        { member, comment: id },
        { onConflict: "member,comment", ignoreDuplicates: true },
      )
      .throwOnError();
});
