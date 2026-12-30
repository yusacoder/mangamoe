import { z } from "zod";
import { post, slug } from "@/lib/http";
import { gate, limit, check } from "@/lib/server";
import { invalidatePublic, publicTags } from "@/lib/public-cache";
import {
  allowed,
  required,
  duties,
  noticeTypes,
  newsTypes,
  sections,
} from "@/lib/staff";
import ipaddr from "ipaddr.js";
import { resolveSources } from "@/lib/sources";
import { pageStorage } from "@/lib/storage";
import { normalizeUsername } from "@/lib/username";
const id = z.uuid(),
  reason = z.string().trim().min(1).max(1000),
  text = z.string().trim().max(300);
const url = z
  .string()
  .max(3000)
  .refine((s) => {
    if (!s) return true;
    try {
      const u = new URL(s);
      return (
        u.protocol === "https:" &&
        !u.username &&
        !u.password &&
        !u.port &&
        u.hostname.includes(".") &&
        !ipaddr.isValid(u.hostname) &&
        !/(^|\.)(local|localhost)$/.test(u.hostname)
      );
    } catch {
      return false;
    }
  });
const date = z.iso.datetime().nullish();
const hours = z.number().int().positive().max(8760).optional();
const query = z.object({
  search: text.optional(),
  filter: text.optional(),
  from: z.union([z.iso.date(), z.literal("")]).optional(),
  to: z.union([z.iso.date(), z.literal("")]).optional(),
  page: z.int().min(0).max(100000).optional(),
  id: id.optional(),
  kind: text.optional(),
  action: text.optional(),
});
const base = z.object({ id, reason });
const schemas: Record<string, z.ZodType> = {
  teamSave: z.object({id, included:z.boolean(), hidden:z.boolean(), featured:z.boolean(), order:z.int().min(-10000).max(10000), roles:z.array(z.enum(duties)).max(5)}).refine(p=>!p.included||p.roles.length>0),
  staff: z
    .object({
      id,
      action: z.enum(["set", "pause", "resume", "remove", "clear", "note"]),
      roles: z.array(z.enum(duties)).min(1).max(5).optional(),
      role: z.enum(duties).optional(),
      expires: date,
      reason: reason.or(z.literal("")).optional(),
    })
    .refine((p) =>
      p.action === "set"
        ? p.roles?.length
        : p.action === "remove"
          ? p.role
          : true,
    ),
  moderate: base.extend({
    action: z.enum([
      "warn",
      "mute",
      "hide",
      "show",
      "spam",
      "spoiler",
      "reveal",
      "reject",
      "resolve",
    ]),
    hours,
  }),
  review: base,
  commentDelete: base,
  sanction: base.extend({
    action: z.enum([
      "warn",
      "mute",
      "profile",
      "suspend",
      "avatar",
      "banner",
      "bio",
    ]),
    hours,
  }),
  ban: base,
  longSuspend: base.extend({ hours }),
  lift: base,
  newsSave: z.object({
    id: slug.optional(),
    action: z.enum(["save", "archive"]),
    publish: date,
    data: z.object({
      title: text.min(1),
      description: z.string().max(3000),
      body: z.string().max(60000),
      cover: url,
      category: z.enum(newsTypes),
      tags: text,
      source: url,
      related: slug.or(z.literal("")),
      seoTitle: text,
      seoDescription: z.string().max(1000),
    }),
  }),
  newsDelete: base.extend({ id: slug }),
  chapterDelete: base,
  chapterSave: z.object({
    id: id.optional(),
    book: slug,
    num: z.number().nonnegative().max(9999999.99),
    title: text,
    description: z.string().max(3000),
    volume: text,
    files: z.array(z.string().max(180)).min(1).max(500),
    reason: reason.optional(),
    publish: date,
  }),
  announce: z
    .object({
      id,
      action: z.enum(["draft", "send"]),
      publish: date,
      end: date,
      reason: reason.optional(),
      data: z.object({
        title: text.min(1),
        body: z.string().max(3000),
        image: url,
        button: text,
        link: url,
        type: z.enum(noticeTypes),
        audience: z.enum(["all", "member", "team", "favorites", "following"]),
        recipient: text,
      }),
    })
    .refine((x) => x.action === "draft" || x.data.body.trim()),
  decide: base.extend({ action: z.enum(["approved", "rejected", "revise"]) }),
  deleteMember: base.extend({ confirm: text.min(3) }),
};
const problems: Record<string, string> = {
  forbidden: "Bu işlem için güncel yetkin yok.",
  protected: "Bu hesaba işlem uygulanamaz.",
  duration: "Süreyi veya tarih aralığını kontrol et.",
  missing: "Kayıt bulunamadı.",
  closed: "İşlem daha önce sonuçlandırıldı.",
  duplicate: "Bu kayıt veya bekleyen istek zaten var.",
  files: "Eksik, tekrarlanan veya erişilemeyen sayfa var.",
  reason: "İşlem için gerekçe yaz.",
  invalid: "Girilen değerler uygun değil.",
  empty: "Başlık ve içerik gerekli.",
};
export const POST = post(async (v) => {
  const { user, verified, access, d, owner } = await gate();
  const op = z.string().max(32).parse(v.op);
  if (!verified || v.actor !== user.id || !allowed(access, op))
    throw Error("forbidden");
  const read =
    op === "session" ||
    op === "chapter" ||
    op === "approvalPages" ||
    (Object.hasOwn(sections, op) && v.read === true);
  if (!read && !Object.hasOwn(schemas, op)) throw Error("forbidden");
  const parsed = (read ? query : schemas[op]).safeParse(v);
  const log = async (reason: string, success = false) => {
    await d
      .from("admin_activity_logs")
      .insert({
        actor: user.id,
        role: owner ? "owner" : required[op],
        kind: required[op],
        action: op,
        success,
        reason,
        target: typeof v.id === "string" ? v.id.slice(0, 100) : null,
      })
      .throwOnError();
  };
  if (!parsed.success) {
    if (!read) await log("Geçersiz form");
    return {
      problem:
        "Alanları kontrol et. HTTPS bağlantısı kullan. Hatalı alan: " +
        parsed.error.issues[0].path.join("."),
    };
  }
  if (op === "teamRoster" && read) {
    if (!owner) throw Error("forbidden");
    const p=query.parse(v),search=normalizeUsername((p.search||"").trim().replace(/^@/,""));
    let q=d.from("moe_team_directory").select("id,username,founder,banned,suspended,included,hidden,featured,sort_order,team_roles,joined_at,duties");
    if(search) {
      if(!/^[a-z0-9_]{1,30}$/.test(search)) return {rows:[],stats:{}};
      q=q.ilike("username",search.replaceAll("_","\\_")+"%");
    } else q=q.eq("included",true);
    const result=await q.order("founder",{ascending:false}).order("sort_order").order("username").range((p.page||0)*15,(p.page||0)*15+15);
    if(result.error && ["PGRST205","42P01"].includes(result.error.code))return {problem:"Ekip yönetimi için veritabanı güncellemesi gerekiyor."};
    const rows=check(result);
    return {rows,stats:{}};
  }
  if(op==="teamSave"&&!read) {
    if(!owner) throw Error("forbidden");
    await limit("team-roster:"+user.id,45);
    const {id:target,...p}=schemas.teamSave.parse(v) as {id:string;included:boolean;hidden:boolean;featured:boolean;order:number;roles:string[]};
    const {error}=await d.rpc("moe_team_save",{a:user.id,t:target,p});
    if(error) {if(["PGRST202","42883","42P01"].includes(error.code))return {problem:"Ekip yönetimi için veritabanı güncellemesi gerekiyor."};await log("Ekip kaydedilemedi");if(error.message==="forbidden")throw Error("forbidden");return {problem:problems[error.message]||"Ekip kaydedilemedi."};}
    return {id:target};
  }
  if (op === "approvalPages") {
    if (!owner) throw Error("forbidden");
    const row = check(
      await d
        .from("admin_approval_requests")
        .select("snapshot,proposal")
        .eq("id", id.parse(v.id))
        .in("action", ["chapterEdit", "chapterDelete"])
        .single(),
    );
    const before: string[] = row.snapshot.files || [],
      after: string[] = row.proposal.files || [];
    const paths = Array.from(new Set([...before, ...after]));
    const images = new Map<string, string>();
    for (let i = 0; i < paths.length; i += 48) {
      const media = check(
        await d
          .from("media")
          .select("path,source_url")
          .in("path", paths.slice(i, i + 48)),
      );
      const sources = await resolveSources(media, (p) =>
        pageStorage.sign(p, 900),
      );
      media.forEach((m, j) => images.set(m.path, sources[j]));
    }
    return {
      before: before.map((x) => images.get(x)),
      after: after.map((x) => images.get(x)),
    };
  }
  if (!read) await limit("desk:" + user.id, 45);
  if (op === "deleteMember") {
    const p = schemas.deleteMember.parse(v) as {
      id: string;
      confirm: string;
      reason: string;
    };
    const target = check(
      await d
        .from("desk_access")
        .select("username,founder")
        .eq("id", p.id)
        .single(),
    );
    if (
      !owner ||
      target.founder ||
      target.username !== p.confirm ||
      p.id === user.id
    )
      throw Error("forbidden");
    const { error } = await d.auth.admin.deleteUser(p.id);
    await log(p.reason, !error);
    if (error) return { problem: "Hesap silinemedi." };
    return { id: p.id };
  }
  const handleSearch = typeof v.search === "string" ? normalizeUsername(v.search.trim().replace(/^@/,"")) : "";
  // Canonicalize username queries, but don't alter email, UUID or general
  // text queries when searching the other administrative sections.
  const payload = read && ["staff","lookup","users","history","mutes"].includes(op) && /^[a-z0-9_]{1,30}$/.test(handleSearch)
    ? { ...(parsed.data as Record<string,unknown>), search: handleSearch } : parsed.data;
  const { data, error } = await d.rpc(read ? "desk_read" : "desk_write", {
    a: user.id,
    [read ? "section" : "op"]: op,
    p: payload,
  });
  if (error) {
    if (!read) await log(problems[error.message] || "İşlem uygulanamadı");
    if (error.message === "forbidden") throw Error("forbidden");
    return {
      problem:
        problems[error.code === "23505" ? "duplicate" : error.message] ||
        "İşlem tamamlanamadı. Bilgileri kontrol et.",
    };
  }
  if (op === "chapter" && data.rows[0]) {
    const row = data.rows[0];
    const files: string[] = row.files || [];
    if (files.length) {
      const media = check(
        await d
          .from("pages")
          .select("path,media(source_url)")
          .eq("chapter", row.id)
          .order("position"),
      );
      row.sources = await resolveSources(
        media.map((x) => ({
          path: x.path,
          source_url: (x.media as unknown as { source_url: string | null })
            .source_url,
        })),
        (paths) => pageStorage.sign(paths, 900),
      );
    }
  }
  if (
    !read &&
    !data.pending &&
    ["decide", "chapterSave", "newsSave", "sanction", "lift"].includes(op)
  ) {
    invalidatePublic(
      publicTags.catalog,
      publicTags.chapters,
      publicTags.metrics,
      ...(data.book ? [publicTags.chapterBook(data.book)] : []),
    );
    if (op === "chapterSave" || op === "decide") await d.rpc("notify_chapters");
  }
  return data;
});
