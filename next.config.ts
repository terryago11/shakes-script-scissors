import type { NextConfig } from "next";
import { execSync } from "child_process";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pkg = require("./package.json") as { version: string };

function getGitCommitDate(): string {
  try {
    return execSync("git log -1 --format=%ad --date=short", { stdio: ["pipe", "pipe", "pipe"] })
      .toString()
      .trim();
  } catch {
    return "";
  }
}

// Keep this an object. When Hostinger builds the app (docs/live-site.md), it does so with a file of its own that says
// { ...nextConfig, output: "standalone" }, and of a function that copies nothing.
const nextConfig: NextConfig = {
  // Standalone output bundles a self-contained server for Electron packaging.
  // "npm start" uses the ordinary build beside it, and would warn about this setting.
  output: process.argv.includes("start") ? undefined : "standalone",
  // Otherwise "next dev" writes its own instructions into CLAUDE.md or AGENTS.md on every start.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // By default the styles are built in processes of their own, which are reached over a local network
    // connection. Hostinger refuses those, and every build there failed.
    turbopackPluginRuntimeStrategy: "workerThreads",
    // Next.js keeps this much of every request in memory before middleware.ts can refuse it. By default it is 10 MB.
    // The largest export we could make, Hamlet with every third word replaced and all else changed too, sends 2.1 MB.
    proxyClientMaxBodySize: "4mb",
  },
  env: {
    NEXT_PUBLIC_COMMIT_DATE: getGitCommitDate(),
    NEXT_PUBLIC_APP_VERSION: pkg.version,
  },
  // Keep pdfkit external so its __dirname-based AFM font resolution works at runtime.
  serverExternalPackages: ["pdfkit"],
  // lib/export/pdfText.ts opens these by path, which the standalone build does not notice.
  outputFileTracingIncludes: {
    "/api/export/*": [
      "./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf",
      "./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf",
      "./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans-Oblique.ttf",
      "./node_modules/dejavu-fonts-ttf/LICENSE",
    ],
    // Copies of the fonts in app/layout.tsx must come with their licence.
    "/login": ["./node_modules/@fontsource/*/LICENSE"],
  },
  // Only next/image needs these, and the app does not use it. They are half of the standalone build on Linux.
  // Take these two out if a page ever uses next/image. "**" and not "/*", because the server itself brings them along.
  // "out" may hold a packed copy (scripts/live-copy.mjs), whose plays would come along.
  outputFileTracingExcludes: { "**": ["./node_modules/sharp/**", "./node_modules/@img/**", "./out/**"] },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
