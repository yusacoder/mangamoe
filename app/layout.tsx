import "@fontsource-variable/inter";
import "@fontsource/varela-round";
import "./style.css";
import type { Metadata, Viewport } from "next";
import { brandIcon } from "@/lib/branding";
import { SITE_ORIGIN } from "@/lib/seo";
export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  icons: { icon: [{ url: brandIcon(32), sizes: "32x32", type: "image/png" }], apple: [{ url: brandIcon(180), sizes: "180x180", type: "image/png" }] },
  appleWebApp: { capable: true, title: "Manga Moe" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#8b5cf6",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
