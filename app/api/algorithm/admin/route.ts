import { algorithmData, gate, freshSettings } from "@/lib/server";
const headers = { "Cache-Control": "private, no-store" };
export async function GET() {
  try {
    await gate("owner");
    return Response.json(await algorithmData(await freshSettings()), {
      headers,
    });
  } catch {
    return Response.json({ error: true }, { status: 403, headers });
  }
}
