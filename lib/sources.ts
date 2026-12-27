export function approvedUrl(input: string) {
  const u = new URL(input);
  const allowed = (process.env.MOE_IMPORT_HOSTS || "")
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  if (
    u.protocol !== "https:" ||
    u.port ||
    u.username ||
    u.password ||
    !allowed.includes(u.hostname)
  )
    throw Error("host");
  u.hash = "";
  if (u.href.length > 3000) throw Error("url");
  return u.href;
}
type Source = { path: string; source_url?: string | null };
export async function resolveSources(
  files: Source[],
  sign: (paths: string[]) => Promise<string[]>,
) {
  const privatePaths = files.filter((f) => !f.source_url).map((f) => f.path);
  const links = privatePaths.length ? await sign(privatePaths) : [];
  if (privatePaths.length !== links.length) throw Error("media");
  let i = 0;
  return files.map((f) =>
    f.source_url ? approvedUrl(f.source_url) : links[i++],
  );
}
