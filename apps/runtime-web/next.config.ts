import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../.."),
  transpilePackages: ["@a1/types", "@a1/ui", "@a1/database", "@a1/config"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "flagsapi.com" },
      { protocol: "https", hostname: "*.supabase.co" },
    ],
  },
  experimental: {
    cpus: 1,
  },
};

export default nextConfig;
