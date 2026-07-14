import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: [
    "@nktkas/hyperliquid",
    "viem",
  ],
};

export default nextConfig;
