import { db } from "@/lib/server";
import { work } from "@/lib/content-engine/worker";
import { timingSafeEqual } from "node:crypto";
export const maxDuration = 120;
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const a = Buffer.from(req.headers.get("authorization") || ""),
    b = Buffer.from("Bearer " + secret);
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) {
    const token = req.headers.get("x-moe-tick");
    if (!token || !/^[a-f0-9-]{36}$/.test(token))
      return new Response(null, { status: 403 });
    const { data } = await db()
      .from("moe_ticks")
      .delete()
      .eq("token", token)
      .gt("expires", new Date().toISOString())
      .select("expires")
      .maybeSingle();
    if (!data) return new Response(null, { status: 403 });
  }
  await work();
  return new Response(null, { status: 204 });
}
