import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Minimal self-contained server bundle for the Docker image — avoids
  // shipping the full node_modules tree in the runtime layer.
  output: "standalone",
};

export default nextConfig;
