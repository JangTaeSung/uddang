import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  eslint: { ignoreDuringBuilds: true },
  async rewrites() {
    return [
      { source: "/api/mails", destination: "/mails" },
      { source: "/api/mails/:id", destination: "/mails/:id" },
    ];
  },
};

export default nextConfig;
