import { badges } from "./staff";
import {publicProfileLinks} from "./public-profile-links";
import {externalLinks} from "./content-engine/links";
import {groupVotes,unpack} from "./requests";
import { resolveSources } from "./sources";
import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { publicCache, publicTags } from "./public-cache";
import { malOAuthConfig } from "./mal-oauth";
import { supportEnabled } from "./support-toggle";
import {
  DEFAULT_ALGORITHM,
  parseAlgorithm,
  rankAlgorithm,
  personalizedRecommendations,
  type AlgorithmRow,
} from "./algorithm";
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
// A stateless service client is shared only on the server. This client never
// signs in as a user; cookie-bound sessions remain request-local.
function createServiceClient() {
  return createClient(url, secret, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
    },
  });
}
let serviceClient: ReturnType<typeof createServiceClient> | undefined;
export function db() {
  if (!active) throw Error("offline");
  return (serviceClient ??= createServiceClient());
}
/** Public client configuration only; never sends the service secret. */
export function publicReaderConfig(){return active?{url,key}:undefined;}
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
export async function automatedCrawler() {
  const agent = (await headers()).get("user-agent") || "";
  return /(?:bot\b|crawler|spider|slurp|bingpreview)/i.test(agent);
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
    accountNotice?: string;
    restrictions?: string[];
  }> => {
    const guest = { access: [], owner: false, verified: false };
    if (!active) return guest;
    const auth = await session(),
      {
        data: { user },
      } = await auth.auth.getUser();
    if (!user) return guest;
    const d = db(),
      record = check(
        await d
          .from("desk_access")
          .select("id,username,role,profile,banned,created_at,duties,limits,suspended")
          .eq("id", user.id)
          .single(),
      ) as Person & {limits?:string[]; suspended?:boolean};
    const {limits:restrictions=[],suspended,...p}=record;
    if (p.banned || suspended) {
      const {data}=await d.from("user_sanctions").select("kind,reason,ends")
        .eq("member",p.id).eq("kind",p.banned?"ban":"suspend").is("lifted",null)
        .order("ends",{ascending:false}).limit(1).maybeSingle();
      const until=data?.ends? " · Bitiş "+new Date(data.ends).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"})+" TSİ":"";
      return {...guest,accountNotice:(p.banned?"Hesabın yasaklandı.":"Hesabın geçici olarak askıya alındı.")+" "+(data?.reason||"")+until};
    }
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
      : (p.duties||[]).map(k=>"staff:"+k);
    const verified =
      access.length > 0 &&
      (await auth.auth.mfa.getAuthenticatorAssuranceLevel()).data
        ?.currentLevel === "aal2";
    return { user: p, access, owner, verified,restrictions };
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
// Mutation read-modify-write and reader security checks bypass shared cache.
export const freshSettings = cache(async (): Promise<Fields> =>
  active ? check(await db().from("settings").select("data").single()).data : {},
);
const cachedSettings = publicCache(
  "settings",
  ref || "",
  freshSettings,
  [publicTags.settings],
  30,
);
export const settings = cache(async (): Promise<Fields> =>
  active ? cachedSettings() : {},
);
const cachedCatalog = publicCache(
  "catalog",
  ref || "",
  async () =>
    check(
      await db()
        .from("items")
        .select("id,kind,data,author,created_at,publish_at")
        .lte("publish_at", new Date().toISOString())
        .order("publish_at", { ascending: false })
        .limit(1000),
    ) as State["items"],
  [publicTags.catalog],
  30,
);
export const content = cache(async () =>
  active ? cachedCatalog() : offlineState(env).items,
);
async function fetchChapters(book?: string) {
  let query = db()
    .from("chapters")
    .select("id,book,num,variant,title,volume,created_at")
    .lte("publish_at", new Date().toISOString())
    .order("num")
    .limit(1000);
  if (book) query = query.eq("book", book);
  return check(await query) as State["chapters"];
}
const cachedChapters = cache(publicCache(
  "chapters",
  ref || "",
  () => fetchChapters(),
  [publicTags.chapters],
  30,
));
const bookChapterCache = cache((book: string) =>
  publicCache(
    "chapters:" + book,
    ref || "",
    () => fetchChapters(book),
    [publicTags.chapterBook(book)],
    30,
  )());
// Public reader availability is metadata only; do not fetch reader images or bypass reader gates.
const publicExternalReaders = cache(async (book:string):Promise<NonNullable<State["externalReaders"]>> => {
  if(!active)return [];
  const {data}=await db().from("moe_matches").select("external,links,moe_sources!inner(name,enabled,publish)").eq("book",book).eq("decision","yes").eq("moe_sources.enabled",true).eq("moe_sources.publish",false).not("links","is",null);
  return (data||[]).map(m=>({name:(m.moe_sources as unknown as {name:string}).name,links:externalLinks(m.external,m.links)})).filter(x=>x.links.length);
});
export const publishedReaderAvailable = cache(async (book:string):Promise<boolean> => {
  if(!active)return offlineState(env).chapters.some(c=>c.book===book);
  const chapters=await cachedChapters();
  if(chapters.some(c=>c.book===book))return true;
  if(chapters.length>=1000&&(await bookChapterCache(book)).length>0)return true;
  // Only count an existing in-site reader, not arbitrary links to other sites.
  return (await publicExternalReaders(book)).some(r=>r.name==="Toontaku"&&r.links.length>0);
});
const cachedMetrics = publicCache(
  "metrics",
  ref || "",
  async () =>
    check(
      await db()
        .from("metrics")
        .select("id,views,stars,fans,daily,weekly")
        .limit(1000),
    ),
  [publicTags.metrics],
  60,
);
export async function algorithmData(cfg: Fields) {
  const config = parseAlgorithm(cfg.algorithm) || DEFAULT_ALGORITHM;
  return publicCache(
    "algorithm-ranking:" + JSON.stringify(config),
    ref || "",
    async () => {
      const rows = check(
        await db().rpc("algorithm_summary", {
          p_hours: config.trendHours,
          p_days: config.popularityDays,
        }),
      ) as AlgorithmRow[];
      return { settings: config, ...rankAlgorithm(rows, config) };
    },
    [publicTags.algorithm],
    300,
  )();
}
// Request-local memoization only: the public layout and its page share their
// authenticated inbox read, never a shared/persistent private-data cache.
const ownAlerts = cache(async (member: string): Promise<State["alerts"]> => {
  const d=db();
  const alerts: State["alerts"] = check(await d.from("alerts").select("id,body,seen,created_at,event,details").eq("member",member)
    .order("created_at",{ascending:false}).limit(80)).filter(a=>!a.details?.ends||Date.parse(a.details.ends)>Date.now()).map(a=>({...a,event:(/^social:(?:wave|wave-reply|intro|intro-accepted|restriction):[a-f0-9-]{36}$/.test(a.event||"")||a.event==="username-lowercase-20261230"||a.event?.startsWith("staff:")||a.event?.startsWith("announcement:")||a.event?.startsWith("request:")||/^chapter:[a-f0-9-]{36}:[a-z0-9-]+$/.test(a.event)||/^manga-(?:reply|mention):[a-z0-9-]{1,100}:[a-f0-9-]{36}:[a-f0-9-]{36}$/.test(a.event)||/^manga-like:[a-z0-9-]{1,100}:[a-f0-9-]{36}:[a-f0-9-]{36}:[a-f0-9-]{36}$/.test(a.event))?a.event:undefined}));
  const events=alerts.filter(a=>/^manga-(?:reply|mention|like):/.test(a.event||""));
  if(!events.length)return alerts;
  const ids=[...new Set(events.flatMap(a=>a.event!.split(":").slice(2,4)))];
  const {data:visible,error}=await d.from("manga_comment_list").select("id,member,book,parent,root,body,spoiler,deleted,chapter_id,external_label,page_id").in("id",ids);
  // Fail closed: if moderation or visibility cannot be checked, retain only
  // the generic notice, never an old comment excerpt.
  if(error||!visible)return alerts;
  const blocks=await d.from("activity").select("member,subject").eq("kind","block").or("member.eq."+member+",subject.eq."+member).limit(2000);
  if(blocks.error)return alerts;
  const blocked=new Set((blocks.data||[]).map(r=>r.member===member?r.subject:r.member));
  const entries=visible.filter(r=>!r.deleted&&!blocked.has(r.member));
  const parents=[...new Set(entries.flatMap(r=>r.parent?[r.parent]:[]))];
  const parentRows=parents.length?await d.from("manga_comment_list").select("id,member,book,deleted").in("id",parents):{data:[],error:null};
  if(parentRows.error)return alerts;
  const idsByAuthor=[...new Set(entries.map(r=>r.member))];
  const people=idsByAuthor.length?await d.from("members").select("id,profile").in("id",idsByAuthor).eq("banned",false):{data:[],error:null};
  if(people.error)return alerts;
  return alerts.map(a=>{
    if(!/^manga-(?:reply|mention|like):/.test(a.event||""))return a;
    const [kind,book,root,id]=a.event!.split(":");
    const entry=entries.find(x=>x.id===id&&x.book===book&&(x.root||x.id)===root);
    if(!entry||!visible.some(x=>x.id===root&&x.book===book))return a;
    if(kind==="manga-reply"&&!parentRows.data?.some(p=>p.id===entry.parent&&p.member===member&&p.book===book&&!p.deleted))return a;
    if(kind==="manga-like"&&entry.member!==member)return a;
    const path=entry.chapter_id?"/oku/"+book+"/"+entry.chapter_id:entry.external_label?"/paneller/"+book+"/"+entry.external_label:"/manga/"+book;
    const href=path+(entry.page_id?"?panel="+encodeURIComponent(entry.page_id):"")+"#yorum-"+(entry.root?root+"-"+id:id);
    const profile=people.data?.find(x=>x.id===entry.member)?.profile;
    return {...a,reply:{
      href,
      avatar:kind!=="manga-like"&&profile?.private!=="Evet"&&typeof profile?.avatar==="string"?profile.avatar:undefined,
      preview:kind==="manga-reply"?(entry.spoiler||entry.chapter_id||entry.external_label?"Spoiler olabilir":typeof entry.body==="string"?entry.body.slice(0,120):undefined):undefined
    }};
  });

});
export async function publicShellState() {
  const [cfg,actor] = await Promise.all([settings(), identity()]);
  return {
    settings: cfg,
    user: actor.user,
    access: actor.access,
    alerts: actor.user ? await ownAlerts(actor.user.id) : [],
    config: active ? {url,key} : undefined,
  };
}
/** Only the server can resolve a legacy username; history is not a public table. */
export async function resolveProfileUsername(name:string):Promise<string|null> {
  if(!active || name.length>100) return null;
  const result=await db().rpc("resolve_member_username",{p_name:name});
  if(result.error) throw Error("database");
  return typeof result.data === "string" ? result.data : null;
}
type DirectoryPerson=Person & {founder:boolean;joined_at:string|null;team_roles:string[];sort_order:number;featured:boolean};
async function directoryProfiles() {
 const d=db();
 const roster=await d.from("moe_team_directory").select("id,username,role,profile,created_at,duties,founder,joined_at,team_roles,sort_order,featured").eq("included",true).eq("hidden",false).eq("banned",false).eq("suspended",false).order("founder",{ascending:false}).order("sort_order").limit(1000).overrideTypes<DirectoryPerson[],{merge:false}>();
 if(!roster.error || !["PGRST205","42P01"].includes(roster.error.code))return roster;
 // Backward-compatible deployment before optional roster migration; only active staff and verified founder.
 const legacy=await d.from("desk_access").select("id,username,role,profile,created_at,duties,founder").eq("banned",false).eq("suspended",false).limit(1000);
 return {error:legacy.error,data:legacy.data?.filter(p=>p.founder||p.duties?.length).map(p=>({...p,joined_at:null,team_roles:p.duties||[],sort_order:0,featured:false})) as DirectoryPerson[]|undefined};
}
export async function loadState(
  page: string,
  id: string,
  chapterId = "",
): Promise<State> {
  if (!active) return offlineState(env);
  const d = db();
  const algorithmPromise =
    page === "" || page === "populer"
      ? settings()
          .then(algorithmData)
          .catch(() => null)
      : Promise.resolve(null);
  const [actor, catalog, cfg, chapters, metrics, profiles] = await Promise.all([
    identity(),
    content(),
    settings(),
    // The full chapter summaries are reused by the catalog and reader
    // (card first chapter / continue reading links); they contain no panel URL.
    page === "oku"
      ? Promise.resolve([] as State["chapters"])
      : cachedChapters(),
    cachedMetrics(),
    page === "ekip" ? directoryProfiles() : ["profil", "liderler", "talepler","haberler"].includes(page)
      ? d
          .from("desk_access")
          .select(page==="haberler"&&!id?"id,username,role,duties":"id,username,role,profile,created_at,duties")
          .eq("banned", false)
          .limit(1000).overrideTypes<State["people"],{merge:false}>()
      : Promise.resolve({ data: [], error: null }),
  ]);
  const { user, access } = actor,
    me = user?.id;
  // A direct profile link must work even when the member is outside the
  // existing capped people list; select just that public account explicitly.
  if(page === "profil" && id && /^[a-z0-9_]{3,30}$/.test(id) && profiles.data && !profiles.data.some(p => p.username === id)) {
    const target = await d.from("desk_access").select("id,username,role,profile,created_at,duties").eq("username",id).eq("banned",false).maybeSingle();
    if(target.error) throw Error("database");
    if(target.data) (profiles.data as State["people"]).push(target.data as State["people"][number]);
  }
  // Metrics decorate per-request copies, never shared cache objects.
  const items = catalog.map((item) => ({ ...item }));
  const itemById = new Map(items.map((i) => [i.id, i])),
    trend: State["trend"] = {};
  for (const m of metrics) {
    const i = itemById.get(m.id);
    if (i) {
      Object.assign(i, { views: m.views, stars: m.stars, fans: m.fans });
      trend[i.id] = [m.daily, m.weekly];
    }
  }
  const detailChapters =
    (page === "oku" || (page === "manga" && chapters.length >= 1000)) &&
    itemById.get(id)?.kind === "manga"
      ? await bookChapterCache(id)
      : null;
  const allChapters = detailChapters
    ? [...chapters.filter((c) => c.book !== id), ...detailChapters]
    : chapters;
  const s: State = {
    items,
    settings: { ...cfg, supportConfig: JSON.stringify({ enabled: supportEnabled(cfg.supportConfig) }) },
    online: true,
    config: { url, key, google: env.MOE_GOOGLE_ENABLED === "true", mal: !!malOAuthConfig(env) },
    user,
    access,
    accountNotice:page==="profil"&&!id?actor.accountNotice:undefined,
    canModerate: actor.verified && access.includes("moderasyon"),
    trend,
    chapters: allChapters.filter((c) => itemById.has(c.book)),
    people: check(profiles).map((p) => ({
      ...p,
      profile: !p.profile?{}:p.id === me && page !== "ekip"
        ? p.profile
        : p.profile.private === "Evet"
          ? {}
          : Object.fromEntries(["avatar", "banner", "bio", "social", "badge", "frame", "bannerItem"]
              .filter(k => typeof p.profile[k] === "string")
              .map(k => [k, k==="social"?publicProfileLinks(p.profile[k]):p.profile[k]])),
    })),
    alerts: [],
    actions: [],
    shelf: {},
    progress: [],
  };
  if(page==="ekip") {
    const roster = check(profiles) as DirectoryPerson[];
    const ids=roster.map(p=>p.id);
    const contributions:{book:string;editor:string}[]=[];
    for(let i=0;i<ids.length;i+=48) contributions.push(...check(await d.from("chapters").select("book,editor").in("editor",ids.slice(i,i+48)).lte("publish_at",new Date().toISOString()).limit(1000)));
    s.people=s.people.map(person=>{
      const p=roster.find(x=>x.id===person.id)!;
      const projects=[...new Set([...items.filter(x=>x.kind==="manga"&&x.author===p.id).map(x=>x.id),...contributions.filter(x=>x.editor===p.id&&itemById.get(x.book)?.kind==="manga").map(x=>x.book)])];
      return {id:person.id,username:person.username,role:p.founder?"Kurucu":p.role==="Kurucu"?"Üye":p.role,duties:person.duties,profile:person.profile,team:{roles:p.team_roles.flatMap(k=>badges[k]?[badges[k][0]]:[]),order:p.sort_order,featured:p.featured,joinedAt:p.joined_at||undefined,projects: p.profile?.private==="Evet"?[]:projects}};
    });
  }
  if(page==="manga"&&itemById.get(id)?.kind==="manga"){
    s.externalReaders=await publicExternalReaders(id);
  }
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
    const [progress, shelf, alerts, mal, gifts, cutoff, panelHistory] = await Promise.all([
      page === "oku" && chapterId
        ? d
            .from("progress")
            .select("data")
            .eq("member", me)
            .eq("chapter", chapterId)
        : page==="" ? d.rpc("moe_home_progress",{p_member:me}) : d
            .from("progress")
            .select("data")
            .eq("member", me)
            .order("updated_at", { ascending: false })
            .limit(page==="gecmis"?1000:300),
      page === "oku"
        ? Promise.resolve({ data: [], error: null })
        : d.from("shelf").select("book,status").eq("member", me),
      page === "oku" ? Promise.resolve([]) : ownAlerts(me),
      page === "profil" && (!id || id === user?.username)
        ? d.from("mal").select("list").eq("member", me).maybeSingle()
        : Promise.resolve({ data: null }),
      page === "profil" || page === "magaza"
        ? d.from("gifts").select("item").eq("member", me)
        : Promise.resolve({ data: [], error: null }),
      page==="oku"?d.from("reading_cutoff").select("deleted_at").eq("member",me).eq("book",id).maybeSingle():Promise.resolve({data:null,error:null}),
      ["manga","gecmis"].includes(page)?d.rpc("moe_panel_history",{p_member:me,p_book:page==="manga"?id:null}):Promise.resolve({data:[],error:null}),
    ]);
    if(cutoff.error) throw Error("database");
    s.progressCutoff=cutoff.data?.deleted_at||0;
    s.progress = [...check(progress),...check(panelHistory)].map((x: {data: State["progress"][number]}) => x.data).sort((a,b)=>b.time-a.time);
    s.shelf = Object.fromEntries(
      check(shelf)
        .filter((x) => x.status)
        .map((x) => [x.book, x.status]),
    );
    s.alerts = alerts;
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
          .from("manga_comment_list")
          .select("id,book,chapter_id,external_label,chapter_label,page_id,page_position,root,body,spoiler,created_at", { count: "exact" })
          .eq("member", me)
          .eq("hidden", false)
          .eq("deleted", false)
          .order("created_at", { ascending: false })
          .limit(100),
        d
          .from("manga_reviews")
          .select("id,book,stars,created_at,updated_at", {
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
      s.profileReviews = check(reviews).map(r=>({...r,body:null}));
    }
  }
  if (["talepler", "profil"].includes(page) || (page === "haberler" && !!id)) {
    // Do not serialize unrelated discussions, arbitrary toggle bodies, or the
    // entire public social graph into every profile/news/request response.
    const profileId = page === "profil" &&
      (id ? s.people.find((p) => p.username === id)?.id : me);
    const blockRows = me ? check(await d.from("activity")
      .select("id,member,kind,subject,created_at")
      .eq("kind", "block")
      .or("member.eq." + me + ",subject.eq." + me)
      .limit(1000)) : [];
    const blocked = new Set(blockRows.map(a => a.member === me ? a.subject : a.member));
    let activity: Activity[] = [];
    if (profileId) {
      activity = check(await d.from("activity")
        .select("id,member,kind,subject,created_at")
        .eq("kind","follow")
        .or("member.eq." + profileId + ",subject.eq." + profileId)
        .order("created_at", { ascending: false }).limit(1000))
        .map(a => ({ ...a, body: "" }));
      // Only the viewer's block state for the current profile reaches the UI.
      activity.push(...blockRows.filter(a => a.member === me && a.subject === profileId)
        .map(a => ({ ...a, body: "" })));
    } else if (page === "talepler" || (page === "haberler" && itemById.get(id)?.kind === "haber")) {
      const request = page === "talepler";
      const posts = check(await d.from("activity")
        .select("id,member,kind,subject,body,created_at,reply,pinned,spoiler")
        .eq("kind", request ? "request" : "comment").eq("hidden",false)
        .eq("subject", request ? "talepler" : id)
        .order("created_at", { ascending: false }).limit(1000)) as Activity[];
      const visible = posts.filter(a => !blocked.has(a.member));
      const postIds = new Set(visible.map(a=>a.id));
      const reactions = visible.length ? check(await d.rpc("discussion_reactions", {
        post_kind: request ? "request" : "comment",
        post_subject: request ? "talepler" : id,
      })).filter((a: Activity) => postIds.has(a.subject)).map((a: Activity)=>({...a,body:""})) : [];
      activity = request?[...visible.filter(p=>!unpack(p.body).merged),...groupVotes<Activity>(visible,reactions)]:[...visible,...reactions];
    }
    s.actions = activity.filter(a => !blocked.has(a.member)).map(a => ({
      ...a,
      username: s.people.find((p) => p.id === a.member)?.username,
    }));
  }
  if (page === "" || page === "populer") {
    const ranked = await algorithmPromise;
    if (!ranked) return s;
    const ids = new Set(
      items.filter((i) => i.kind === "manga").map((i) => i.id),
    );
    const popular = ranked.popular.filter((id) => ids.has(id));
    const ratings =
      me && page === "" && ranked.settings.personalized
        ? check(
            await d
              .from("manga_reviews")
              .select("book,stars")
              .eq("member", me)
              .eq("hidden", false)
              .limit(1000),
          )
        : [];
    s.algorithm = {
      popular,
      trend: ranked.trend.filter((id) => ids.has(id)),
      recommended: me
        ? personalizedRecommendations(
            items,
            popular,
            s.progress,
            s.shelf,
            ratings,
            ranked.settings.personalized,
          )
        : popular,
    };
  }
  return s;
}
export async function panels(
  book: string,
  cid: string,
  translation = "",
  teams: string[] = [],
): Promise<Panel[] | null> {
  if (!active) return offlinePanels(env, book, cid);
  const [{ user, owner }, cfg] = await Promise.all([
    identity(),
    freshSettings(),
  ]);
  if (
    (cfg.members === "Evet" && !user) ||
    (cfg.maintenance === "Evet" && !owner)
  )
    return [];
  const d = db(),
    now = new Date().toISOString();
  // Never trust cached publication summaries to authorize actual reader panels.
  const [chapter, item] = await Promise.all([
    d
      .from("chapters")
      .select("id")
      .eq("book", book)
      .eq("id", cid)
      .lte("publish_at", now)
      .maybeSingle(),
    d
      .from("items")
      .select("id")
      .eq("id", book)
      .lte("publish_at", now)
      .maybeSingle(),
  ]);
  if (chapter.error || item.error) throw Error("database");
  if (!chapter.data || !item.data) return null;
  const files = check(
    await d
      .from("pages")
      .select("path,media(width,height,source_url)")
      .eq("chapter", cid)
      .order("position"),
  );
  const { pageStorage } = await import("./storage");
  let entries = files.map((f) => ({
    path: f.path,
    ...(f.media as unknown as {
      width: number;
      height: number;
      source_url: string | null;
    }),
  }));
  // Only expose alternative translations while an engine edition is still the default.
  const versions = await d.from("moe_versions").select("paths,moe_sources(name)").eq("chapter",cid).order("source");
  const editions=(versions.data||[]).map(v=>({name:(v.moe_sources as unknown as {name:string}).name, paths:v.paths as string[]}));
  const main=editions.find(v=>v.paths.length===files.length && v.paths.every((p,i)=>p===files[i].path));
  if(main){
    teams.push(main.name,...editions.filter(v=>v!==main).map(v=>v.name));
    const choice=editions.find(v=>v.name===translation);
    if(choice && choice!==main){
      const list=check(await d.from("media").select("path,width,height,source_url").in("path",choice.paths));
      const byPath=new Map(list.map(m=>[m.path,m]));
      entries=choice.paths.map(p=>byPath.get(p)!);
      if(entries.some(e=>!e))return null;
    }
  }
  const sources = await resolveSources(entries, (paths) =>
    pageStorage.sign(paths, 3600),
  );
  const {readerPageIdentity}=await import("./reader-discussion-ticket");
  return entries.map(({ width, height, path }, i) => ({
    width,
    height,
    src: sources[i],
    discussion:readerPageIdentity({member:user?.id,book,kind:"native",ref:cid,path,position:i+1}),
  }));
}
