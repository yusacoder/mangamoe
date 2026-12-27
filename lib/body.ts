// Limit bytes while streaming, not after buffering the entire request.
export const MAX_JSON_BYTES = 200_000;
export async function readJson(req: Request): Promise<Record<string, unknown>> {
  if (!req.body) throw Error("body");
  const reader = req.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let total = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_JSON_BYTES) {
        await reader.cancel().catch(() => {});
        throw Error("size");
      }
      text += decoder.decode(value, { stream: true });
    }
    const result: unknown = JSON.parse(text + decoder.decode());
    if (!result || typeof result !== "object" || Array.isArray(result))
      throw Error("body");
    return result as Record<string, unknown>;
  } finally {
    reader.releaseLock();
  }
}
