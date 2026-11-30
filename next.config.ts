import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  agentRules: false,
  cacheComponents: true,
  partialPrefetching: true,
  // Unit 2.2's edit page became the transaction's own page, with an Edit dialog (owner's UI change of
  // 2026-11-29); old links still land on the transaction. Temporary (307), in case the address returns.
  async redirects() {
    return [{ source: "/transactions/:id/edit", destination: "/transactions/:id", permanent: false }];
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
