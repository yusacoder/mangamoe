import { z } from "zod";
import type { Item, Progress } from "./model";
const weightKeys = [
  "readers",
  "complete",
  "seconds",
  "favorite",
  "views",
  "community",
] as const;
const weightsSchema = z
  .object(
    Object.fromEntries(
      weightKeys.map((k) => [k, z.number().finite().min(0).max(100)]),
    ) as Record<(typeof weightKeys)[number], z.ZodNumber>,
  )
  .strict()
  .refine((v) => Object.values(v).some((x) => x > 0));
const settingsSchema = z
  .object({
    weights: weightsSchema,
    trendHours: z.union([z.literal(24), z.literal(48)]),
    popularityDays: z.number().int().min(7).max(30),
    personalized: z.boolean(),
  })
  .strict();
export type AlgorithmSettings = z.infer<typeof settingsSchema>;
export const DEFAULT_ALGORITHM: AlgorithmSettings = {
  weights: {
    readers: 30,
    complete: 25,
    seconds: 20,
    favorite: 10,
    views: 10,
    community: 5,
  },
  trendHours: 48,
  popularityDays: 30,
  personalized: true,
};
export function parseAlgorithm(raw?: string): AlgorithmSettings | null {
  try {
    return settingsSchema.parse(JSON.parse(raw || ""));
  } catch {
    return null;
  }
}
export type AlgorithmStats = {
  readers: number;
  guestReaderDays: number;
  opened: number;
  completed: number;
  seconds: number;
  favorites: number;
  views: number;
  community: number;
  newReaders: number;
};
export type AlgorithmRow = {
  book: string;
  popular: AlgorithmStats;
  recent: AlgorithmStats;
  previous: AlgorithmStats;
};
export type AlgorithmResult = {
  trend: string[];
  popular: string[];
  recommended: string[];
};
export function rankAlgorithm(rows: AlgorithmRow[], cfg: AlgorithmSettings) {
  const number = (x: unknown) =>
    typeof x === "number" && Number.isFinite(x) ? Math.max(0, x) : 0;
  const values = (m: AlgorithmStats) => ({
    readers: number(m.readers) + number(m.guestReaderDays),
    complete: number(m.completed),
    seconds: number(m.seconds),
    favorite: number(m.favorites),
    views: number(m.views),
    community: number(m.community),
  });
  const scored = (entries: AlgorithmStats[]) => {
    const raw = entries.map(values);
    const maximum = Object.fromEntries(
      weightKeys.map((k) => [k, Math.max(0, ...raw.map((x) => x[k]))]),
    );
    const sum = Object.values(cfg.weights).reduce((a, b) => a + b, 0);
    return raw.map(
      (x) =>
        weightKeys.reduce(
          (n, k) =>
            n +
            cfg.weights[k] *
              (maximum[k] > 0 ? Math.log1p(x[k]) / Math.log1p(maximum[k]) : 0),
          0,
        ) / sum,
    );
  };
  const p = scored(rows.map((x) => x.popular));
  const all = scored([
    ...rows.map((x) => x.recent),
    ...rows.map((x) => x.previous),
  ]);
  const engaged = (x: AlgorithmStats) =>
    x.seconds > 0 || x.completed > 0 || x.favorites > 0 || x.community > 0;
  // Detail clicks alone are weak evidence (including previous QA traffic);
  // don't create a popularity/trend ranking without a stronger interaction.
  const popular = rows
    .map((x, i) => ({ id: x.book, score: engaged(x.popular) ? p[i] : 0 }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .map((x) => x.id);
  const trend = rows
    .map((x, i) => {
      const recent = all[i],
        old = all[i + rows.length];
      // Increase vs preceding equal window; normalize log-scaled activity and
      // reward a small/new book without letting idle historical popularity win.
      const growth = Math.max(0, recent - old);
      const novelty =
        x.recent.newReaders / (1 + x.recent.readers + x.recent.guestReaderDays);
      return {
        id: x.book,
        score:
          recent > 0 && engaged(x.recent)
            ? recent * 0.55 + growth * 0.35 + Math.min(1, novelty) * 0.1
            : 0,
      };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .map((x) => x.id);
  return {
    trend,
    popular,
    stats: Object.fromEntries(rows.map((x) => [x.book, x.popular])),
  };
}
export function personalizedRecommendations(
  items: Item[],
  popular: string[],
  progress: Progress[],
  shelf: Record<string, string>,
  ratings: { book: string; stars: number }[],
  enabled: boolean,
): string[] {
  const manga = items.filter((x) => x.kind === "manga");
  const eligible = manga.filter((x) => shelf[x.id] !== "Tamamladım");
  const allowed = new Set(eligible.map((x) => x.id));
  const fallback = popular.filter((id) => allowed.has(id));
  if (!enabled) return fallback;
  const known = new Map(manga.map((x) => [x.id, x]));
  const interest = new Map<string, number>(),
    signals = new Map<string, number>();
  const add = (id: string, v: number) =>
    signals.set(id, (signals.get(id) || 0) + v);
  for (const p of progress)
    if (known.has(p.id) && Number.isFinite(p.seconds) && p.seconds >= 15)
      add(
        p.id,
        Math.min(4, Math.log1p(p.seconds / 60)) +
          Math.min(2, (p.seen?.length || 0) / 10),
      );
  for (const [id, status] of Object.entries(shelf)) {
    if (status === "Favorilerim") add(id, 5);
    else if (status === "Tamamladım") add(id, 3);
    else if (status === "Okuyacağım") add(id, 1);
    else if (status === "Okuyorum") add(id, 2);
  }
  for (const r of ratings) add(r.book, (r.stars - 3) * 2);
  const tags = (item: Item) =>
    [
      "format:" + (item.data.format || "").toLocaleLowerCase("tr"),
      ...(item.data.genres || "")
        .split(",")
        .map((x) => x.trim().toLocaleLowerCase("tr"))
        .filter(Boolean)
        .map((x) => "genre:" + x),
    ].filter((x) => x !== "format:");
  for (const [id, weight] of signals) {
    const item = known.get(id);
    if (!item) continue;
    for (const tag of tags(item))
      interest.set(
        tag,
        (interest.get(tag) || 0) + Math.max(-5, Math.min(10, weight)),
      );
  }
  if (![...interest.values()].some((x) => x > 0)) return fallback;
  const ranked = eligible
    .filter((x) => !signals.has(x.id))
    .map((item) => ({
      id: item.id,
      score: tags(item).reduce((n, k) => n + (interest.get(k) || 0), 0),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .map((x) => x.id);
  return [
    ...new Set([...ranked, ...fallback.filter((id) => !signals.has(id))]),
  ];
}
