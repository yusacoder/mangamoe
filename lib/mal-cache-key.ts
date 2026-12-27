import { createHash } from "node:crypto";
export const MAL_TTL = 24 * 60 * 60;
export function catalogKey(raw: string, provider: "mal" | "jikan") {
  const q = raw.trim().replace(/\s+/g, " ");
  const matched = q.match(
    /^(?:https:\/\/(?:www\.)?myanimelist\.net\/manga\/)?(\d+)(?:\/.*)?$/,
  )?.[1];
  const id = matched ? matched.replace(/^0+/, "") : undefined;
  // IDs are globally scoped; result key includes actual provider for credential
  ///config changes. Search keys have bounded 24h TTL and don't reveal query text.
  const token = id && /^\d{1,10}$/.test(id) ? id : undefined;
  const searchHash = createHash("sha256")
    .update(q.toLocaleLowerCase("en-US"))
    .digest("hex");
  return {
    q,
    id: token,
    tag: token ? `mal:${token}` : `mal:search:${searchHash}`,
    key: ["moe-mal-catalog-v2", provider, token || searchHash],
  };
}
