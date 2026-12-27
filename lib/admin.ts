import { check, gate } from "./server";
export async function adminData() {
  const { access, verified, d } = await gate();
  if (!verified || !access.length) return null;
  const out: Record<string, Record<string, unknown>[]> = {};
  for (const [table, permission] of Object.entries({
    roles: "owner",
    members: "moderasyon",
    media: "bolum",
    chapters: "bolum",
    audit: "kayit",
    pages: "bolum",
  })) {
    if (
      access.includes(permission) ||
      (table === "members" && access.includes("owner"))
    )
      out[table] = check(await d.from(table).select("*").limit(1000));
  }
  if (access.includes("bolum") && !access.includes("manga"))
    out.items = check(await d.from("items").select("*").eq("kind", "manga"));
  const kinds = ["manga", "haber", "magaza"].filter((k) => access.includes(k));
  if (kinds.length)
    out.items = (out.items || []).concat(
      check(
        await d
          .from("items")
          .select("*")
          .in("kind", kinds)
          .order("created_at", { ascending: false }),
      ),
    );
  const types = [
    ...(access.includes("moderasyon") ? ["report", "comment", "request"] : []),
    ...(access.includes("basvuru") ? ["application"] : []),
  ];
  if (types.length)
    out.activity = check(
      await d
        .from("activity")
        .select("*")
        .in("kind", types)
        .order("created_at", { ascending: false }),
    );
  return out;
}
