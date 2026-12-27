import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Manga Moe",
    short_name: "MOE",
    lang: "tr",
    start_url: "/",
    display: "standalone",
    background_color: "#08090c",
    theme_color: "#08090c",
    icons: [192, 512].map((n) => ({
      src: "/icon-" + n + ".png",
      sizes: n + "x" + n,
      type: "image/png",
    })),
  };
}
