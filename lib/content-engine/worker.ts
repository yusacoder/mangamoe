import "server-only";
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
  if (
    !/^\d{1,7}(\.\d{1,2})?$/.test(parsed.key) ||
    Number(parsed.key).toString() !== parsed.key
  )
    throw Error("label");
  const r = await db()
    .from("moe_jobs")
    .insert({
      source,
      task: hash(JSON.stringify([payload.series, payload.externalChapterId])),
      payload: {
        ...payload,
        volume: parsed.volume || payload.volume,
        number: parsed.key,
      },
    });
  if (r.error && r.error.code !== "23505") throw Error("database");
}
async function discover(s: Source) {
  const start = Date.now(),
    d = db();
  let rows: Series[];
  try {
    rows = catalog(await read(s.url), s.url);
  } catch (e) {
    if (!s.fallback || s.publish || String(e).match(/http-40[13]|http-429/))
      throw e;
    rows = catalog(await read(s.fallback), s.fallback);
  }
  const books = check(
    await d.from("items").select("id,kind,data").eq("kind", "manga"),
  ).filter((b) => b.data.autoResearch !== "no");
  const match = indexBooks(books),
    byId = new Map(rows.map((r) => [r.externalMangaId, r]));
  if (byId.size !== rows.length) throw Error("duplicate");
  const hits = rows.flatMap(match);
  for (const hit of hits) {
    const series = byId.get(hit.external)!;
    let links: string[] | undefined;
    if (
      !s.publish &&
      ["monomanga.com.tr", "toontaku.com"].includes(new URL(s.url).hostname) &&
      hit.external.startsWith(new URL(s.url).origin + "/")
    ) {
      try {
        links = chapterLinks(await read(hit.external), hit.external);
      } catch {
        links = undefined;
      }
    }
    const nums = (links || []).map((l) => Number(l.split(/[-/]/).at(-1)));
    const { decision } = check(
      await d
        .from("moe_matches")
        .upsert(
          {
            ...hit,
            source: s.id,
            checked: new Date().toISOString(),
            found: links?.length ?? (series.chapters.length || null),
            links,
            gaps: gaps(nums),
          },
          { onConflict: "source,external,book", defaultToNull: false },
        )
        .select("decision")
        .single(),
    );
    if (!s.publish || decision === "no" || (!decision && !hit.automatic))
      continue;
    const book = books.find((b) => b.id === hit.book)!;
    const previous = check(
      await d
        .from("moe_versions")
        .select("external,checked")
        .eq("source", s.id)
        .gt("checked", new Date(Date.now() - 86400000).toISOString()),
    );
    const recent = new Set(previous.map((v) => v.external));
    for (const c of series.chapters) {
      if (
        recent.has(c.externalChapterId) ||
        Date.parse(c.publishedAt) > Date.now()
      )
        continue;
      try {
        await enqueue(s.id, {
          ...c,
          mal: book.data.mal_id,
          book: hit.book,
          series: hit.external,
        });
      } catch (e) {
        if (String(e) !== "Error: label") throw e;
        await d
          .from("moe_jobs")
          .insert({
            source: s.id,
            task: hash(c.externalChapterId),
            state: "error",
            result: "label",
            payload: c,
          })
          .throwOnError();
      }
    }
  }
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
  return hits.length + " aday";
}
async function publish(s: Source, j: Job, start: number) {
  if (!s.publish) throw Error("inactive");
  const p = chapter.parse(j.payload),
    images = j.checkpoint ?? [],
    seen = new Set(images.map((i) => i.digest));
  for (const raw of p.pages.slice(images.length)) {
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
    images.push({
      path: "link:" + hash(url),
      digest,
      url,
      width: info.width,
      height: info.height,
    });
  }
  const result = check(
    await db().rpc("moe_release", { job: j.id, token: j.lease, images }),
  );
  invalidatePublic(
    publicTags.chapters,
    publicTags.chapterBook(j.payload.book),
    publicTags.metrics,
  );
  return String(result);
}
export async function work() {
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
        j.task === "catalog" ? await discover(s) : await publish(s, j, start);
      if (result === null) break;
      patch = { result, state: "done", payload: null, checkpoint: null };
    } catch (e) {
      const reason = e instanceof Error ? e.message : "database";
      const result =
        /^(http-\d{3}|pages|host|ip|size|mime|format|inactive|duplicate|catalog|database|label)$/.test(
          reason,
        )
          ? reason
          : "validation";
      const retry =
        j.attempts < 7 &&
        !/^(http-40[13]|host|ip|inactive|duplicate|size|format|pages|mime|label)$/.test(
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
