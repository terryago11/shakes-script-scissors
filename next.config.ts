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

// Keep this an object. Hostinger builds the live site with a file of its own that says { ...nextConfig, output: "standalone" },
// and of a function that copies nothing.
const nextConfig: NextConfig = {
  // Standalone output bundles a self-contained server for Electron packaging.
  // "npm start" uses the ordinary build beside it, and would warn about this setting.
  output: process.argv.includes("start") ? undefined : "standalone",
  // Otherwise "next dev" writes its own instructions into CLAUDE.md or AGENTS.md on every start.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // By default the styles are built in processes of their own, which are reached over a local network
    // connection. Hostinger, where the live site is built, refuses those, and every build failed.
    turbopackPluginRuntimeStrategy: "workerThreads",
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
  // Take this out if a page ever uses next/image. "**" and not "/*", because the server itself brings them along.
  outputFileTracingExcludes: { "**": ["./node_modules/sharp/**", "./node_modules/@img/**"] },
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
