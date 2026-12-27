import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
const counts = new Map<string, { until: number; hits: number }>();
export function proxy(request: NextRequest) {
  const ip =
    request.headers.get("x-vercel-forwarded-for")?.split(",")[0] ||
    request.headers.get("x-real-ip");
  if (ip && process.env.VERCEL) {
    const now = Date.now(),
      prev = counts.get(ip);
    if (!prev || prev.until < now)
      counts.set(ip, { until: now + 60000, hits: 1 });
    else if (++prev.hits > 300)
      return new NextResponse("Lütfen kısa bir süre bekle.", {
        status: 429,
        headers: { "Retry-After": "60" },
      });
    if (counts.size > 5000) counts.delete(counts.keys().next().value!);
  }
  const nonce = randomBytes(18).toString("base64");
  const csp =
    "default-src 'self'; script-src 'self' 'nonce-" +
    nonce +
    "' 'strict-dynamic'" +
    (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "") +
    "; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; img-src 'self' data: blob: https:; connect-src 'self' https://*.supabase.co wss://*.supabase.co; worker-src 'self' blob:";
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\..*).*)"],
};
