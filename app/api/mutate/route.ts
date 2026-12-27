import { z } from "zod";
import {
  check,
  db,
  gate,
  ip,
  limit,
  digest,
  settings,
  session,
} from "@/lib/server";
import { fields, post, slug, str } from "@/lib/http";
import { shelves, permissions, canPublish } from "@/lib/model";
const uuid = z.uuid();
export const POST = post(async (v) => {
  const op = str.parse(v.op),
    d = db(),
    now = new Date().toISOString();
  const publicItem = async (id: string) =>
    check(
      await d
        .from("items")
        .select("id")
        .eq("id", id)
        .lte("publish_at", now)
        .single(),
    );
  // Comments can only target a published manga, news item or chapter.
  // A chapter also requires its parent manga to be published.
  const publicDiscussion = async (id: string) => {
    const item = await d
      .from("items")
      .select("id")
      .eq("id", slug.parse(id))
      .in("kind", ["manga", "haber"])
      .lte("publish_at", now)
      .maybeSingle();
    if (item.error) throw Error("database");
    if (item.data) return;
    if (!uuid.safeParse(id).success) throw Error("forbidden");
    const chapter = await d
      .from("chapters")
      .select("book")
      .eq("id", id)
      .lte("publish_at", now)
      .maybeSingle();
    if (chapter.error) throw Error("database");
    if (!chapter.data) throw Error("forbidden");
    await publicItem(chapter.data.book);
  };
  if (op === "view") {
    const item = slug.parse(v.id);
    await publicItem(item);
    await d
      .from("visits")
      .upsert(
        { item, visitor: digest((await ip()) + now.slice(0, 10)) },
        { onConflict: "item,visitor,day", ignoreDuplicates: true },
      )
      .throwOnError();
    return;
  }
  const { user, owner, verified, access } = await gate(),
    member = user.id;
  if (op === "signin") {
    const event = "login:" + digest(await ip());
    const prior = await d
      .from("alerts")
      .select("event")
      .eq("member", member)
      .eq("event", event)
      .maybeSingle();
    if (!prior.data)
      await d
        .from("alerts")
        .insert({
          member,
          event,
          body: "Yeni bir ağdan oturum açıldı. Sen değilsen diğer oturumları kapat.",
        })
        .throwOnError();
    return;
  }
  if (op === "progress") {
    const data = z
      .object({
        id: slug,
        chapter: uuid,
        page: z.int().min(0).max(499),
        offset: z.number().min(0).max(1),
        time: z.number(),
        seconds: z.int().nonnegative(),
        seen: z.array(z.int().min(0).max(499)).max(500),
        marks: z.array(z.int().nonnegative()).max(500),
      })
      .parse(v.data);
    await publicItem(data.id);
    check(
      await d
        .from("chapters")
        .select("id")
        .eq("id", data.chapter)
        .eq("book", data.id)
        .lte("publish_at", now)
        .single(),
    );
    await d
      .from("progress")
      .upsert({
        member,
        chapter: data.chapter,
        data: { ...data, time: Date.now() },
        updated_at: now,
      })
      .throwOnError();
    return;
  }
  if (op === "shelf" || op === "stars") {
    const book = slug.parse(v.id);
    await publicItem(book);
    const change =
      op === "stars"
        ? { stars: z.int().min(1).max(5).parse(v.stars) }
        : { status: v.status ? z.enum(shelves).parse(v.status) : null };
    await d
      .from("shelf")
      .upsert({ member, book, ...change })
      .throwOnError();
    return;
  }
  if (op === "profile") {
    const data = fields.parse(v.data);
    const profile = Object.fromEntries(
      [
        "avatar",
        "banner",
        "bio",
        "social",
        "private",
        "frame",
        "bannerItem",
      ].map((k) => [k, (data[k] || "").slice(0, 600)]),
    );
    for (const selected of [profile.frame, profile.bannerItem])
      if (selected)
        check(
          await d
            .from("gifts")
            .select("item")
            .eq("member", member)
            .eq("item", selected)
            .single(),
        );
    await d
      .from("members")
      .update({ profile: { ...profile, badge: user.profile.badge } })
      .eq("id", member)
      .throwOnError();
    return;
  }
  if (op === "deleteSelf") {
    if ((access.length && !verified) || owner || v.confirm !== user.username)
      throw Error("forbidden");
    const auth = await session();
    if ((await auth.auth.getUser()).data.user?.id !== member) throw Error();
    const result = await d.auth.admin.deleteUser(member);
    if (result.error) throw Error();
    await auth.auth.signOut();
    return;
  }
  if (op === "unlink") {
    await d.from("mal").delete().eq("member", member).throwOnError();
    return;
  }
  if (op === "seen") {
    await d
      .from("alerts")
      .update({ seen: true })
      .eq("member", member)
      .throwOnError();
    return;
  }
  if (op === "gift") {
    const day = now.slice(0, 10),
      owned = check(
        await d.from("gifts").select("item").eq("member", member),
      ).map((x) => x.item);
    const list = check(
      await d
        .from("items")
        .select("id,data")
        .eq("kind", "magaza")
        .lte("publish_at", now),
    ).filter((x) => !owned.includes(x.id) && x.data.daily === "Evet");
    if (!list.length) throw Error();
    const item = list[Math.floor(Math.random() * list.length)];
    await d.from("gifts").insert({ member, item: item.id, day }).throwOnError();
    return { name: item.data.title };
  }
  if (op === "activity") {
    const { kind, subject, body, reply, spoiler } = z
      .object({
        kind: z.enum([
          "request",
          "vote",
          "like",
          "follow",
          "block",
          "comment",
          "application",
          "report",
        ]),
        subject: str.max(120),
        body: z.string().trim().max(2500).default(""),
        reply: uuid.optional(),
        spoiler: z.boolean().optional(),
      })
      .parse(v);
    await limit(member + kind, 12);
    if (
      (kind === "application" && subject !== "basvuru") ||
      (kind === "request" && subject !== "talepler")
    )
      throw Error("forbidden");
    if (kind === "comment") await publicDiscussion(subject);
    const notify = new Set<string>();
    if (["vote", "like", "follow", "block"].includes(kind)) {
      const existing = await d
        .from("activity")
        .select("id")
        .match({ member, subject, kind })
        .maybeSingle();
      if (existing.data) {
        await d
          .from("activity")
          .delete()
          .eq("id", existing.data.id)
          .throwOnError();
        return;
      }
      if (kind === "follow" || kind === "block") {
        if (subject === member) throw Error();
        check(
          await d
            .from("members")
            .select("id")
            .eq("id", uuid.parse(subject))
            .single(),
        );
        if (kind === "follow") notify.add(subject);
      } else {
        const target = check(
          await d
            .from("activity")
            .select("member,subject")
            .eq("kind", kind === "vote" ? "request" : "comment")
            .eq("id", uuid.parse(subject))
            .single(),
        );
        if (kind === "like") await publicDiscussion(target.subject);
        if (kind === "vote" && target.subject !== "talepler")
          throw Error("forbidden");
        notify.add(target.member);
      }
    } else if (!body) throw Error();
    if (kind === "comment") {
      if (reply)
        notify.add(
          check(
            await d
              .from("activity")
              .select("member")
              .match({ id: reply, subject, kind })
              .single(),
          ).member,
        );
      const names = Array.from(body.matchAll(/@(\w+)/g), (m) => m[1]).slice(
        0,
        4,
      );
      if (names.length)
        for (const p of check(
          await d.from("members").select("id").in("username", names),
        ))
          notify.add(p.id);
    }
    await d
      .from("activity")
      .insert({
        member,
        kind,
        subject,
        body,
        reply: kind === "comment" ? reply : null,
        spoiler,
      })
      .throwOnError();
    for (const id of notify)
      if (
        id !== member &&
        !check(
          await d
            .from("activity")
            .select("id")
            .match({ member: id, subject: member, kind: "block" }),
        ).length
      )
        await d.from("alerts").insert({
          member: id,
          body:
            user.username +
            " · " +
            ((
              {
                like: "Yorumunu beğendi",
                vote: "Talebine oy verdi",
                follow: "Seni takip etti",
              } as Record<string, string>
            )[kind] || "Yorumda senden bahsetti veya yanıt verdi"),
        });
    return;
  }
  const kind = String(v.kind || "");
  const required: Record<string, string> = {
    item: kind,
    remove: kind,
    chapter: "bolum",
    removeChapter: "bolum",
    settings: "owner",
    appearance: "gorunum",
    ban: "moderasyon",
    moderate: "moderasyon",
    role: "owner",
    permissions: "owner",
    give: "magaza",
    badge: "owner",
    alert: "bildirim",
  };
  if (
    !verified ||
    !Object.hasOwn(required, op) ||
    !access.includes(required[op])
  )
    throw Error("forbidden");
  const id = String(v.id || "");
  await d
    .from("audit")
    .insert({ actor: member, action: op, resource: id.slice(0, 100) })
    .throwOnError();
  if (op === "item" || op === "remove") {
    z.enum(["manga", "haber", "magaza"]).parse(kind);
    slug.parse(id);
    const existing = await d
      .from("items")
      .select("kind")
      .eq("id", id)
      .maybeSingle();
    if (existing.error || (existing.data && existing.data.kind !== kind))
      throw Error();
    if (op === "remove") {
      await d.from("items").delete().match({ id, kind }).throwOnError();
      return;
    }
    const data = fields.parse(v.data);
    str.parse(data.title);
    if (data.mal_id && !/^\d{1,10}$/.test(data.mal_id)) throw Error();
    const row = { kind, data, publish_at: canPublish(data.state, data.date) };
    if (existing.data)
      await d.from("items").update(row).match({ id, kind }).throwOnError();
    else
      await d
        .from("items")
        .insert({ ...row, id, author: member })
        .throwOnError();
  } else if (op === "chapter") {
    const files = z.array(str).min(1).max(500).parse(v.files);
    const data = fields.parse(v.data);
    check(
      await d.rpc("save_chapter", {
        book_id: slug.parse(data.book),
        chapter_num: z.coerce.number().nonnegative().parse(str.parse(data.num)),
        caption: data.title || "",
        vol: data.volume || "1",
        release_at: canPublish(data.state, data.date),
        files,
      }),
    );
    await d.rpc("notify_chapters");
  } else if (op === "removeChapter")
    await d.from("chapters").delete().eq("id", uuid.parse(id)).throwOnError();
  else if (op === "settings" || op === "appearance") {
    const data = fields.parse(v.data);
    if (
      op === "appearance" &&
      Object.keys(data).some(
        (k) =>
          ![
            "sections",
            "hidden",
            "footer",
            "social",
            "nav",
            "genres",
            "categories",
          ].includes(k),
      )
    )
      throw Error();
    await d
      .from("settings")
      .update({ data: { ...(await settings()), ...data } })
      .eq("id", true)
      .throwOnError();
  } else if (op === "moderate") {
    const q = v.pin
      ? d.from("activity").update({ pinned: v.pin === "yes" })
      : d.from("activity").delete();
    await q
      .eq("id", uuid.parse(id))
      .in("kind", ["request", "comment", "report"])
      .throwOnError();
  } else if (["role", "ban", "badge"].includes(op)) {
    const target = check(
      await d.from("members").select("*").eq("id", uuid.parse(id)).single(),
    );
    if (target.role === "Kurucu" || (!owner && target.role !== "Üye"))
      throw Error("forbidden");
    const change =
      op === "ban"
        ? { banned: z.boolean().parse(v.banned) }
        : op === "badge"
          ? {
              profile: {
                ...target.profile,
                badge: String(v.badge).slice(0, 50),
              },
            }
          : { role: str.parse(v.role) };
    await d
      .from("members")
      .update(change)
      .eq("id", id)
      .eq("role", target.role)
      .throwOnError();
  } else if (op === "permissions") {
    if (["Kurucu", "Üye"].includes(id)) throw Error();
    await d
      .from("roles")
      .update({ permissions: z.array(z.enum(permissions)).parse(v.list) })
      .eq("name", id)
      .throwOnError();
  } else if (op === "give")
    await d
      .from("gifts")
      .insert({ member: uuid.parse(id), item: slug.parse(v.item) })
      .throwOnError();
  else if (op === "alert")
    await d
      .from("alerts")
      .insert({ member: uuid.parse(id), body: str.parse(v.body) })
      .throwOnError();
});
