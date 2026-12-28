import { gate, freshSettings, limit } from "@/lib/server";
import { post } from "@/lib/http";
import { parseShellConfig, normalizeShellConfig } from "@/lib/shell";
import { invalidatePublic, publicTags } from "@/lib/public-cache";

export async function GET() {
  try {
    const { owner } = await gate("owner");
    if (!owner) throw Error("forbidden");
    const data = await freshSettings();
    return Response.json(
      { config: parseShellConfig(data.shellConfig, data) },
      { headers: { "Cache-Control": "private,no-store" } },
    );
  } catch {
    return Response.json(
      { error: true },
      { status: 403, headers: { "Cache-Control": "private,no-store" } },
    );
  }
}
export const POST = post(async (value) => {
  const { d, user, owner } = await gate("owner");
  if (!owner) throw Error("forbidden");
  await limit("shell-settings:" + user.id, 10, 60);
  const config = normalizeShellConfig(value);
  if (!config) throw Error("invalid-shell");
  const old = await freshSettings();
  const previous = parseShellConfig(old.shellConfig, old).supportEmail;
  await d
    .rpc("save_shell_config", {
      p_config: JSON.stringify(config),
      p_actor: user.id,
    })
    .throwOnError();
  invalidatePublic(
    publicTags.settings,
    ...(previous !== config.supportEmail ? ["moe:support"] : []),
  );
  return { config };
});
