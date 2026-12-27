import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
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
