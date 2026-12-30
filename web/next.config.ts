import os from "node:os";
import path from "node:path";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

// This PC's LAN addresses, so phones and laptops on the same Wi-Fi can use the dev server.
// Read at startup, so a new address after a router change only needs a server restart.
const lanAddresses = Object.values(os.networkInterfaces())
  .flat()
  .filter((a): a is os.NetworkInterfaceInfo => Boolean(a && a.family === "IPv4" && !a.internal))
  .map((a) => a.address);

// Sent with every page and API response. Stripe's card form runs in its own frames, so it is unaffected
// by frame-ancestors; Supabase is reached by the browser directly (not framed).
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self \"https://js.stripe.com\")" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

export default function config(phase: string): NextConfig {
  const live = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  // A live build without the Supabase keys would quietly become the browser-only demo (any sign-in code works,
  // fake payments). Refuse to build unless the demo is wanted on purpose.
  if (phase === PHASE_PRODUCTION_BUILD) {
    if (!live && process.env.NEXT_PUBLIC_ALLOW_DEMO !== "1") {
      throw new Error(
        "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set, so this build would run as the demo. " +
          "Add them to web/.env.production.local (see upload/README.md), or set NEXT_PUBLIC_ALLOW_DEMO=1 for a demo build.",
      );
    }
  }

  return {
    cacheComponents: true,
    partialPrefetching: true,
    allowedDevOrigins: lanAddresses,
    poweredByHeader: false,
    async headers() {
      return [
        { source: "/:path*", headers: securityHeaders },
        // Staff pages: never in search results.
        ...["/admin", "/partner"].map((source) => ({ source, headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] })),
      ];
    },
    turbopack: {
      // The repo root also has a package.json (shared tooling); this app's root is web/.
      root: path.resolve(__dirname),
      // The live site never carries the demo: its sample data, fake sign-in and fake payments stay out of the public files.
      ...(live ? { resolveAlias: { "@/lib/backend/demo": "./src/lib/backend/demo-off.ts" } } : {}),
      rules: {
        "*.css": {
          loaders: ["@tailwindcss/turbopack"],
          as: "*.css",
        },
      },
    },
  };
}
