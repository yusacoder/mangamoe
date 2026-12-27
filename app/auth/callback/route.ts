import { NextResponse } from "next/server";
import { active, session } from "@/lib/server";

export const dynamic = "force-dynamic";

/** Exchange the one-time PKCE code. Never accept a caller-provided return URL. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const failed = () =>
    NextResponse.redirect(new URL("/profil?auth=failed", url.origin), {
      headers: { "Cache-Control": "no-store" },
    });
  const code = url.searchParams.get("code");
  if (!active || !code || code.length > 2048) return failed();
  try {
    const auth = await session();
    const result = await auth.auth.exchangeCodeForSession(code);
    if (result.error) return failed();
    const {
      data: { user },
      error,
    } = await auth.auth.getUser();
    if (error || !user?.email_confirmed_at) {
      await auth.auth.signOut({ scope: "local" });
      return failed();
    }
    return NextResponse.redirect(new URL("/profil", url.origin), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return failed();
  }
}
