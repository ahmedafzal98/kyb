import type { NextConfig } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { securityHeaders } from "./src/lib/securityHeaders";

const dev = process.env.NODE_ENV === "development";
// upgrade-insecure-requests only on the live site: `npm start` on this computer is plain http
const production = process.env.KYB_ENV?.trim().toLowerCase() === "production";

/** How long data is kept, from the file `main.py cleanup` reads (outside this folder, so
 * Turbopack cannot import it). The privacy policy reads it through src/lib/site.ts. */
export const RETENTION_LIMITS = readFileSync(join(process.cwd(), "..", "data", "retention.json"), "utf8");

const nextConfig: NextConfig = {
  // Self-contained server folder for the Docker image (see Dockerfile.web)
  output: "standalone",
  env: { KYB_RETENTION_LIMITS: RETENTION_LIMITS },
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(dev, production) }];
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
