import type { MetadataRoute } from "next";
import { BRAND_VERSION, brandIcon } from "@/lib/branding";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Manga Moe",
    short_name: "MOE",
    lang: "tr",
    start_url: "/",
    display: "standalone",
    background_color: "#09090b",
    theme_color: "#8b5cf6",
    icons: [
      ...([192, 512] as const).map((n) => ({
        src: brandIcon(n), sizes: n + "x" + n, type: "image/png", purpose: "any" as const,
      })),
      { src: "/icon-maskable-512.png?v=" + BRAND_VERSION, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
