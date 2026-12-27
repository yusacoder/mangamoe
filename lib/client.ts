import { createBrowserClient } from "@supabase/ssr";
export const browser = (config: { url: string; key: string }) =>
  createBrowserClient(config.url, config.key);
export async function send(op: string, body: object = {}, endpoint = "mutate") {
  const res = await fetch("/api/" + endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ op, ...body }),
  });
  if (!res.ok)
    throw new Error(
      res.status === 429
        ? "Çok sık denedin. Biraz bekle."
        : res.status === 403
          ? "Oturum veya yetki gerekli."
          : "İşlem tamamlanamadı. Bilgileri ve bağlantını kontrol et.",
    );
  return res.json();
}
export function local<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem("moe:" + key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
export function save(key: string, data: unknown) {
  try {
    localStorage.setItem("moe:" + key, JSON.stringify(data));
  } catch {}
}
