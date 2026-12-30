import { canonical, same, stages, formats, unpack } from "@/lib/requests";
import { lookupManga } from "@/lib/manga-lookup";
import { z } from "zod";
import { normalizeUsername, validUsername } from "@/lib/username";
import { requireExpectedMember } from "@/lib/expected-member";
import { parseAlgorithm } from "@/lib/algorithm";
import { invalidatePublic, publicTags } from "@/lib/public-cache";
import {
  check,
  db,
  gate,
  ip,
  limit,
  digest,
  automatedCrawler,
  session,
} from "@/lib/server";
import { fields, post, slug, str } from "@/lib/http";
import { shelves, canPublish } from "@/lib/model";
import { normalizeCatalog, formatLabel } from "@/lib/catalog";
import { parseHeroSlides } from "@/lib/hero";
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
    if (await automatedCrawler()) return { ignored: true };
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
  const { user, owner, verified, access, restrictions } = await gate(),
    member = user.id;
  requireExpectedMember(v.expectedMember, member);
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
        time: z.int().positive(),
        seconds: z.int().nonnegative(),
        seen: z.array(z.int().min(0).max(499)).max(500),
        marks: z.array(z.int().nonnegative()).max(500),
      })
      .parse(v.data);
    if(typeof v.expectedMember!=="string") throw Error("forbidden");
    await limit("reading:"+member,120,60);
    return { saved:check(await d.rpc("moe_save_progress",{p_member:member,p_data:data})) };
  }
  if(op==="panelProgress"){
    if(typeof v.expectedMember!=="string")throw Error("forbidden");
    const {verifyPanelProgress}=await import("@/lib/panel-progress-ticket");
    const t=verifyPanelProgress(v.ticket,member);
    const page=z.int().min(0).max(t.total-1).parse(v.page);
    const time=z.int().positive().parse(v.time);
    await limit("reading:"+member,120,60);
    return {saved:check(await d.rpc("moe_save_panel_progress",{p_member:member,p_book:t.book,p_label:t.label,p_link:t.link,p_total:t.total,p_page:page,p_time:time,p_next_label:t.nextLabel,p_next_link:t.nextLink}))};
  }
  if(op==="hideProgress" || op==="deleteProgress"){
    if(typeof v.expectedMember!=="string") throw Error("forbidden");
    const book=slug.parse(v.id);
    await limit("reading-manage:"+member,30,60);
    check(await d.rpc("moe_manage_progress",{p_member:member,p_book:book,p_delete:op==="deleteProgress"}));
    return;
  }
  if (op === "stars") throw Error("forbidden");
  if (op === "shelf") {
    const book = slug.parse(v.id);
    await publicItem(book);
    const status = v.status ? z.enum(shelves).parse(v.status) : null;
    check(
      await d.rpc("save_algorithm_shelf", {
        p_member: member,
        p_actor: digest("reader:" + member),
        p_book: book,
        p_status: status,
      }),
    );
    invalidatePublic(publicTags.metrics);
    return;
  }
  if(op==="noticeClick"){
    await d.from("alerts").update({seen:true,clicked:true}).eq("member",member).eq("id",uuid.parse(v.id)).not("announcement","is",null).throwOnError();return;
  }
  if (op === "profile") {
    if(restrictions?.includes("profile"))throw Error("forbidden");
    const data = fields.parse(v.data);
    const profile = Object.fromEntries(
      ["bio", "social", "private", "frame", "bannerItem"].map((k) => [
        k,
        (data[k] || "").slice(0, 600),
      ]),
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
    if (
      !check(
        await d.rpc("save_profile_details", {
          member_id: member,
          changes: profile,
        }),
      )
    )
      throw Error("forbidden");
    return;
  }
  if (op === "deleteSelf") {
    if ((access.length && !verified) || owner || v.confirm !== user.username)
      throw Error("forbidden");
    const auth = await session();
    if ((await auth.auth.getUser()).data.user?.id !== member) throw Error();
    const result = await d.auth.admin.deleteUser(member);
    if (result.error) throw Error();
    invalidatePublic(publicTags.metrics);
    await auth.auth.signOut();
    return;
  }
  if (op === "unlink") {
    await d.from("mal").delete().eq("member", member).throwOnError();
    return;
  }
  if (op === "alertOne") {
    const q = d.from("alerts");
    await (v.erase === true ? q.delete() : q.update({ seen: true }))
      .eq("member", member)
      .eq("id", uuid.parse(v.id))
      .throwOnError();
    return;
  }
  if (op === "suggest") {
    await limit(member + ":suggest", 5);
    const input = z
      .object({
        title: str.max(180),
        note: str.max(1500),
        format: z.enum(formats),
        mal_id: z
          .string()
          .regex(/^\d{1,10}$/)
          .optional(),
      })
      .parse(v.data);
    const meta = input.mal_id ? await lookupManga(input.mal_id) : undefined;
    if (input.mal_id && !meta) throw Error("invalid");
    const data = {
      ...meta,
      ...input,
      title: meta?.title || input.title,
      schema: "moe1",
      stage: stages[0],
    };
    if (!canonical(data.title)) throw Error("invalid");
    const published = check(
      await d
        .from("items")
        .select("id,data")
        .eq("kind", "manga")
        .lte("publish_at", now),
    ).find((x) => same(data, x.data));
    if (published) return { url: "/manga/" + published.id };
    const previous = check(
      await d
        .from("activity")
        .select("id,body")
        .eq("kind", "request")
        .eq("subject", "talepler"),
    ).find((x) => same(data, unpack(x.body)));
    if (previous) return { id: unpack(previous.body).merged || previous.id };
    const h = digest("suggest:" + canonical(data.title));
    const id = [
      h.slice(0, 8),
      h.slice(8, 12),
      "4" + h.slice(13, 16),
      "a" + h.slice(17, 20),
      h.slice(20, 32),
    ].join("-");
    const { error } = await d
      .from("activity")
      .insert({
        id,
        kind: "request",
        subject: "talepler",
        member,
        body: JSON.stringify(data),
      });
    if (error && error.code !== "23505") throw error;
    return { id };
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
    if (kind === "application" && subject !== "basvuru")
      throw Error("forbidden");
    if (kind === "comment") {
      if(restrictions?.includes("mute"))throw Error("forbidden");
      // Manga and chapter feedback use the separate moderated API.
      const news = await d
        .from("items")
        .select("id")
        .eq("id", slug.parse(subject))
        .eq("kind", "haber")
        .lte("publish_at", now)
        .maybeSingle();
      if (news.error || !news.data) throw Error("forbidden");
    }
    if(kind==="report"){
      const news=await d.from("activity").select("id").eq("id",uuid.parse(subject)).eq("kind","comment").eq("hidden",false).maybeSingle();
      if(news.error)throw Error("database");
      if(news.data){await d.from("community_reports").upsert({news:subject,member,reason:str.max(1000).parse(body)},{onConflict:"member,news",ignoreDuplicates:true}).throwOnError();return}
    }
    const notify = new Set<string>();
    if (["vote", "like", "follow", "block"].includes(kind)) {
      if (kind === "vote") {
        uuid.parse(subject);
        const posts = check(
          await d
            .from("activity")
            .select("id,body")
            .eq("kind", "request")
            .eq("subject", "talepler"),
        );
        const target = posts.find((x) => x.id === subject);
        if (!target || unpack(target.body).merged) throw Error("forbidden");
        const aliases = posts
          .filter((x) => unpack(x.body).merged === subject)
          .map((x) => x.id);
        if (aliases.length) {
          const removed = check(
            await d
              .from("activity")
              .delete()
              .eq("member", member)
              .eq("kind", "vote")
              .in("subject", [subject, ...aliases])
              .select("id"),
          );
          if (removed.length) return;
        }
      }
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
      const names = [...new Set(Array.from(body.matchAll(/@([\p{L}\p{N}\p{M}_]+)/gu),
        m => normalizeUsername(m[1])).filter(validUsername))].slice(0,4);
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
    mergeRequests: "owner",
    requestStatus: "owner",

    give: "magaza",
    badge: "owner",
    alert: "bildirim",
  };
  if (
    !owner || !verified ||
    !Object.hasOwn(required, op) ||
    !access.includes(required[op])
  )
    throw Error("forbidden");
  const id = String(v.id || "");
  await d
    .from("audit")
    .insert({ actor: member, action: op, resource: id.slice(0, 100) })
    .throwOnError();
  if (op === "mergeRequests") {
    const source = uuid.parse(id),
      target = uuid.parse(v.target);
    const posts = check(
      await d
        .from("activity")
        .select("id,body")
        .eq("kind", "request")
        .eq("subject", "talepler"),
    );
    const a = posts.find((x) => x.id === source),
      b = posts.find((x) => x.id === target);
    if (
      !a ||
      !b ||
      source === target ||
      unpack(a.body).merged ||
      unpack(b.body).merged ||
      posts.some((x) => unpack(x.body).merged === source)
    )
      throw Error("invalid");
    const data = unpack(a.body);
    if (
      data.mal_id &&
      unpack(b.body).mal_id &&
      data.mal_id !== unpack(b.body).mal_id
    )
      throw Error("invalid");
    await d
      .from("activity")
      .update({
        body: JSON.stringify({ ...data, schema: "moe1", merged: target }),
      })
      .eq("id", source)
      .eq("kind", "request")
      .select("id")
      .single()
      .throwOnError();
    return;
  }
  if (op === "requestStatus") {
    const stage = z.enum(stages).parse(v.stage),
      note = z.string().trim().max(500).parse(v.note);
    const row = await d
      .from("activity")
      .select("body,member")
      .eq("kind", "request")
      .eq("id", uuid.parse(id))
      .single()
      .throwOnError();
    const data = unpack(row.data.body);
    if (
      stage === stages[4] &&
      (v.rights !== true ||
        !check(
          await d
            .from("items")
            .select("data")
            .eq("kind", "manga")
            .lte("publish_at", now),
        ).some((x) => same(data, x.data)))
    )
      throw Error("invalid");
    await d
      .from("activity")
      .update({
        body: JSON.stringify({ ...data, schema: "moe1", stage, admin: note }),
      })
      .eq("id", id)
      .eq("kind", "request")
      .select("id")
      .single()
      .throwOnError();
    if (data.stage !== stage)
      await d
        .from("alerts")
        .insert({
          member: row.data.member,
          body: "Talep · " + data.title + " · " + stage,
          event: "request:" + id + ":" + now,
        })
        .throwOnError();
    return;
  }
  if (op === "item" || op === "remove") {
    z.enum(["manga", "haber", "magaza"]).parse(kind);
    slug.parse(id);
    const existing = await d
      .from("items")
      .select("kind,data")
      .eq("id", id)
      .maybeSingle();
    if (existing.error || (existing.data && existing.data.kind !== kind))
      throw Error();
    if (op === "remove") {
      await d.from("items").delete().match({ id, kind }).throwOnError();
      invalidatePublic(
        publicTags.catalog,
        publicTags.metrics,
        publicTags.chapters,
        publicTags.chapterBook(id),
      );
      return;
    }
    const submitted = fields.parse(v.data);
    const data =
      kind === "manga"
        ? normalizeCatalog(submitted, existing.data?.data)
        : submitted;
    z.enum(["Taslak", "Zamanlı", "Yayında"]).parse(data.state);
    str.parse(data.title);
    if (kind === "manga" && data.format === "Light Novel" && existing.data) {
      const chapters = await d
        .from("chapters")
        .select("id", { count: "exact", head: true })
        .eq("book", id);
      if (chapters.error || chapters.count) throw Error("unsupported-reader");
    }
    if (data.mal_id && !/^\d{1,10}$/.test(data.mal_id)) throw Error();
    const row = { kind, data, publish_at: canPublish(data.state, data.date) };
    if (existing.data)
      await d.from("items").update(row).match({ id, kind }).throwOnError();
    else
      await d
        .from("items")
        .insert({ ...row, id, author: member })
        .throwOnError();
    invalidatePublic(
      publicTags.catalog,
      ...(existing.data ? [] : [publicTags.metrics]),
    );
  } else if (op === "chapter") {
    const files = z.array(str).min(1).max(500).parse(v.files);
    const data = fields.parse(v.data);
    const target = check(
      await d
        .from("items")
        .select("data")
        .eq("kind", "manga")
        .eq("id", slug.parse(data.book))
        .single(),
    );
    if (formatLabel(target.data.format) === "Light Novel")
      throw Error("unsupported-reader");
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
    invalidatePublic(publicTags.chapters, publicTags.chapterBook(data.book));
    await d.rpc("notify_chapters");
  } else if (op === "removeChapter") {
    const deleted = check(
      await d.from("chapters").delete().eq("id", uuid.parse(id)).select("book"),
    );
    invalidatePublic(
      publicTags.chapters,
      ...deleted.map((c) => publicTags.chapterBook(c.book)),
    );
  } else if (op === "settings" || op === "appearance") {
    const data = fields.parse(v.data);
    if (
      Object.hasOwn(data, "shellConfig") ||
      Object.hasOwn(data, "supportConfig") ||
      Object.hasOwn(data, "supportEmail")
    )
      throw Error("forbidden");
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
            "heroSlides",
          ].includes(k),
      )
    )
      throw Error();
    if (Object.hasOwn(data, "algorithm")) {
      if (!owner || !parseAlgorithm(data.algorithm))
        throw Error("invalid-algorithm");
      data.algorithm = JSON.stringify(parseAlgorithm(data.algorithm));
    }
    if (Object.hasOwn(data, "heroSlides")) {
      const slides = parseHeroSlides(data.heroSlides);
      if (!slides) throw Error("invalid-slider");
      const books = [...new Set(slides.map((s) => s.book).filter(Boolean))];
      if (books.length) {
        const result = check(
          await d
            .from("items")
            .select("id,publish_at")
            .eq("kind", "manga")
            .in("id", books),
        );
        if (
          result.length !== books.length ||
          slides.some(
            (s) =>
              s.enabled &&
              s.book &&
              !result.some(
                (b) => b.id === s.book && b.publish_at && b.publish_at <= now,
              ),
          )
        )
          throw Error("invalid-slider-target");
      }
      data.heroSlides = JSON.stringify(slides);
    }
    await d.rpc("patch_site_settings", { p_data: data }).throwOnError();
    invalidatePublic(publicTags.settings);
    if (Object.hasOwn(data, "algorithm"))
      invalidatePublic(publicTags.algorithm);
  } else if (op === "moderate") {
    const q = v.pin
      ? d.from("activity").update({ pinned: v.pin === "yes" })
      : d.from("activity").delete();
    await q
      .eq("id", uuid.parse(id))
      .in("kind", ["request", "comment", "report"])
      .throwOnError();
  } else if (["ban", "badge"].includes(op)) {
    const target = check(
      await d.from("members").select("*").eq("id", uuid.parse(id)).single(),
    );
    if (target.role === "Kurucu" || (!owner && target.role !== "Üye"))
      throw Error("forbidden");
    if (op === "badge") {
      if (
        !check(
          await d.rpc("save_member_badge", {
            member_id: target.id,
            expected_role: target.role,
            new_badge: z.string().max(50).parse(v.badge),
          }),
        )
      )
        throw Error("forbidden");
      return;
    }
    const change = { banned: z.boolean().parse(v.banned) };
    await d
      .from("members")
      .update(change)
      .eq("id", id)
      .eq("role", target.role)
      .throwOnError();
    if (op === "ban") invalidatePublic(publicTags.metrics);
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
