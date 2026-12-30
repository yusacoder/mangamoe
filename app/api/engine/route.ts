import { after } from "next/server";
import { z } from "zod";
import { post, slug, str } from "@/lib/http";
import { gate, check } from "@/lib/server";
import { feedUrl, work } from "@/lib/content-engine/worker";
import { approvedUrl } from "@/lib/sources";
export const maxDuration = 120;
export const POST = post(async (v) => {
  const { d } = await gate("owner");
  const now = new Date().toISOString();
  let wake = false;
  switch (v.op) {
    case "links": {
      const { links } = check(
        await d
          .from("moe_matches")
          .select("links")
          .match({
            external: str.parse(v.external),
            source: z.uuid().parse(v.source),
            book: slug.parse(v.book),
          })
          .single(),
      );
      return links ?? [];
    }
    case "status":
      break;
    case "add": {
      const publish = v.publish === true;
      const url = feedUrl(str.parse(v.url)).href;
      const hosts = publish
        ? z
            .array(z.string().regex(/^[a-z0-9.-]+$/))
            .min(1)
            .max(12)
            .parse(v.hosts)
        : [];
      if (publish) {
        approvedUrl(url);
        hosts.forEach((h) => approvedUrl("https://" + h + "/"));
      }
      await d
        .from("moe_sources")
        .insert({ name: str.max(90).parse(v.name), url, publish, hosts })
        .throwOnError();
      wake = true;
      break;
    }
    case "scan": {
      let query = d
        .from("moe_sources")
        .update({ due: now })
        .eq("enabled", true);
      if (v.id) query = query.eq("id", z.uuid().parse(v.id));
      await query.throwOnError();
      wake = true;
      break;
    }
    case "toggle": {
      const enabled = z.boolean().parse(v.enabled);
      await d
        .from("moe_sources")
        .update({ enabled, due: now })
        .eq("id", z.uuid().parse(v.id))
        .throwOnError();
      wake = enabled;
      break;
    }
    case "cancel":
      await d
        .from("moe_jobs")
        .update({
          state: "cancelled",
          lease: null,
          payload: null,
          checkpoint: null,
        })
        .eq("id", z.uuid().parse(v.id))
        .in("state", ["waiting", "running"])
        .throwOnError();
      break;
    case "retry":
      await d
        .from("moe_jobs")
        .update({ state: "waiting", attempts: 0, due: now })
        .eq("id", z.uuid().parse(v.id))
        .eq("state", "error")
        .throwOnError();
      wake = true;
      break;
    case "refresh":
    case "decide": {
      const choice =
        v.op === "refresh" ? null : z.enum(["yes", "no"]).parse(v.decision);
      await d
        .rpc("moe_decide", {
          src: z.uuid().parse(v.source),
          ext: str.parse(v.external),
          target: slug.parse(v.book),
          choice,
        })
        .throwOnError();
      wake = choice !== "no";
      break;
    }
    default:
      throw Error();
  }
  if (wake) after(work);
  const [sources, matches, jobs, versions, editions, activeJobs, failedJobs] =
    await Promise.all([
      d
        .from("moe_sources")
        .select("id,name,url,enabled,publish,entries,checked,duration_ms")
        .order("name"),
      d
        .from("moe_matches")
        .select(
          "source,external,book,title,meta,score,reasons,decision,found,gaps,issue,available,checked",
        )
        .order("score", { ascending: false })
        .limit(500),
      d
        .from("moe_jobs")
        .select("id,source,task,state,result,attempts,updated,stage,book,due")
        .order("updated", { ascending: false })
        .limit(80),
      d.from("moe_versions").select("chapter", { head: true, count: "exact" }),
      d.from("moe_version_counts").select("*"),
      d
        .from("moe_jobs")
        .select("id", { head: true, count: "exact" })
        .in("state", ["waiting", "running"]),
      d
        .from("moe_jobs")
        .select("id", { head: true, count: "exact" })
        .eq("state", "error"),
    ]);
  if (versions.error || activeJobs.error || failedJobs.error) throw Error();
  return {
    sources: check(sources),
    matches: check(matches).map((m) => ({
      ...m,
      imported:
        check(editions).find(
          (v) =>
            v.source === m.source &&
            v.series === m.external &&
            v.book === m.book,
        )?.total ?? 0,
    })),
    activeJobs: activeJobs.count,
    failedJobs: failedJobs.count,
    jobs: check(jobs),
    versions: versions.count,
    scheduled: !!process.env.CRON_SECRET,
  };
});
