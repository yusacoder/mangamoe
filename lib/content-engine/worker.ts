import "server-only";
import { externalLinks } from "./links";
import { createHash } from "node:crypto";
import { check, db } from "../server";
import { download, remote, validate } from "../validate";
import { approvedUrl } from "../sources";
import { publicTags, invalidatePublic } from "../public-cache";
import {
  catalog,
  chapterLinks,
  chapter,
  parseNumber,
  indexBooks,
  gaps,
  type Series,
} from "./catalog";

type Source = {
  id: string;
  url: string;
  publish: boolean;
  enabled: boolean;
  hosts: string[];
  fallback?: string;
  baseline: string | null;
};
type Payload = Series["chapters"][number] & {
  book: string;
  series: string;
  mal: string;
  number: string;
};
type Job = {
  id: string;
  source: string;
  lease: string;
  task: string;
  attempts: number;
  payload: Payload;
  checkpoint:
    | {
        path: string;
        url: string;
        digest: string;
        width: number;
        height: number;
      }[]
    | null;
};
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const publicHosts = [
  "mangabul.com",
  "monomanga.com.tr",
  "trmanga.com",
  "toontaku.com",
];
export function feedUrl(s: string) {
  const u = new URL(s);
  if (!publicHosts.includes(u.hostname)) approvedUrl(s);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    u.hash ||
    u.search
  )
    throw Error("host");
  return u;
}
async function read(url: string) {
  return (await download(feedUrl(url), false)).toString("utf8");
}
export async function enqueue(
  source: string,
  payload: Omit<Payload, "number">,
) {
  const parsed = parseNumber(payload.chapterNumber);
  const r = await db()
    .from("moe_jobs")
    .insert({
      source,
      stage: "import",
      book: payload.book,
      task: hash(JSON.stringify([payload.series, payload.externalChapterId])),
      payload: {
        ...payload,
        volume: parsed.volume || payload.volume,
        number: parsed.key,
      },
    });
  if (r.error && r.error.code !== "23505") throw Error("database");
}
function failure(e: unknown) {
  const msg = e instanceof Error ? e.message : "database";
  const code = (e as { code?: string })?.code || "";
  if (/^(ENOTFOUND|EAI_AGAIN|ENODATA)$/.test(code)) return "dns";
  if (/^(CERT|ERR_TLS)/.test(code)) return "tls";
  if (/^(ETIMEDOUT|ABORT_ERR)$/.test(code)) return "timeout";
  if (code === "23505") return "conflict";
  if (/^\d{5}$/.test(code)) return "database-" + code;
  if (e instanceof Error && e.name === "ZodError") return "manifest";
  return /^(http-\d{3}|pages|host|ip|size|mime|format|inactive|duplicate|catalog|database|label|empty|match|protected|manifest|timeout|cancelled)$/.test(
    msg,
  )
    ? msg
    : "validation";
}
async function heartbeat(j: Job) {
  check(
    await db()
      .from("moe_jobs")
      .update({
        due: new Date(Date.now() + 120000).toISOString(),
        updated: new Date().toISOString(),
      })
      .match({ id: j.id, state: "running", lease: j.lease })
      .select("id")
      .single(),
  );
}
async function details(s: Source, external: string, book: string) {
  const where = { source: s.id, external, book },
    d = db();
  if (new URL(external).origin !== new URL(s.url).origin) throw Error("host");
  try {
    const raw = await read(external);
    const links = externalLinks(
      external,
      chapterLinks(raw.replaceAll('\\"', '"'), external),
    );
    if (!links.length) throw Error("empty");
    await d
      .from("moe_matches")
      .update({
        found: links.length,
        links: links.map((l) => l.url),
        issue: null,
        gaps: gaps(links.map((l) => Number(l.label))),
        checked: new Date().toISOString(),
      })
      .match(where)
      .throwOnError();
    return links.length + " harici bölüm";
  } catch (e) {
    await d
      .from("moe_matches")
      .update({ issue: failure(e) })
      .match(where)
      .throwOnError();
    throw e;
  }
}
async function discover(s: Source, j: Job) {
  const start = Date.now(),
    d = db(),
    target = j.task.startsWith("series:") ? j.payload : null;
  if (target && !s.publish) return details(s, target.series, target.book);
  let rows: Series[];
  try {
    rows = catalog(await read(s.url), s.url);
  } catch (e) {
    if (!s.fallback || s.publish || String(e).match(/http-40[13]|http-429/))
      throw e;
    rows = catalog(await read(s.fallback), s.fallback);
  }
  const books = [];
  for (let i = 0; ; i += 500) {
    const batch = check(
      await d
        .from("items")
        .select("id,kind,data")
        .eq("kind", "manga")
        .order("id")
        .range(i, i + 499),
    );
    books.push(...batch.filter((b) => b.data.autoResearch !== "no"));
    if (batch.length < 500) break;
  }
  const match = indexBooks(books),
    byId = new Map(rows.map((r) => [r.externalMangaId, r]));
  if (byId.size !== rows.length) throw Error("duplicate");
  const hits = rows
    .flatMap(match)
    .filter(
      (h) =>
        !target || (target.series === h.external && target.book === h.book),
    );
  if (target && !hits.length) throw Error("match");
  let queued = 0;
  for (let i = 0; i < hits.length; i += 100) {
    await heartbeat(j);
    const batch = hits
      .slice(i, i + 100)
      .map((h) => ({
        ...h,
        found: h.found || null,
        source: s.id,
        available: s.publish ? h.found : 0,
        checked: new Date().toISOString(),
      }));
    const matches = check(
      await d
        .from("moe_matches")
        .upsert(
          batch.map(({ found, ...rest }) =>
            s.publish ? { ...rest, found } : rest,
          ),
          { onConflict: "source,external,book", defaultToNull: false },
        )
        .select("external,book,decision,automatic,links"),
    );
    for (const hit of matches) {
      if (hit.decision === "no") continue;
      const series = byId.get(hit.external)!;
      if (!s.publish) {
        if (
          ![
            "toontaku.com",
            "trmanga.com",
            "monomanga.com.tr",
            "mangabul.com",
          ].includes(new URL(s.url).hostname)
        )
          continue;
        if (!hit.links?.length || hit.decision === "yes") {
          await d
            .rpc("moe_decide", {
              src: s.id,
              ext: hit.external,
              target: hit.book,
              choice: null,
            })
            .throwOnError();
        }
        continue;
      }
      if (!hit.decision && !hit.automatic) continue;
      const book = books.find((b) => b.id === hit.book)!;
      if (!series.chapters.length) throw Error("manifest");
      const previous = check(
        await d
          .from("moe_versions")
          .select("external")
          .eq("source", s.id)
          .eq("series", hit.external)
          .gt("checked", new Date(Date.now() - 86400000).toISOString()),
      );
      const recent = new Set(previous.map((v) => v.external));
      for (const c of series.chapters) {
        if (
          recent.has(c.externalChapterId) ||
          Date.parse(c.publishedAt) > Date.now()
        )
          continue;
        if (queued % 20 === 0) await heartbeat(j);
        await enqueue(s.id, {
          ...c,
          mal: book.data.mal_id,
          book: hit.book,
          series: hit.external,
        });
        queued++;
      }
    }
  }
  if (!target) {
    const now = new Date().toISOString();
    await d
      .from("moe_sources")
      .update({
        entries: rows.length,
        checked: now,
        duration_ms: Date.now() - start,
        baseline: s.baseline || now,
      })
      .eq("id", s.id)
      .throwOnError();
  }
  return hits.length + " aday · " + queued + " aktarım talebi";
}
async function publish(s: Source, j: Job, start: number) {
  if (!s.publish) throw Error("inactive");
  const p = chapter.parse(j.payload),
    images = j.checkpoint ?? [],
    seen = new Set(images.map((i) => i.digest));
  for (let pos = images.length; pos < p.pages.length; pos += 2) {
    if (Date.now() - start > 65000) {
      await db()
        .from("moe_jobs")
        .update({
          checkpoint: images,
          state: "waiting",
          attempts: 0,
          lease: null,
          due: new Date().toISOString(),
        })
        .match({ id: j.id, lease: j.lease })
        .throwOnError();
      return null;
    }
    if (pos % 10 === 0) await heartbeat(j);
    const batch = await Promise.all(
      p.pages.slice(pos, pos + 2).map(async (raw) => {
        const url = approvedUrl(raw);
        if (
          !s.hosts.includes(new URL(url).hostname) ||
          /[?&](expires|signature|token|x-amz-signature)=/i.test(url)
        )
          throw Error("host");
        const { hash: digest, info } = await validate(await remote(url));
        if (seen.has(digest) || info.width < 160 || info.height < 100)
          throw Error("pages");
        seen.add(digest);
        return {
          path: "link:" + hash(url),
          digest,
          url,
          width: info.width,
          height: info.height,
        };
      }),
    );
    images.push(...batch);
  }
  const result = check(
    await db().rpc("moe_release", { job: j.id, token: j.lease, images }),
  );
  if (result === "protected") throw Error("protected");
  invalidatePublic(
    publicTags.chapters,
    publicTags.chapterBook(j.payload.book),
    publicTags.metrics,
  );
  return String(result);
}
async function lane() {
  const d = db(),
    start = Date.now();
  for (let n = 0; n < 8 && Date.now() - start < 35000; n++) {
    const j = check(await d.rpc("moe_claim"))[0] as Job | undefined;
    if (!j) break;
    let patch;
    try {
      const s = check(
        await d
          .from("moe_sources")
          .select("*")
          .eq("id", j.source)
          .eq("enabled", true)
          .single(),
      );
      const result =
        j.task === "catalog" || j.task.startsWith("series:")
          ? await discover(s, j)
          : await publish(s, j, start);
      if (result === null) break;
      patch = { result, state: "done", payload: null, checkpoint: null };
    } catch (e) {
      const result = failure(e);
      const retry =
        j.attempts < 7 &&
        !/^(http-40[134]|empty|match|protected|manifest|conflict|host|ip|inactive|duplicate|size|format|pages|mime|label)$/.test(
          result,
        );
      patch = {
        state: retry ? "waiting" : "error",
        result,
        due: new Date(
          Date.now() +
            ([30, 120, 600, 1800, 7200, 21600][j.attempts - 1] || 0) * 1000,
        ).toISOString(),
      };
    }
    await d
      .from("moe_jobs")
      .update({ ...patch, lease: null, updated: new Date().toISOString() })
      .match({ id: j.id, lease: j.lease })
      .throwOnError();
  }
}

export async function work() {
  const lanes = await Promise.allSettled([lane(), lane(), lane()]);
  for (const l of lanes) if (l.status === "rejected") throw l.reason;
}
