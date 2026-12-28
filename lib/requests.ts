import { fold, type Fields } from "./model";
export const stages = [
  "Oylamaya Açık",
  "İnceleniyor",
  "Kabul Edildi",
  "Hazırlanıyor",
  "Yayına Alındı",
  "Reddedildi",
] as const;
export const formats = [
  "Manga",
  "Manhwa",
  "Manhua",
  "Webtoon",
  "One-shot",
  "Light Novel",
  "Diğer",
] as const;
export function unpack(body: string): Fields {
  try {
    const r = JSON.parse(body);
    if (
      r?.schema === "moe1" &&
      Object.values(r).every((x) => typeof x === "string") &&
      r.title
    )
      return r;
  } catch {}
  return {
    title: body.split("\n")[0].slice(0, 120),
    note: body,
    format: "Diğer",
    stage: stages[0],
  };
}
export const canonical = (v: string) =>
  fold(v.normalize("NFKC")).replace(/[^\p{L}\p{N}]/gu, "");
export function same(a: Fields, b: Fields) {
  return (
    (!!a.mal_id && a.mal_id === b.mal_id) ||
    canonical(a.title || "") === canonical(b.title || "")
  );
}
export function groupVotes<T extends { subject: string; member: string }>(
  posts: { id: string; body: string }[],
  votes: T[],
) {
  const aliases = new Map(posts.map((p) => [p.id, unpack(p.body).merged]));
  const unique = new Map<string, T>();
  for (const vote of votes) {
    const subject = aliases.get(vote.subject) || vote.subject;
    const key = subject + ":" + vote.member;
    if (!unique.has(key)) unique.set(key, { ...vote, subject });
  }
  return [...unique.values()];
}
