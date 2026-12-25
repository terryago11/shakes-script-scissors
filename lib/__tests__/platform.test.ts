import { after, before, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import nextEnv from "@next/env";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { tryPassword } from "@/lib/loginAttempts";
import { NextRequest } from "next/server";
import { sealData } from "iron-session";
import { getPasswordHash, sessionOptions } from "@/lib/session";
import { middleware } from "@/middleware";

test("the settings of Next.js survive being copied, as Hostinger does", async () => {
  // Not a plain import: Hostinger's build checks the types of this file too, with its own next.config.ts in place
  const file = path.resolve("next.config.ts");
  const copied = { ...(await import(file)).default };
  assert.deepEqual(copied.serverExternalPackages, ["pdfkit"]);
  assert.equal(copied.experimental?.turbopackPluginRuntimeStrategy, "workerThreads");
});

describe("password attempts", () => {
  let now = performance.now();
  const right = async () => true;
  const wrong = async () => false;
  /** Lets time pass, second by second, for the pauses and the 15 minutes alike */
  async function pass(seconds: number) {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      mock.timers.tick(1000);
      await new Promise((r) => setImmediate(r));
    }
  }

  before(() => {
    mock.method(performance, "now", () => now);
    mock.timers.enable({ apis: ["setTimeout"] });
  });
  beforeEach(() => pass(16 * 60)); // forget the attempts of the test before
  after(() => {
    mock.timers.reset();
    mock.restoreAll();
  });

  test("an address is stopped for 15 minutes after ten wrong passwords", async () => {
    const wrongTimes = async (times: number) => {
      for (let i = 0; i < times; i++) {
        assert.equal(await tryPassword(undefined, "a", wrong), "wrong");
        await pass(1);
      }
    };
    await wrongTimes(9);
    assert.equal(await tryPassword(undefined, "a", right), "right");
    await wrongTimes(10); // the login cleared the count
    assert.equal(await tryPassword(undefined, "a", right), "stopped");
    assert.equal(await tryPassword(undefined, "b", right), "right");
    await pass(14 * 60);
    assert.equal(await tryPassword(undefined, "a", right), "stopped");
    await pass(60);
    assert.equal(await tryPassword(undefined, "a", right), "right");
  });

  test("ten wrong passwords at once count as well", async () => {
    const outcomes = Promise.all(Array.from({ length: 15 }, () => tryPassword("browser", "a", wrong)));
    assert.equal((await outcomes).filter((o) => o === "stopped").length, 5);
  });

  test("someone who invents addresses gets one check a second and shuts nobody out", async () => {
    let checks = 0;
    const guess = async () => (checks++, false);
    const guesses = Array.from({ length: 200 }, (_, i) => tryPassword(undefined, `invented-${i}`, guess));
    assert.equal(await tryPassword(undefined, "new", right), "busy");
    assert.equal(await tryPassword("browser", "a", right), "right", "a browser that has logged in before");
    await pass(5);
    assert.ok(checks <= 6, `${checks} checks in 5 seconds`);
    await pass(20);
    assert.equal((await Promise.all(guesses)).filter((o) => o === "busy").length, 180);
    assert.equal(await tryPassword(undefined, "new", right), "right", "once the guessing is over");
  });

  test("a check that fails does not hold up the next one", async () => {
    await assert.rejects(tryPassword(undefined, "a", () => Promise.reject(new Error("no hash"))));
    assert.equal(await tryPassword(undefined, "b", right), "right");
  });
});

test("the session cookie is Secure only when the browser came by https", () => {
  const secure = (headers: Record<string, string>) =>
    sessionOptions(new Request("http://localhost/", { headers })).cookieOptions?.secure;
  assert.equal(secure({ origin: "http://theatre-pc:3000", "x-forwarded-proto": "http" }), false);
  assert.equal(secure({ origin: "https://cuts.example.org", "x-forwarded-proto": "http" }), true);
  assert.equal(secure({ "x-forwarded-proto": "https" }), true);
});

test("without a good secret everybody is sent to the login page, whatever cookie they bring", async (t) => {
  t.after(() => {
    delete process.env.SESSION_SECRET;
    delete process.env.AUTH_PASSWORD_HASH;
  });
  const good = "0123456789".repeat(4);
  const hash = bcrypt.hashSync("yourpassword", 4);
  process.env.AUTH_PASSWORD_HASH = hash;
  const visit = async (path: string) => {
    const seal = await sealData({ isLoggedIn: true }, { password: `${good}:${hash}` });
    return middleware(new NextRequest(`http://localhost:3000${path}`, { headers: { cookie: `sss_session=${seal}` } }));
  };
  for (const secret of ["", "too short", good.slice(0, 31)]) {
    process.env.SESSION_SECRET = secret;
    assert.equal((await visit("/")).headers.get("location"), "http://localhost:3000/login");
    assert.equal((await visit("/api/plays")).status, 401);
    assert.equal(getPasswordHash(), null, "nobody can sign in");
  }
  process.env.SESSION_SECRET = good;
  assert.equal((await visit("/")).status, 200);
  assert.ok(getPasswordHash());
  process.env.AUTH_PASSWORD_HASH = "changeme";
  assert.equal(getPasswordHash(), null);
  process.env.AUTH_PASSWORD_HASH = bcrypt.hashSync("another password", 4);
  assert.equal((await visit("/api/plays")).status, 401, "a new password ends every login");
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
