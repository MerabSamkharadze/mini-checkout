import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components (PPR) is deliberately left off. Every page here depends on
  // the request: the catalog shows live stock, the cart comes from a cookie and
  // the order page must never show a stale status. Caching the shell would buy
  // a few milliseconds and cost correctness, so rendering stays dynamic.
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
