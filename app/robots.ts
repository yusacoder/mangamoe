export default function robots() {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/yonetim", "/profil", "/oku/"],
    },
    sitemap: "https://mangamoe.net/sitemap.xml",
  };
}
