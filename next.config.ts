import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  agentRules: false,
  cacheComponents: true,
  partialPrefetching: true,
  // Unit 2.2's pages became dialogs (owner's UI changes): Add transaction on the list (2026-11-30) and Edit
  // on the transaction's own page (2026-11-29), so old links still land somewhere useful. Temporary (307),
  // in case the addresses return. Without the first, `/transactions/new` would reach the [id] page's 404.
  async redirects() {
    return [
      { source: "/transactions/new", destination: "/transactions", permanent: false },
      { source: "/transactions/:id/edit", destination: "/transactions/:id", permanent: false },
    ];
  },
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
