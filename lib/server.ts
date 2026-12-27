import { resolveSources } from "./sources";
import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import {
  permissions,
  split,
  type Person,
  type State,
  type Fields,
  type Activity,
  type Panel,
} from "./model";
import { offlineState, offlinePanels } from "./stories";
import { createHmac } from "node:crypto";
const env = process.env;
const ref = env.MOE_PROJECT_REF,
  url = env.MOE_SUPABASE_URL || "",
  key = env.MOE_PUBLISHABLE_KEY || "",
  secret = env.MOE_SECRET_KEY || "";
export const active = !!(
  ref &&
  /^[a-z0-9]{20}$/.test(ref) &&
  url === "https://" + ref + ".supabase.co" &&
  key &&
  secret &&
  secret !== key
);
export function db() {
  if (!active) throw Error("offline");
  return createClient(url, secret, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
export async function session() {
  const jar = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (values) => {
        try {
          for (const v of values)
            jar.set(v.name, v.value, {
              ...v.options,
              sameSite: "lax",
              secure: process.env.NODE_ENV === "production",
            });
        } catch {
          /* Server component, refresh via browser client */
        }
      },
    },
  });
}
export function check<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error || r.data == null) throw Error("database");
  return r.data;
}
export async function ip() {
  const h = await headers();
  return (h.get("x-vercel-forwarded-for") || h.get("x-real-ip") || "local")
    .split(",")[0]
    .trim();
}
export function digest(s: string) {
  return createHmac("sha256", secret).update(s).digest("hex");
}
export async function limit(k: string, n = 40, seconds = 60) {
  if (
    !check(
      await db().rpc("allow_request", { k: digest(k), maximum: n, seconds }),
    )
  )
    throw Error("rate");
}
export const identity = cache(
  async (): Promise<{
    user?: Person;
    access: string[];
    owner: boolean;
    verified: boolean;
  }> => {
    const guest = { access: [], owner: false, verified: false };
    if (!active) return guest;
    const auth = await session(),
      {
        data: { user },
      } = await auth.auth.getUser();
    if (!user) return guest;
    const d = db(),
      p = check(
        await d
          .from("members")
          .select("id,username,role,profile,banned,created_at")
          .eq("id", user.id)
          .single(),
      ) as Person;
    if (p.banned) return guest;
    const owner =
      p.role === "Kurucu" &&
      !!user.email_confirmed_at &&
      !!(
        await d
          .from("foundation")
          .select("id")
          .eq("owner_id", p.id)
          .maybeSingle()
      ).data;
    const ips = split(env.MOE_FOUNDER_IPS);
    if (owner && ips.length && (!env.VERCEL || !ips.includes(await ip())))
      return guest;
    const access: string[] = owner
      ? [...permissions, "owner"]
      : p.role === "Üye"
        ? []
        : check(
            await d
              .from("roles")
              .select("permissions")
              .eq("name", p.role)
              .single(),
          ).permissions.filter((k: string) => permissions.includes(k));
    const verified =
      access.length > 0 &&
      (await auth.auth.mfa.getAuthenticatorAssuranceLevel()).data
        ?.currentLevel === "aal2";
    return { user: p, access, owner, verified };
  },
);
export async function gate(permission?: string) {
  const actor = await identity();
  if (
    !actor.user ||
    (permission && (!actor.verified || !actor.access.includes(permission)))
  )
    throw Error("forbidden");
  await limit(actor.user.id, 120);
  return { ...actor, user: actor.user, d: db() };
}
export async function guard(req: Request) {
  if (!active) throw Error("offline");
  if (
    req.headers.get("origin") !== new URL(req.url).origin ||
    !req.headers.get("content-type")?.startsWith("application/json") ||
    Number(req.headers.get("content-length")) > 200000
  )
    throw Error("forbidden");
  await limit("api" + (await ip()), 180);
}
export const settings = cache(async (): Promise<Fields> =>
  active ? check(await db().from("settings").select("data").single()).data : {},
);
export const content = cache(async () => {
  if (!active) return offlineState(env).items;
  return check(
    await db()
      .from("items")
      .select("*")
      .lte("publish_at", new Date().toISOString())
      .order("publish_at", { ascending: false })
      .limit(1000),
  ) as State["items"];
});
export async function loadState(
  page: string,
  id: string,
): Promise<State> {
  if (!active) return offlineState(env);
  const { user, access } = await identity(),
    d = db(),
    me = user?.id;
  const [items, cfg, chapters, metrics, profiles] = await Promise.all([
    content(),
    settings(),
    d
      .from("chapters")
      .select("id,book,num,title,volume,created_at")
      .lte("publish_at", new Date().toISOString())
      .order("num"),
    d.from("metrics").select("*"),
    [
      "profil",
      "ekip",
      "liderler",
      "manga",
      "oku",
      "haberler",
      "talepler",
      "yonetim",
    ].includes(page)
      ? d
          .from("members")
          .select("id,username,role,profile,created_at")
          .eq("banned", false)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const itemById = new Map(items.map((i) => [i.id, i])),
    trend: State["trend"] = {};
  for (const m of check(metrics)) {
    const i = itemById.get(m.id);
    if (i) {
      Object.assign(i, { views: m.views, stars: m.stars, fans: m.fans });
      trend[i.id] = [m.daily, m.weekly];
    }
  }
  const s: State = {
    items,
    settings: cfg,
    online: true,
    config: { url, key, google: env.MOE_GOOGLE_ENABLED === "true" },
    user,
    access,
    trend,
    chapters: check(chapters).filter((c) => itemById.has(c.book)),
    people: check(profiles).map((p) => ({
      ...p,
      profile: p.profile.private === "Evet" && p.id !== me ? {} : p.profile,
    })),
    alerts: [],
    actions: [],
    shelf: {},
    progress: [],
  };
  if (page === "liderler") {
    const points = check(await d.from("ranking").select("*"));
    for (const person of s.people) {
      const n = points.find((x) => x.member === person.id)?.points;
      if (
        n &&
        person.profile.private !== "Evet" &&
        profiles.data?.find((x) => x.id === person.id)?.profile?.private !==
          "Evet"
      )
        person.profile.points = String(n);
    }
  }
  if (me) {
    const [progress, shelf, alerts, mal, gifts] = await Promise.all([
      d
        .from("progress")
        .select("data")
        .eq("member", me)
        .order("updated_at", { ascending: false }),
      d.from("shelf").select("*").eq("member", me),
      d
        .from("alerts")
        .select("id,body,seen")
        .eq("member", me)
        .order("created_at", { ascending: false })
        .limit(80),
      page === "profil" && (!id || id === user?.username)
        ? d.from("mal").select("list").eq("member", me).maybeSingle()
        : Promise.resolve({ data: null }),
      d.from("gifts").select("item").eq("member", me),
    ]);
    s.progress = check(progress).map((x) => x.data);
    s.shelf = Object.fromEntries(
      check(shelf)
        .filter((x) => x.status)
        .map((x) => [x.book, x.status]),
    );
    s.alerts = check(alerts);
    s.mal = mal.data?.list;
    if (s.user)
      s.user.profile.owned = check(gifts)
        .map((x) => x.item)
        .join(",");
    // Private reading and activity statistics are never attached to a public
    // profile response for somebody else. Counts use database totals.
    if (page === "profil" && (!id || id === user?.username)) {
      const [baseStats, comments, reviews] = await Promise.all([
        d.rpc("profile_read_stats", { member_id: me }),
        d
          .from("chapter_comments")
          .select("id,chapter,body,spoiler,created_at", { count: "exact" })
          .eq("member", me)
          .eq("hidden", false)
          .eq("deleted", false)
          .order("created_at", { ascending: false })
          .limit(100),
        d
          .from("manga_reviews")
          .select("id,book,body,stars,created_at,updated_at", {
            count: "exact",
          })
          .eq("member", me)
          .eq("hidden", false)
          .order("updated_at", { ascending: false })
          .limit(100),
      ]);
      s.profileStats = {
        ...check(baseStats),
        comments: comments.count ?? 0,
        reviews: reviews.count ?? 0,
      };
      s.profileComments = check(comments);
      s.profileReviews = check(reviews);
    }
  }
  if (
    ["manga", "haberler", "oku", "talepler", "profil", "ekip"].includes(page)
  ) {
    const activity = check(
      await d
        .from("activity")
        .select("*")
        .in("kind", ["block", "follow", "vote", "like", "comment", "request"])
        .order("created_at", { ascending: false })
        .limit(1000),
    ) as Activity[];
    const blocked = new Set(
      activity
        .filter(
          (a) => a.kind === "block" && (a.member === me || a.subject === me),
        )
        .map((a) => (a.member === me ? a.subject : a.member)),
    );
    s.actions = activity
      .filter(
        (a) =>
          !blocked.has(a.member) &&
          (a.kind === "block"
            ? a.member === me
            : a.kind !== "comment" || (page === "haberler" && a.subject === id && itemById.get(id)?.kind === "haber")),
      )
      .map((a) => ({
        ...a,
        username: s.people.find((p) => p.id === a.member)?.username,
      }));
  }
  return s;
}
export async function panels(book: string, cid: string): Promise<Panel[]> {
  if (!active) return offlinePanels(env, book, cid);
  const { user } = await identity();
  if ((await settings()).members === "Evet" && !user) return [];
  const d = db(),
    now = new Date().toISOString();
  check(
    await d
      .from("chapters")
      .select("id")
      .eq("book", book)
      .eq("id", cid)
      .lte("publish_at", now)
      .single(),
  );
  check(
    await d
      .from("items")
      .select("id")
      .eq("id", book)
      .lte("publish_at", now)
      .single(),
  );
  const files = check(
    await d
      .from("pages")
      .select("path,media(width,height,source_url)")
      .eq("chapter", cid)
      .order("position"),
  );
  const { pageStorage } = await import("./storage");
  const entries = files.map((f) => ({
    path: f.path,
    ...(f.media as unknown as {
      width: number;
      height: number;
      source_url: string | null;
    }),
  }));
  const sources = await resolveSources(entries, (paths) =>
    pageStorage.sign(paths, 3600),
  );
  return entries.map(({ width, height }, i) => ({
    width,
    height,
    src: sources[i],
  }));
}
