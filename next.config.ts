import type { NextConfig } from "next";
import { contentSecurityPolicy } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  outputFileTracingExcludes: { "/api/songs/chord-model": ["./.local-models/**"] },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy() },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self)" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        source: "/reset-password",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
};

export default nextConfig;
