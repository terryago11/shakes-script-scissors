import { test, mock } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import nextEnv from "@next/env";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { allowLoginAttempt, clearLoginAttempts } from "@/lib/loginAttempts";
import { sessionOptions } from "@/lib/session";

test("login attempts stop after ten from one address, and start again after 15 minutes", async () => {
  let now = performance.now();
  const clock = mock.method(performance, "now", () => now);
  const tick = () => new Promise((r) => setTimeout(r, 5)); // the cache keeps "now" for a millisecond

  for (let i = 0; i < 10; i++) assert.equal(allowLoginAttempt("a"), true);
  assert.equal(allowLoginAttempt("a"), false);
  assert.equal(allowLoginAttempt("b"), true, "another address is not affected");

  clearLoginAttempts("a");
  assert.equal(allowLoginAttempt("a"), true, "a login clears the count");

  // Invented addresses run into the limit for everyone together.
  let allowed = 0;
  for (let i = 0; i < 200; i++) if (allowLoginAttempt(`fake-${i}`)) allowed++;
  assert.equal(allowed, 88);

  now += 14 * 60 * 1000;
  await tick();
  assert.equal(allowLoginAttempt("c"), false);
  now += 2 * 60 * 1000;
  await tick();
  assert.equal(allowLoginAttempt("c"), true);
  clock.mock.restore();
});

test("the session cookie is Secure only when the browser came by https", () => {
  const secure = (headers: Record<string, string>) =>
    sessionOptions(new Request("http://localhost/", { headers })).cookieOptions?.secure;
  assert.equal(secure({ origin: "http://theatre-pc:3000", "x-forwarded-proto": "http" }), false);
  assert.equal(secure({ origin: "https://cuts.example.org", "x-forwarded-proto": "http" }), true);
  assert.equal(secure({ "x-forwarded-proto": "https" }), true);
});

test("the password hash made by the setup guide's command survives the .env file", () => {
  const command = readFileSync("docs/SETUP.md", "utf-8").match(/node -e "(const b=require\('bcryptjs'\).*)"/)?.[1];
  assert.ok(command);
  let printed = "";
  new Function("require", "console", command)(() => bcrypt, { log: (s: string) => (printed = s) });

  const dir = mkdtempSync(path.join(tmpdir(), "sss-env-"));
  writeFileSync(path.join(dir, ".env"), `AUTH_PASSWORD_HASH=${printed}\n`);
  nextEnv.loadEnvConfig(dir, true, { info() {}, error() {} }, true);
  rmSync(dir, { recursive: true });
  const hash = Buffer.from(process.env.AUTH_PASSWORD_HASH!, "base64").toString("utf-8");
  assert.equal(bcrypt.compareSync("yourpassword", hash), true);
});
