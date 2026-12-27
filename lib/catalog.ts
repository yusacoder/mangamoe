import { fold, split, type Fields } from "./model";

export const FORMATS = [
  "Manga",
  "Manhwa",
  "Manhua",
  "Webtoon",
  "One-shot",
  "Doujinshi",
  "Light Novel",
  "Diğer",
];
export const DEMOGRAPHICS = ["Shounen", "Shoujo", "Seinen", "Josei", "Kodomo"];
export const STATUS = [
  "Devam Ediyor",
  "Tamamlandı",
  "Ara Verildi",
  "İptal Edildi",
  "Yakında",
];
export const DIRECTIONS = ["Sağdan sola", "Soldan sağa", "Dikey"];
export const AGE_RATINGS = ["Tüm yaşlar", "7+", "13+", "16+", "18+"];
export const GENRES = [
  "Aksiyon",
  "Macera",
  "Komedi",
  "Drama",
  "Fantastik",
  "Gizem",
  "Korku",
  "Romantizm",
  "Bilim Kurgu",
  "Spor",
  "Doğaüstü",
  "Gerilim",
  "Psikolojik",
  "Tarihî",
  "Günlük Yaşam",
  "Okul",
  "Isekai",
  "Müzik",
  "Askerî",
];
export const unique = (list: string[]) =>
  Array.from(new Map(list.filter(Boolean).map((x) => [fold(x), x])).values());
export function formatLabel(s?: string): string {
  const normalized = (s || "").replace(/[_\s-]+/g, "").toLowerCase();
  return (
    FORMATS.find(
      (x) => x.replace(/[_\s-]+/g, "").toLowerCase() === normalized,
    ) ||
    (["novel", "lightnovel"].includes(normalized)
      ? "Light Novel"
      : s || "Manga")
  );
}
export function statusLabel(s?: string): string {
  return (
    (
      {
        finished: "Tamamlandı",
        currently_publishing: "Devam Ediyor",
        publishing: "Devam Ediyor",
        on_hiatus: "Ara Verildi",
        hiatus: "Ara Verildi",
        discontinued: "İptal Edildi",
        not_yet_published: "Yakında",
      } as Fields
    )[s || ""] ||
    s ||
    "Devam Ediyor"
  );
}
export function normalizeCatalog(data: Fields, previous?: Fields): Fields {
  const out = { ...previous, ...data };
  // Previous custom metadata remains editable. New category values must be from the supported set.
  const format = formatLabel(out.format),
    status = statusLabel(out.status);
  if (
    (!FORMATS.includes(format) && format !== previous?.format) ||
    (!STATUS.includes(status) && status !== previous?.status)
  )
    throw Error("catalog");
  if (
    out.demographic &&
    !DEMOGRAPHICS.includes(out.demographic) &&
    out.demographic !== previous?.demographic
  )
    throw Error("catalog");
  if (out.age && !AGE_RATINGS.includes(out.age) && out.age !== previous?.age)
    throw Error("catalog");
  if (
    out.direction &&
    !DIRECTIONS.includes(out.direction) &&
    out.direction !== previous?.direction
  )
    throw Error("catalog");
  if (out.year && out.year !== previous?.year && !/^\d{4}$/.test(out.year))
    throw Error("catalog");
  const genres = unique(split(out.genres));
  if (genres.length > 40 || genres.some((g) => g.length > 80))
    throw Error("catalog");
  const separate = genres.find((x) =>
    DEMOGRAPHICS.some((y) => fold(x) === fold(y)),
  );
  if (!out.demographic && separate)
    out.demographic =
      DEMOGRAPHICS.find((y) => fold(separate) === fold(y)) || "";
  out.genres = genres
    .filter((x) => !DEMOGRAPHICS.some((y) => fold(x) === fold(y)))
    .join(", ");
  out.format = format;
  out.status = status;
  if (format === "Light Novel" && ["Yayında", "Zamanlı"].includes(out.state))
    throw Error("unsupported-reader");
  return out;
}
