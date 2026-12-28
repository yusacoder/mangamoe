import { limit } from "./server";
import "server-only";
import { unstable_cache } from "next/cache";
import { catalogKey, MAL_TTL } from "./mal-cache-key";
import type { Fields } from "./model";
export const client = process.env.MAL_CLIENT_ID;
export const api = "https://api.myanimelist.net/v2/";
const fields =
  "id,title,main_picture,alternative_titles,start_date,synopsis,mean,genres,media_type,status,num_volumes,num_chapters,authors";
type Person = { node: { first_name: string; last_name: string }; role: string };
type Manga = {
  id: number;
  title: string;
  main_picture?: { large: string; medium: string };
  alternative_titles?: { en: string; ja: string; synonyms: string[] };
  start_date: string;
  synopsis: string;
  mean: number;
  genres?: { name: string }[];
  media_type: string;
  status: string;
  num_volumes: number;
  num_chapters: number;
  authors?: Person[];
  my_list_status?: { status: string };
};
export function map(m: Manga): Fields {
  const names = (r: string) =>
    m.authors
      ?.filter((x) => x.role?.includes(r))
      .map((x) =>
        [x.node.first_name, x.node.last_name].filter(Boolean).join(" "),
      )
      .join(", ") || "";
  return {
    title: m.title,
    original: m.title,
    en: m.alternative_titles?.en || "",
    ja: m.alternative_titles?.ja || "",
    aliases: m.alternative_titles?.synonyms?.join(", ") || "",
    cover: m.main_picture?.large || m.main_picture?.medium || "",
    synopsis: m.synopsis || "",
    writer: names("Story"),
    artist: names("Art"),
    genres: m.genres?.map((x) => x.name).join(", ") || "",
    format:
      ({ manga: "Manga", manhwa: "Manhwa", manhua: "Manhua" } as Fields)[
        m.media_type
      ] ||
      m.media_type ||
      "Manga",
    status:
      m.status === "finished"
        ? "Tamamlandı"
        : m.status === "currently_publishing"
          ? "Devam Ediyor"
          : m.status || "",
    start: m.start_date || "",
    total: String(m.num_chapters || ""),
    volumes: String(m.num_volumes || ""),
    score: String(m.mean || ""),
    mal_id: String(m.id),
    mal_url: "https://myanimelist.net/manga/" + m.id,
    reading: m.my_list_status?.status || "",
  };
}
export async function fetchCatalog(q: string, id?: string): Promise<Fields[]> {
  if (client) {
    const res = await fetch(
      api +
        "manga" +
        (id ? "/" + id + "?" : "?q=" + encodeURIComponent(q) + "&limit=10&") +
        "fields=" +
        fields,
      {
        headers: { "X-MAL-CLIENT-ID": client },
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      },
    );
    if (!res.ok) {
      console.warn("MAL manga HTTP", res.status);
      throw Error("catalog");
    }
    const data = await res.json();
    return id
      ? [map(data)]
      : data.data.map((x: { node: Manga }) => map(x.node));
  }
  await limit("jikan", 2, 1);
  const res = await fetch(
    "https://api.jikan.moe/v4/manga" +
      (id ? "/" + id : "?limit=10&sfw=true&q=" + encodeURIComponent(q)),
    { cache: "no-store", signal: AbortSignal.timeout(12000) },
  );
  if (!res.ok) throw Error();
  const { data } = await res.json();
  type Entry = {
    mal_id: number;
    title: string;
    title_english: string;
    title_japanese: string;
    title_synonyms: string[];
    images: { jpg: { large_image_url: string } };
    synopsis: string;
    authors: { name: string }[];
    genres: { name: string }[];
    themes: { name: string }[];
    type: string;
    publishing: boolean;
    status: string;
    published: { from: string };
    chapters: number;
    volumes: number;
    score: number;
    url: string;
  };
  return (id ? [data] : data).map((x: Entry) => ({
    title: x.title,
    original: x.title,
    en: x.title_english || "",
    ja: x.title_japanese || "",
    aliases: x.title_synonyms.join(", "),
    cover: x.images.jpg.large_image_url,
    synopsis: x.synopsis || "",
    writer: x.authors.map((a) => a.name).join(", "),
    genres: x.genres.map((a) => a.name).join(", "),
    themes: x.themes.map((a) => a.name).join(", "),
    format: x.type,
    status: x.publishing
      ? "Devam Ediyor"
      : x.status === "Finished"
        ? "Tamamlandı"
        : x.status,
    start: x.published.from?.slice(0, 10) || "",
    total: String(x.chapters || ""),
    volumes: String(x.volumes || ""),
    score: String(x.score || ""),
    mal_id: String(x.mal_id),
    mal_url: x.url,
  }));
}

export async function lookupManga(id: string) {
  const lookup = catalogKey(id, client ? "mal" : "jikan");
  const results = await unstable_cache(
    () => fetchCatalog(id, id),
    ["moe-request-detail", id, client ? "mal" : "jikan"],
    { revalidate: MAL_TTL, tags: [lookup.tag] },
  )();
  return results.find((x) => x.mal_id === id);
}
