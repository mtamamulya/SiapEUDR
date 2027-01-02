import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Optional local team API. Keep the browser same-origin and never proxy to a lab by default.
  async rewrites() {
    if (process.env.NEXT_PUBLIC_TEAM_API !== "true") return [];
    const origin = process.env.SIAPEUDR_TEAM_ORIGIN;
    if (!origin) return []; // deployment supplies its own same-origin /v1 route
    const target = new URL(origin);
    if (target.origin !== origin || target.protocol !== "http:" || target.hostname !== "127.0.0.1" ||
        !target.port || target.port === "8033") throw Error("Alamat API lokal tidak valid.");
    return [{ source: "/v1/:path*", destination: origin + "/v1/:path*" }];
  },
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
