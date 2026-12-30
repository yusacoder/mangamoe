// External navigation only. No general purpose URL forwarding.
export function externalLinks(series: string, links: string[]) {
  let u: URL;
  try {
    u = new URL(series);
  } catch {
    return [];
  }
  const pattern: Record<string, RegExp> = {
    "toontaku.com": /^\/sitemap-series\/([\w-]+)\.xml$/,
    "monomanga.com.tr": /^\/manga\/([\w-]+)$/,
    "trmanga.com": /^\/webtoon\/([\w-]+)$/,
    "mangabul.com": /^\/manga\/([\w-]+)$/,
  };
  const slug = pattern[u.hostname]?.exec(u.pathname)?.[1];
  if (!slug || u.protocol !== "https:" || u.port || u.username || u.password)
    return [];
  const prefix =
    u.origin +
    (u.hostname === "toontaku.com"
      ? "/seri/" + slug + "/bolum/"
      : u.pathname + "/");
  const chapters = new Map<string, string>();
  for (const link of links) {
    if (!link.startsWith(prefix)) continue;
    const m = /^(?:bolum[-/])?(\d+(?:[.-]\d+)?)\/?$/.exec(
      link.slice(prefix.length),
    );
    if (m) chapters.set(m[1], link);
  }
  return [...chapters]
    .sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))
    .map(([label, url]) => ({ label, url }));
}
export function readerAddress(s: string) {
  return s.replace(
    /^https:\/\/toontaku\.com\/sitemap-series\/([\w-]+)\.xml$/,
    "https://toontaku.com/seri/$1",
  );
}
