import "server-only";
import { unstable_cache, revalidateTag } from "next/cache";

// Server Data Cache only: no shared user/session, private profile, reactions,
// authorization, membership checks, signed URLs or personalized state.
export const publicTags = {
  settings: "moe:site-settings",
  catalog: "moe:catalog",
  chapters: "moe:chapter-list",
  metrics: "moe:public-metrics",
  algorithm: "moe:algorithm",
  support: "moe:support",
  chapterBook: (book: string) => "moe:chapters:" + book,
} as const;

// Include the project identity, not its service key, to isolate environments.
export function publicCache<T>(
  name: string,
  ref: string,
  loader: () => Promise<T>,
  tags: string[],
  seconds: number,
) {
  return unstable_cache(loader, ["moe-public-v2", ref, name], {
    tags,
    revalidate: seconds,
  });
}
export function invalidatePublic(...tags: string[]) {
  for (const tag of new Set(tags)) revalidateTag(tag, { expire: 0 });
}
