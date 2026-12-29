import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { db, check, limit } from "@/lib/server";
import { readJson } from "@/lib/body";
import { chapter } from "@/lib/content-engine/catalog";
import { enqueue, work } from "@/lib/content-engine/worker";
import { after } from "next/server";
export const maxDuration = 120;
export async function POST(req: Request) {
  try {
    const source = z.uuid().parse(req.headers.get("x-source"));
    const key = z
      .string()
      .min(32)
      .parse(JSON.parse(process.env.MOE_PARTNER_KEYS || "{}")[source]);
    const stamp = z
      .string()
      .regex(/^\d{10}$/)
      .parse(req.headers.get("x-time"));
    if (Math.abs(Date.now() / 1000 - Number(stamp)) > 300) throw Error();
    const signature = Buffer.from(
      z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .parse(req.headers.get("x-signature")),
      "hex",
    );
    const body = await readJson(req);
    const expected = createHmac("sha256", key)
      .update(stamp + "." + JSON.stringify(body))
      .digest();
    if (!timingSafeEqual(signature, expected)) throw Error();
    await limit("partner:" + source, 20);
    const d = db(),
      series = z.string().min(1).max(300).parse(body.externalMangaId);
    check(
      await d
        .from("moe_sources")
        .select("id")
        .match({ id: source, publish: true, enabled: true })
        .single(),
    );
    const { book } = check(
      await d
        .from("moe_matches")
        .select("book")
        .match({ source, external: series, decision: "yes" })
        .single(),
    );
    const item = check(
      await d.from("items").select("data").eq("id", book).single(),
    );
    await enqueue(source, {
      ...chapter.parse(body),
      book,
      series,
      mal: item.data.mal_id,
    });
    after(work);
    return Response.json({ queued: true }, { status: 202 });
  } catch (e) {
    return new Response(null, {
      status: e instanceof Error && e.message === "rate" ? 429 : 403,
    });
  }
}
