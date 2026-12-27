import { guard } from "./server";
import { z } from "zod";
export const str = z.string().trim().min(1).max(3000);
export const fields = z.record(
  z.string().regex(/^[a-zA-Z0-9_-]{1,55}$/),
  z.string().max(60000),
);
export const slug = z.string().regex(/^[a-z0-9-]{1,100}$/);
export function post(fn: (v: Record<string, unknown>) => Promise<unknown>) {
  return async (req: Request) => {
    try {
      await guard(req);
      const body = await req.text();
      if (body.length > 200000) throw Error();
      const result = await fn(JSON.parse(body));
      return Response.json(result ?? { ok: true }, {
        headers: { "Cache-Control": "no-store" },
      });
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      return Response.json(
        { error: true },
        {
          status:
            m === "offline"
              ? 503
              : m === "forbidden"
                ? 403
                : m === "rate"
                  ? 429
                  : 400,
        },
      );
    }
  };
}
