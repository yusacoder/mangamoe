import "@fontsource-variable/inter";
import "@fontsource/varela-round";
import "./style.css";
import type { Metadata, Viewport } from "next";
export const metadata: Metadata = {
  metadataBase: new URL("https://mangamoe.net"),
  icons: { icon: "/icon-32.png", apple: "/icon-180.png" },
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
