import { randomBytes, timingSafeEqual } from "node:crypto";

export function malOAuthConfig(env: Record<string, string | undefined>) {
  if (
    !env.MAL_CLIENT_ID?.trim() ||
    !env.MAL_CLIENT_SECRET?.trim() ||
    !env.MAL_CALLBACK
  )
    return null;
  try {
    const callback = new URL(env.MAL_CALLBACK);
    if (
      callback.protocol !== "https:" ||
      callback.pathname !== "/api/mal" ||
      callback.search ||
      callback.hash ||
      callback.username ||
      callback.password
    )
      return null;
    return {
      client: env.MAL_CLIENT_ID.trim(),
      secret: env.MAL_CLIENT_SECRET.trim(),
      callback: callback.href,
    };
  } catch {
    return null;
  }
}
export function newMalState(member: string) {
  const state = randomBytes(32).toString("hex");
  const verifier = randomBytes(48).toString("hex");
  return { state, verifier, cookie: [member, state, verifier].join(".") };
}
export function validateMalState(
  cookie: string,
  member: string,
  state: string | null,
) {
  const [owner, expected, verifier, extra] = cookie.split(".");
  if (
    extra !== undefined ||
    owner !== member ||
    !state ||
    !/^[a-f0-9]{64}$/.test(expected || "") ||
    !/^[a-f0-9]{64}$/.test(state) ||
    !/^[a-f0-9]{96}$/.test(verifier || "")
  )
    return null;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(state))
    ? verifier
    : null;
}
export function malError(status: number) {
  return status === 429
    ? "rate"
    : status === 401 || status === 403
      ? "permission"
      : status === 400
        ? "expired"
        : status === 404
          ? "missing"
          : "unavailable";
}
