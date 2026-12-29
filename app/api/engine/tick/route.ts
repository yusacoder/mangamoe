import { work } from "@/lib/content-engine/worker";
import { timingSafeEqual } from "node:crypto";
export const maxDuration = 120;
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const a = Buffer.from(req.headers.get("authorization") || ""),
    b = Buffer.from("Bearer " + secret);
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b))
    return new Response(null, { status: 403 });
  await work();
  return new Response(null, { status: 204 });
}
