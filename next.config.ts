import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  images: {
    // Only known static public art; never optimize arbitrary remote/signed URLs.
    localPatterns: ["/ronin.webp", ...Array.from({length:6},(_,i)=>"/cover-"+i+".webp")]
      .map(pathname=>({pathname,search:""})),
    remotePatterns: [],
    qualities: [75,85],
    minimumCacheTTL: 86400,
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, max-age=0, must-revalidate" }],
      },
      {
        source: "/manifest.webmanifest",
        headers: [{ key: "Cache-Control", value: "no-cache, max-age=0, must-revalidate" }],
      },
      {
        source: "/hero/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/:path*",
        headers: Object.entries({
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "same-origin",
          "Permissions-Policy": "camera=(),microphone=(),geolocation=()",
          "Cross-Origin-Resource-Policy": "same-origin",
        }).map(([key, value]) => ({ key, value })),
      },
    ];
  },
};
export default config;
