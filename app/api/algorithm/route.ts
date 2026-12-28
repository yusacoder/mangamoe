import { z } from "zod";
import { requireExpectedMember } from "@/lib/expected-member";
import { post, slug } from "@/lib/http";
import {
  check,
  db,
  digest,
  identity,
  ip,
  limit,
  freshSettings,
  automatedCrawler,
} from "@/lib/server";
export const POST = post(async (v) => {
  const data = z
    .object({
      book: slug,
      chapter: z.uuid(),
      activeSeconds: z.number().int().min(0).max(45),
      seen: z.number().int().min(0).max(500),
      opened: z.boolean(),
      expectedMember: z.uuid().nullable().optional(),
    })
    .strict()
    .parse(v);
  if (await automatedCrawler()) return { ignored: true };
  const [{ user, owner }, cfg] = await Promise.all([
    identity(),
    freshSettings(),
  ]);
  requireExpectedMember(data.expectedMember, user?.id);
  if (
    (cfg.members === "Evet" && !user) ||
    (cfg.maintenance === "Evet" && !owner)
  )
    throw Error("forbidden");
  // Guest identities rotate daily; count guest reader-days rather than claim
  // deduplication of individuals across devices or across the month.
  const actor = digest(
    user
      ? "reader:" + user.id
      : "guest-reader:" +
          (await ip()) +
          ":" +
          new Date().toISOString().slice(0, 10),
  );
  await limit("algorithm:" + actor, 12, 60);
  check(
    await db().rpc("record_reading", {
      p_actor: actor,
      p_signed: !!user,
      p_book: data.book,
      p_chapter: data.chapter,
      p_seconds: data.activeSeconds,
      p_seen: data.seen,
      p_opened: data.opened,
    }),
  );
});
