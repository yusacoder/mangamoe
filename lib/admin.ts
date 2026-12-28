import {groupVotes} from "./requests";
import { check, gate } from "./server";
export async function adminData() {
  const { access, verified, d } = await gate();
  if (!verified || !access.length) return null;
  const out: Record<string, Record<string, unknown>[]> = {};
  const now = new Date().toISOString();
  const today =
    new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10) +
    "T00:00:00+03:00";
  const can = (permission: string) => access.includes(permission);
  const counts: {
    label: string;
    value: number | null;
    unit?: string;
    hint?: string;
  }[] = [];
  const count = async (
    label: string,
    table: string,
    filter?: (
      q: ReturnType<ReturnType<typeof d.from>["select"]>,
    ) => PromiseLike<{ error: unknown; count: number | null }>,
    hint?: string,
  ) => {
    try {
      const q = d.from(table).select("*", { count: "exact", head: true });
      const r = await (filter ? filter(q) : q);
      return { label, value: r.error ? null : r.count, hint };
    } catch {
      return { label, value: null, hint };
    }
  };
  const work: Promise<unknown>[] = [];
  for (const [table, permission] of Object.entries({
    roles: "owner",
    members: "moderasyon",
    media: "bolum",
    chapters: "bolum",
    audit: "kayit",
    pages: "bolum",
  })) {
    if (
      can(permission) ||
      (table === "members" && ["owner", "magaza", "bildirim"].some(can))
    )
      work.push(
        (async () => {
          let query = (
            table === "members"
              ? d.from(table).select("id,username,role,banned,created_at")
              : d.from(table).select("*")
          ).limit(1000);
          if (table !== "roles" && table !== "pages")
            query = query.order("created_at", { ascending: false });
          out[table] = check(await query);
        })(),
      );
  }
  const kinds = ["manga", "haber", "magaza"].filter(
    (k) => can(k) || (k === "manga" && can("bolum")),
  );
  if (kinds.length)
    work.push(
      (async () => {
        out.items = check(
          await d
            .from("items")
            .select("*")
            .in("kind", kinds)
            .order("created_at", { ascending: false })
            .limit(1000),
        );
      })(),
    );
  const activity = ["report", "comment", "request"]
    .filter(() => can("moderasyon"))
    .concat(can("basvuru") ? ["application"] : []);
  if (activity.length)
    work.push(
      (async () => {
        out.activity = check(
          await d
            .from("activity")
            .select("*")
            .in("kind", activity)
            .order("created_at", { ascending: false })
            .limit(1000),
        );
      })(),
    );
  if(can("moderasyon"))work.push((async()=>{
    const votes=check(await d.rpc("discussion_reactions",{post_kind:"request",post_subject:"talepler"}))
    const posts=check(await d.from("activity").select("id,body").eq("kind","request").eq("subject","talepler"))
    const count=new Map<string,number>()
    for(const a of groupVotes(posts,votes))count.set(a.subject,(count.get(a.subject)||0)+1)
    out.voteCounts=Array.from(count,([id,total])=>({id,total}))
  })())
  const counters: Promise<{
    label: string;
    value: number | null;
    hint?: string;
  }>[] = [];
  if (can("owner") || can("moderasyon")) {
    counters.push(
      count("Kayıtlı kullanıcılar", "members"),
      count(
        "Bugün kayıt olan",
        "members",
        (q) => q.gte("created_at", today),
        "Türkiye saati",
      ),
    );
  }
  if (can("manga") || can("bolum") || can("owner")) {
    counters.push(
      count("Toplam seri", "items", (q) => q.eq("kind", "manga")),
      count("Yayındaki seriler", "items", (q) =>
        q.eq("kind", "manga").lte("publish_at", now),
      ),
      count("Taslak seriler", "items", (q) =>
        q.eq("kind", "manga").is("publish_at", null),
      ),
      count("Toplam bölümler", "chapters"),
    );
  }
  if (can("moderasyon") || can("owner"))
    counters.push(
      count("Seri değerlendirmeleri", "manga_reviews"),
      count("Bölüm yorumları", "chapter_comments"),
      count("İnceleme bekleyen şikâyetler", "community_reports", (q) =>
        q.eq("resolved", false),
      ),
      count("Eski şikâyet kayıtları", "activity", (q) =>
        q.eq("kind", "report"),
      ),
    );
  if (can("haber"))
    counters.push(count("Haberler", "items", (q) => q.eq("kind", "haber")));
  await Promise.all(work);
  counts.push(...(await Promise.all(counters)));
  if (can("bolum")) {
    const mediaCount = await count("Kayıtlı medya", "media");
    counts.push(mediaCount);
    counts.push({
      label: "Kayıtlı bölüm medya boyutu",
      value:
        mediaCount.value === out.media?.length
          ? out.media.reduce((a, m) => a + (Number(m.bytes) || 0), 0)
          : null,
      unit: "bytes",
      hint: "Supabase üzerindeki kayıtlı bölüm dosyaları; genel kota değildir.",
    });
  }
  out.stats = counts;
  return out;
}
