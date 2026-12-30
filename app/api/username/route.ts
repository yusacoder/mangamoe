import { gate } from "@/lib/server";
import { post } from "@/lib/http";
import { requireExpectedMember } from "@/lib/expected-member";
import { normalizeUsername, validUsername } from "@/lib/username";

export const POST = post(async v => {
  const { user, owner, verified, access, restrictions, d } = await gate();
  if (v.op !== "rename" || typeof v.expectedMember !== "string" || owner ||
      (access.length > 0 && !verified) || restrictions?.includes("profile"))
    throw Error("forbidden");
  requireExpectedMember(v.expectedMember, user.id);
  if (typeof v.username !== "string" || v.username.length > 100) throw Error("invalid");
  const name = normalizeUsername(v.username);
  if (!validUsername(name)) throw Error("invalid");
  const result = await d.rpc("save_member_username", { p_member: user.id, p_name: name });
  if (result.error) {
    if (result.error.code === "23505") throw Error("conflict");
    if (result.error.message === "forbidden") throw Error("forbidden");
    if (result.error.message === "rate") throw Error("rate");
    throw Error("invalid");
  }
  return { username: result.data };
});
