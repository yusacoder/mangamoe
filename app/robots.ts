import { SITE_ORIGIN } from "@/lib/seo";
export default function robots() {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/yonetim", "/profil", "/oku/"],
    },
    sitemap: SITE_ORIGIN + "/sitemap.xml",
  };
}
