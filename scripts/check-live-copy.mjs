/**
 * Starts the copy in out/live the way a web host does, and tries what people do with it.
 * Run scripts/live-copy.mjs first. See docs/live-site.md.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import constants from "next/dist/lib/constants.js";
import { setTimeout as sleep } from "node:timers/promises";
import bcrypt from "bcryptjs";

const root = path.join(import.meta.dirname, "..");
// Outside the project, where it cannot fall back on the project's own node_modules
const live = mkdtempSync(path.join(tmpdir(), "live-copy-"));
process.on("exit", () => rmSync(live, { recursive: true, force: true }));
cpSync(path.join(root, "out", "live"), live, { recursive: true, verbatimSymlinks: true });
const password = randomBytes(12).toString("hex");

async function freePort() {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  return port;
}

// "ci" and not "install": it stops when package.json and package-lock.json do not fit together
execFileSync("npm", ["ci", "--no-audit", "--no-fund"], { cwd: live, stdio: "inherit" });

const port = await freePort();
const server = spawn(process.execPath, ["server.js"], {
  cwd: live,
  env: {
    PATH: process.env.PATH,
    NODE_ENV: "production",
    HOSTNAME: "127.0.0.1",
    PORT: String(port),
    SESSION_SECRET: randomBytes(32).toString("base64"),
    AUTH_PASSWORD_HASH: Buffer.from(bcrypt.hashSync(password, 10)).toString("base64"),
  },
});
let log = "";
server.stdout.on("data", (text) => (log += text));
server.stderr.on("data", (text) => (log += text));

let cookie = "";
const get = (url, headers = {}) =>
  fetch(`http://127.0.0.1:${port}${url}`, { headers: { cookie, ...headers }, redirect: "manual" });
const post = (url, body) =>
  fetch(`http://127.0.0.1:${port}${url}`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const logIn = (word) => post("/api/auth/login", { password: word });

async function check(what, run) {
  await run();
  console.log(`✓ ${what}`);
}

try {
  await check("It starts", async () => {
    for (let tries = 0; !(await get("/login").then((r) => r.ok, () => false)); tries++) {
      assert.ok(server.exitCode === null && tries < 100, "the server does not answer");
      await sleep(100);
    }
  });

  await check("Nobody gets in without the password", async () => {
    assert.match((await get("/")).headers.get("location") ?? "", /\/login$/);
    assert.equal((await get("/api/play/TNK")).status, 401);
    assert.equal((await logIn("wrong")).status, 401);
    // Next.js lets a request with the key of the build past the login. This copy is public, so the key must not fit.
    const keys = JSON.parse(readFileSync(path.join(root, ".next/standalone/.next/server/preview-props.json"), "utf8"));
    assert.ok(constants.PRERENDER_REVALIDATE_HEADER);
    assert.equal((await get("/api/play/TNK", { [constants.PRERENDER_REVALIDATE_HEADER]: keys.previewModeId })).status, 401);
  });

  await check("The password opens the home page, with its styles and scripts", async () => {
    const answer = await logIn(password);
    assert.equal(answer.status, 200);
    cookie = answer.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const home = await get("/");
    assert.equal(home.status, 200);
    assert.equal(home.headers.get("x-frame-options"), "DENY");
    const files = new Set((await home.text()).match(/\/_next\/static\/[^"\\]+\.(css|js|woff2)/g));
    assert.ok([...files].some((f) => f.endsWith(".css")), "the page has no styles");
    for (const file of files) assert.equal((await get(file)).status, 200, file);
  });

  await check("Every play opens, from the files of the copy", async () => {
    const plays = await (await get("/api/plays")).json();
    assert.equal(plays.length, 38);
    for (const { id } of plays) assert.equal((await get(`/api/play/${id}`)).status, 200, id);
    assert.doesNotMatch(log, /No local file found/);
  });

  // pdfkit and the font for letters such as ř are found by path, so these fail first when files are missing
  await check("PDFs can be made", async () => {
    const actors = [{ id: "a", name: "Zoë Dvořák", color: "#0369a1" }];
    const cut = { id: "c", name: "Draft", createdAt: new Date().toISOString(), cutMap: {} };
    const projectName = "Dvořák";
    const sheet = await post("/api/export/casting-grid-pdf", { playId: "TNK", cut, actors, characterLinks: [], projectName });
    assert.equal(sheet.status, 200);
    const pdf = Buffer.from(await sheet.arrayBuffer());
    assert.ok(pdf.includes("%PDF-") && pdf.includes("DejaVu"), "the casting sheet is no PDF, or lacks its font");
    const cues = await post("/api/export/cue-scripts-zip", { playId: "TNK", cut, actors, assignments: [] });
    assert.equal(cues.status, 200);
    assert.equal(cues.headers.get("content-type"), "application/zip");
  });
} catch (error) {
  console.error(`\nWhat the server said:\n${log}`);
  throw error;
} finally {
  server.kill();
}
