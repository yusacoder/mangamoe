import { post, str } from "@/lib/http";
import { active, gate, limit } from "@/lib/server";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import type { Fields } from "@/lib/model";
const client = process.env.MAL_CLIENT_ID,
  callback = process.env.MAL_CALLBACK;
const api = "https://api.myanimelist.net/v2/";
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
function map(m: Manga): Fields {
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
export const POST = post(async (v) => {
  await gate("manga");
  const q = str.max(130).parse(v.q),
    id = q.match(
      /^(?:https:\/\/(?:www\.)?myanimelist\.net\/manga\/)?(\d+)(?:\/.*)?$/,
    )?.[1];
  await limit("catalog", 35);
  if (client) {
    const res = await fetch(
      api +
        "manga" +
        (id ? "/" + id + "?" : "?q=" + encodeURIComponent(q) + "&limit=10&") +
        "fields=" +
        fields,
      { headers: { "X-MAL-CLIENT-ID": client }, next: { revalidate: 86400 } },
    );
    if (!res.ok) throw Error();
    const data = await res.json();
    return id
      ? [map(data)]
      : data.data.map((x: { node: Manga }) => map(x.node));
  }
  await limit("jikan", 2, 1);
  const res = await fetch(
    "https://api.jikan.moe/v4/manga" +
      (id ? "/" + id : "?limit=10&sfw=true&q=" + encodeURIComponent(q)),
    { next: { revalidate: 86400 } },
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
});
export async function GET(req: Request) {
  if (
    !active ||
    !client ||
    !callback ||
    new URL(req.url).origin !== new URL(callback).origin
  )
    return new Response("MAL bağlantısı henüz yapılandırılmadı.", {
      status: 503,
    });
  try {
    const { user, d } = await gate(),
      jar = await cookies(),
      params = new URL(req.url).searchParams;
    if (!params.has("code")) {
      const state = randomBytes(24).toString("hex"),
        verifier = randomBytes(48).toString("hex");
      jar.set("moe-mal", [user.id, state, verifier].join("."), {
        secure: true,
        httpOnly: true,
        sameSite: "lax",
        path: "/api/mal",
        maxAge: 600,
      });
      return NextResponse.redirect(
        "https://myanimelist.net/v1/oauth2/authorize?" +
          new URLSearchParams({
            client_id: client,
            response_type: "code",
            code_challenge: verifier,
            code_challenge_method: "plain",
            redirect_uri: callback,
            state,
          }),
      );
    }
    const [member, state, verifier] = (jar.get("moe-mal")?.value || "").split(
      ".",
    );
    jar.delete({ name: "moe-mal", path: "/api/mal" });
    if (member !== user.id || !state || state !== params.get("state"))
      throw Error();
    const token = await fetch("https://myanimelist.net/v1/oauth2/token", {
      method: "POST",
      body: new URLSearchParams({
        client_id: client,
        client_secret: process.env.MAL_CLIENT_SECRET || "",
        code: params.get("code")!,
        code_verifier: verifier,
        grant_type: "authorization_code",
        redirect_uri: callback,
      }),
    });
    if (!token.ok) throw Error();
    const headers = {
      Authorization: "Bearer " + (await token.json()).access_token,
    };
    const profile = await fetch(api + "users/@me", {
      headers,
      cache: "no-store",
    });
    if (!profile.ok) throw Error();
    const { name } = await profile.json(),
      list: Fields[] = [];
    for (let offset = 0; offset < 5000; offset += 1000) {
      const res = await fetch(
        api +
          "users/@me/mangalist?limit=1000&offset=" +
          offset +
          "&fields=main_picture,list_status",
        { headers, cache: "no-store" },
      );
      if (!res.ok) throw Error();
      const result = await res.json();
      for (const x of result.data)
        list.push(map({ ...x.node, my_list_status: x.list_status }));
      if (!result.paging.next) break;
    }
    await limit("jikan", 2, 1);
    const fav = await fetch(
      "https://api.jikan.moe/v4/users/" +
        encodeURIComponent(name) +
        "/favorites",
      { next: { revalidate: 3600 } },
    );
    if (fav.ok)
      for (const f of (await fav.json()).data.manga) {
        const entry = list.find((x) => x.mal_id === String(f.mal_id));
        if (entry) entry.favorite = "Evet";
        else
          list.push({
            title: f.title,
            cover: f.images.jpg.image_url,
            mal_url: f.url,
            favorite: "Evet",
          });
      }
    await d
      .from("mal")
      .upsert({
        member,
        handle: name,
        list,
        updated_at: new Date().toISOString(),
      })
      .throwOnError();
    return NextResponse.redirect(new URL("/profil", req.url));
  } catch {
    return new Response("MAL profili bağlanamadı. Profilinden tekrar dene.", {
      status: 400,
    });
  }
}
