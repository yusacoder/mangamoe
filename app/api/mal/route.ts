import { post, str } from "@/lib/http";
import { active, gate, limit } from "@/lib/server";
import { unstable_cache, revalidateTag } from "next/cache";
import { catalogKey, MAL_TTL } from "@/lib/mal-cache-key";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  malOAuthConfig,
  newMalState,
  validateMalState,
  malError,
} from "@/lib/mal-oauth";
import type { Fields } from "@/lib/model";
const client = process.env.MAL_CLIENT_ID;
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
async function fetchCatalog(q: string, id?: string): Promise<Fields[]> {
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
export const POST = post(async (v) => {
  const actor = await gate("manga");
  const lookup = catalogKey(str.max(130).parse(v.q), client ? "mal" : "jikan");
  await limit("catalog", 35);
  if (v.refresh === true) {
    if (!actor.owner) throw Error("forbidden");
    revalidateTag(lookup.tag, { expire: 0 });
  }
  // Only provider's public catalogue data enters this shared Data Cache.
  // The call includes no user, cookies, bearer token or personal list.
  const get = unstable_cache(
    () => fetchCatalog(lookup.q, lookup.id),
    lookup.key,
    { revalidate: MAL_TTL, tags: [lookup.tag] },
  );
  try {
    return await get();
  } catch (cause) {
    // Provider failures never erase a published Manga Moe entry. Existing
    // metadata is still editable in this authorized admin query.
    let query = actor.d.from("items").select("data").eq("kind", "manga");
    if (lookup.id) query = query.eq("data->>mal_id", lookup.id);
    else
      query = query.ilike(
        "data->>title",
        "%" + lookup.q.replace(/[\\%_]/g, "\\$&") + "%",
      );
    const old = await query.limit(10);
    if (old.error || !old.data?.length) throw cause;
    const entries = old.data
      .map((row) => row.data as Fields)
      .filter((x) => /^\d+$/.test(x.mal_id || ""));
    if (!entries.length) throw cause;
    return entries.map((x) => ({ ...x, cache_fallback: "Evet" }));
  }
});
export async function GET(req: Request) {
  const config = malOAuthConfig(process.env),
    url = new URL(req.url);
  const headers = {
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
  };
  const finish = (status: string) =>
    NextResponse.redirect(
      new URL("/profil?sekme=mal&mal=" + status, url.origin),
      { headers },
    );
  if (!active || !config) return finish("disabled");
  if (url.origin !== new URL(config.callback).origin) return finish("origin");
  const { client, secret, callback } = config;
  try {
    const { user, d } = await gate(),
      jar = await cookies(),
      params = url.searchParams;
    if (
      params.get("connect") === "1" &&
      !params.has("code") &&
      !params.has("error")
    ) {
      if (req.headers.get("sec-fetch-site") === "cross-site")
        return finish("expired");
      await limit("mal-oauth-start", 8);
      const { state, verifier, cookie } = newMalState(user.id);
      jar.set("moe-mal", cookie, {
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
        { headers },
      );
    }
    const verifier = validateMalState(
      jar.get("moe-mal")?.value || "",
      user.id,
      params.get("state"),
    );
    const member = user.id;
    // Consume the verifier even when MAL denies the request; never silently
    // start a fresh authorization in response to an error callback.
    jar.set("moe-mal", "", {
      secure: true,
      httpOnly: true,
      sameSite: "lax",
      path: "/api/mal",
      maxAge: 0,
    });
    if (!verifier) return finish("expired");
    if (params.has("error")) return finish("denied");
    const code = params.get("code");
    if (!code || code.length > 2048) return finish("expired");
    const token = await fetch("https://myanimelist.net/v1/oauth2/token", {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
      body: new URLSearchParams({
        client_id: client,
        client_secret: secret,
        code,
        code_verifier: verifier,
        grant_type: "authorization_code",
        redirect_uri: callback,
      }),
    });
    if (!token.ok) return finish(malError(token.status));
    const tokenData = await token.json();
    if (typeof tokenData.access_token !== "string" || !tokenData.access_token)
      return finish("unavailable");
    const bearer = {
      Authorization: "Bearer " + tokenData.access_token,
    };
    const profile = await fetch(api + "users/@me", {
      headers: bearer,
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (!profile.ok) return finish(malError(profile.status));
    const { name } = await profile.json(),
      list: Fields[] = [];
    if (typeof name !== "string" || !name || name.length > 100)
      return finish("unavailable");
    for (let offset = 0; offset < 5000; offset += 1000) {
      const res = await fetch(
        api +
          "users/@me/mangalist?limit=1000&offset=" +
          offset +
          "&fields=main_picture,list_status",
        {
          headers: bearer,
          cache: "no-store",
          signal: AbortSignal.timeout(12000),
        },
      );
      if (!res.ok) return finish(malError(res.status));
      const result = await res.json();
      for (const x of result.data)
        list.push(map({ ...x.node, my_list_status: x.list_status }));
      if (!result.paging.next) break;
    }
    // Favorites are optional public data. A Jikan outage or quota must not
    // prevent the official user account and manga list from being linked.
    try {
      await limit("jikan", 2, 1);
      const fav = await fetch(
        "https://api.jikan.moe/v4/users/" +
          encodeURIComponent(name) +
          "/favorites",
        { cache: "no-store", signal: AbortSignal.timeout(12000) },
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
    } catch {
      /* Official manga list is still valid. */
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
    return finish("linked");
  } catch (error) {
    return finish(
      error instanceof Error && error.message === "rate"
        ? "rate"
        : error instanceof Error && error.message === "forbidden"
          ? "session"
          : "unavailable",
    );
  }
}
