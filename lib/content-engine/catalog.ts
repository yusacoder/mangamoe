import { z } from "zod";
import type { Item, Fields } from "../model.ts";
const word = z.string().trim().min(1).max(300);
export const chapter = z
  .object({
    externalChapterId: word,
    chapterNumber: word,
    chapterTitle: word.optional(),
    volume: word.default("1"),
    language: z.literal("tr"),
    publishedAt: z.iso.datetime({ offset: true }),
    pageCount: z.number().int().min(1).max(500),
    pages: z.array(z.string().max(3000)).min(1).max(500),
  })
  .refine(
    (c) =>
      c.pages.length === c.pageCount && new Set(c.pages).size === c.pageCount,
    "pages",
  );
export const manifest = z.object({
  series: z
    .array(
      z.object({
        externalMangaId: word,
        title: word,
        aliases: word.optional(),
        mal_id: z
          .string()
          .regex(/^[1-9]\d{0,9}$/)
          .optional(),
        format: word,
        year: word.optional(),
        writer: word.optional(),
        cover: z.url({ protocol: /^https$/ }).optional(),
        chapters: z.array(chapter).max(5000),
      }),
    )
    .max(5000),
});
export type Series = z.infer<typeof manifest>["series"][number];
export function normalize(s: string) {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ıİ]/gu, "i")
    .normalize("NFD")
    .replace(/([a-z])\p{M}+/gu, "$1")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/ manga$/, "")
    .replace(/\b(ii|iii|iv|vi|vii|viii|ix)$/g, (x) =>
      String(
        ["", "", "ii", "iii", "iv", "", "vi", "vii", "viii", "ix"].indexOf(x),
      ),
    );
}
function titles(d: Fields) {
  return [d.title, d.original, d.en, d.ja, ...(d.aliases || "").split(/[,;|]/)]
    .filter(Boolean)
    .map(normalize)
    .filter(Boolean);
}
export function indexBooks(books: Item[]) {
  const index = new Map<string, Item[]>();
  for (const book of books)
    for (const title of new Set(titles(book.data)))
      index.set(title, [...(index.get(title) || []), book]);
  return (series: Series) => {
    const { chapters, ...meta } = series;
    const candidates = new Set(titles(meta).flatMap((t) => index.get(t) || []));
    return [...candidates]
      .map(({ id, data: d }) => {
        const primary = [d.title, d.original, d.ja, d.en]
          .filter(Boolean)
          .some((t) => normalize(t) === normalize(series.title));
        const reasons = [primary ? "Başlık" : "Yalnız alternatif ad"];
        let score = 75;
        for (const [key, name, points] of [
          ["format", "Tür", 4],
          ["year", "Yıl", 5],
          ["writer", "Yazar", 10],
          ["mal_id", "MAL", 21],
        ] as const) {
          if (!meta[key] || !d[key]) continue;
          if (normalize(meta[key]) !== normalize(d[key])) return null;
          reasons.push(name);
          score += points;
        }
        return {
          book: id,
          external: series.externalMangaId,
          title: series.title,
          score: Math.min(100, score),
          reasons,
          found: chapters.length,
          meta,
        };
      })
      .filter((x) => x !== null)
      .map((x) => ({
        ...x,
        automatic:
          candidates.size === 1 &&
          x.score >= 98 &&
          x.reasons[0] === "Başlık" &&
          !!series.mal_id &&
          !!series.format,
      }));
  };
}
export function parseNumber(label: string) {
  const s = normalizeLabel(label);
  const m = s.match(
    /^(?:(?:cilt|volume) (\d+) )?(?:(?:bölüm|chapter|ch)\.? ?)?(\d{1,7})(?:[.,](\d{1,5}))?(?:\.? bölüm)?$/u,
  );
  if (!m) {
    if (
      /^(ekstra(?: bölüm)?|bonus(?: chapter)?|special(?: chapter)?|prologue|epilogue|one[- ]shot|omake|yan hikâye|sezon finali)$/u.test(
        s,
      )
    )
      return { key: s, order: s === "prologue" ? -1 : Infinity, volume: "" };
    throw Error("label");
  }
  return {
    key: String(+m[2]) + (m[3] ? "." + m[3] : ""),
    order: +m[2] + Number(m[3] || 0) / 100000,
    volume: m[1] || "",
  };
}
function normalizeLabel(s: string) {
  return s
    .normalize("NFKC")
    .toLocaleLowerCase("tr")
    .trim()
    .replace(/\s+/g, " ");
}
export function gaps(numbers: number[]) {
  const set = new Set(numbers.filter(Number.isInteger)),
    end = Math.min(10000, Math.max(0, ...set));
  return Array.from({ length: end }, (_, i) => i + 1).filter(
    (n) => !set.has(n),
  );
}
// Catalog feeds never grant permission to ingest pages. Only extract same-origin series URLs.
export function catalog(raw: string, base: string) {
  if (raw.trimStart().startsWith("{"))
    return manifest.parse(JSON.parse(raw)).series;
  const rows = new Map<string, Series>();
  const origin = new URL(base).origin;
  for (const m of raw.matchAll(
    /<(?:loc|link)>\s*([^<\s]+)\s*<\/(?:loc|link)>|<a\s[^<>]*?\bhref=["']([^"']+)["']/gi,
  )) {
    let u: URL;
    try {
      u = new URL(m[1] || m[2], base);
    } catch {
      continue;
    }
    if (u.origin !== origin || u.username || u.password) continue;
    const p = u.pathname.match(
      /^\/(manga|seri|webtoon|manhwa|manhua|sitemap-series)\/([\p{L}\d_-]{2,250})(?:\.xml)?\/?$/u,
    );
    if (!p) continue;
    const externalMangaId = origin + u.pathname;
    rows.set(externalMangaId, {
      externalMangaId,
      title: p[2].replace(/-/g, " "),
      format: "",
      chapters: [],
    });
  }
  if (!rows.size) throw Error("catalog");
  return [...rows.values()];
}
export function chapterLinks(raw: string, base: string) {
  const links = new Set<string>(),
    u = new URL(base);
  const prefix =
    u.pathname.replace("/sitemap-series/", "/seri/").replace(/\.xml$/, "") +
    "/";
  if (u.hostname === "monomanga.com.tr") {
    for (const m of raw.matchAll(/"slug":"(bolum-\d+(?:[.-]\d+)?)"/g))
      links.add(u.origin + prefix + m[1]);
  }
  for (const m of raw.matchAll(
    /<loc>\s*([^<\s]+)\s*<\/loc>|<a\s[^<>]*?\bhref=["']([^"']+)["']/gi,
  )) {
    try {
      const target = new URL(m[1] || m[2], base);
      if (
        target.origin === u.origin &&
        target.pathname.startsWith(prefix) &&
        /^(?:bolum[-/])?\d+(?:[.-]\d+)?\/?$/.test(
          target.pathname.slice(prefix.length),
        )
      )
        links.add(target.origin + target.pathname);
    } catch {
      continue;
    }
  }
  return [...links];
}
