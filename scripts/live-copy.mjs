/**
 * Packs the finished app for the live site into out/live, after `npm run build`.
 * A web host needs only `npm install` and `node server.js` to run it. See docs/live-site.md.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.join(import.meta.dirname, "..");
const out = path.join(root, "out", "live");
const json = (file) => JSON.parse(readFileSync(path.join(root, file), "utf8"));
const write = (file, text) => writeFileSync(path.join(out, file), text);

// What goes in is listed one by one. Next.js also puts a copy of .env beside server.js, and this copy is public.
const parts = [
  [".next/standalone/server.js", "server.js"],
  [".next/standalone/.next", ".next"],
  [".next/static", ".next/static"],
  ["shakedracor/tei", "shakedracor/tei"],
  ["tei", "tei"],
  ["LICENSE", "LICENSE"],
];

for (const [from] of parts) {
  if (!existsSync(path.join(root, from))) {
    const missing = from.startsWith("shakedracor") ? "git submodule update --init" : "npm run build";
    console.error(`${from} is missing. Run "${missing}" first.`);
    process.exit(1);
  }
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const [from, to] of parts) {
  // The links in .next/node_modules lead to packages that "npm install" puts in place on the host
  cpSync(path.join(root, from), path.join(out, to), { recursive: true, verbatimSymlinks: true });
}

// Next.js puts keys into every build. A request that carries "previewModeId" gets past middleware.ts, and so past
// the login. The last one protects what "use server" functions hold. None of them may be public, and the app uses none.
// In their place goes half a letter, which no header and no cookie can contain, so that nothing fits any more.
const keys = [
  ...Object.values(json(".next/standalone/.next/server/preview-props.json")),
  json(".next/standalone/.next/server/server-reference-manifest.json").encryptionKey,
];
if (keys.length < 4 || keys.some((key) => typeof key !== "string" || key.length < 32)) {
  throw new Error("Next.js keeps its keys in another way now. Find out how before this copy goes public.");
}
for (const entry of readdirSync(out, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const file = path.join(entry.parentPath, entry.name);
  const text = readFileSync(file, "latin1");
  const clean = keys.reduce((rest, key) => rest.replaceAll(key, "\\ud800"), text);
  if (clean !== text) writeFileSync(file, clean, "latin1");
  // What else looks like a key: 32 or more hexadecimal digits, or 256 bits in base64 ("entryHash" is a checksum)
  const unknown = /\.(js|json)$/.test(file) && clean.match(/"(?!entryHash)(\w+)\\?":\s*\\?"(?:[0-9a-f]{32,}|[\w+/]{43}=)\\?"/i);
  if (unknown) throw new Error(`${file} has a "${unknown[1]}" that looks like a key. Find out what it opens first.`);
}

// The same packages in the same versions, without those that only build and test the app
const { name, version, dependencies, overrides, license } = json("package.json");
write("package.json", JSON.stringify({
  name, version, private: true, scripts: { start: "node server.js" }, dependencies, overrides, license,
}, null, 2) + "\n");

const lock = json("package-lock.json");
delete lock.packages[""].devDependencies;
for (const [place, entry] of Object.entries(lock.packages)) {
  if (entry.dev) delete lock.packages[place];
}
write("package-lock.json", JSON.stringify(lock, null, 2) + "\n");

write("README.md", `# The live site

GitHub makes this branch from \`main\` when a merge changes the app. Do not change anything here by hand: the next one replaces it.
How it works: \`docs/live-site.md\` on \`main\`.
`);

console.log(`Version ${version} is packed in ${path.relative(root, out)}`);
