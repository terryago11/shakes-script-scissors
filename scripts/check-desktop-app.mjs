/**
 * Starts the desktop app that `npm run electron:build` has packed for this computer, and tries what people do with it.
 * Also looks whether the files for automatic updates fit the installers. See docs/electron.md.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const dist = path.join(import.meta.dirname, "..", "dist-electron");
const { version } = JSON.parse(readFileSync(path.join(import.meta.dirname, "..", "package.json"), "utf8"));
const APP = "http://localhost:47321";
const DEBUG = "http://127.0.0.1:47322"; // here Electron says what its window shows

async function check(what, run) {
  await run();
  console.log(`✓ ${what}`);
}

// GitHub changes other characters in a name, and an app that looks for the name in the .yml file then finds nothing
await check("The files for automatic updates name installers that are there", () => {
  const lists = readdirSync(dist).filter((file) => /^latest.*\.yml$/.test(file));
  assert.ok(lists.length, "there is no latest.yml");
  for (const list of lists) {
    const text = readFileSync(path.join(dist, list), "utf8");
    assert.match(text, new RegExp(`^version: ${version.replaceAll(".", "\\.")}$`, "m"));
    const entries = [...text.matchAll(/^ {2}- url: (.+)\r?\n {4}sha512: (.+)\r?\n {4}size: (\d+)/gm)];
    assert.ok(entries.length, `${list} names no installer`);
    for (const [, name, sum, size] of entries) {
      assert.match(name, /^[\w.-]+$/, `GitHub would rename "${name}"`);
      const file = path.join(dist, name);
      assert.ok(existsSync(file), `${list} names ${name}, which is not there`);
      assert.equal(statSync(file).size, Number(size), name);
      assert.equal(createHash("sha512").update(readFileSync(file)).digest("base64"), sum, name);
      console.log(`  ${list}: ${name}`);
    }
  }
});

/** Starts one packed app, tries it and ends it. */
async function tryApp(program) {
  await fetch(APP).then(() => { throw new Error("ShakesScriptScissors is open. Close it first."); }, () => {});
  const profile = mkdtempSync(path.join(tmpdir(), "desktop-app-")); // not the projects of whoever runs this
  const child = spawn(path.join(dist, program), [`--user-data-dir=${profile}`, "--remote-debugging-port=47322", ...(process.platform === "linux" ? ["--no-sandbox"] : [])], {
    detached: process.platform !== "win32", // so that its other processes can be ended with it
  });
  let log = "";
  child.on("error", (error) => (log += error));
  child.stdout.on("data", (text) => (log += text));
  child.stderr.on("data", (text) => (log += text));

  try {
    await check("It starts, and its window shows the home page without a login", async () => {
      const began = Date.now();
      for (;;) {
        const windows = await fetch(`${DEBUG}/json`).then((r) => r.json(), () => []);
        if (windows.some((w) => w.type === "page" && w.url === `${APP}/` && w.title.includes("Shakes"))) break;
        const ended = child.exitCode ?? child.signalCode;
        assert.equal(ended, null, `the app ended by itself: ${ended}`);
        // A Mac with an Apple chip translates the app for Intel chips first, which takes more than a minute
        assert.ok(Date.now() - began < 240_000, `the window does not come: ${JSON.stringify(windows)}`);
        await sleep(500);
      }
      assert.match(await (await fetch(APP)).text(), new RegExp(version.replaceAll(".", "\\.")));
    });

    await check("Every play opens, from the files of the app", async () => {
      const plays = await (await fetch(`${APP}/api/plays`)).json();
      assert.equal(plays.length, 38);
      for (const { id } of plays) assert.equal((await fetch(`${APP}/api/play/${id}`)).status, 200, id);
      assert.doesNotMatch(log, /No local file found/);
    });

    await check("PDFs can be made", async () => {
      const answer = await fetch(`${APP}/api/export/casting-grid-pdf`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          playId: "TNK",
          cut: { id: "c", name: "Draft", createdAt: new Date().toISOString(), cutMap: {} },
          actors: [{ id: "a", name: "Zoë Dvořák", color: "#0369a1" }],
          characterLinks: [],
          projectName: "Dvořák",
        }),
      });
      assert.equal(answer.status, 200);
      const pdf = Buffer.from(await answer.arrayBuffer());
      assert.ok(pdf.includes("%PDF-") && pdf.includes("DejaVu"), "the casting sheet is no PDF, or lacks its font");
    });
  } catch (error) {
    console.error(`\nWhat the app said:\n${log}`);
    throw error;
  } finally {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"]);
    else try { process.kill(-child.pid, "SIGKILL"); } catch { /* it has ended by itself */ }
    await sleep(1000);
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch { /* Windows may still hold a file */ }
  }
}

if (process.platform === "darwin") {
  for (const [folder, chip, arch] of [["mac-arm64", "Apple chips", "arm64"], ["mac", "Intel chips", "x86_64"]]) {
    const bundle = `${folder}/ShakesScriptScissors.app`;
    // A program that is started from here runs without a signature. One from the internet does not
    await check(`The app for ${chip} is signed`, () => {
      const { status, stderr } = spawnSync("codesign", ["--verify", "--deep", "--strict", path.join(dist, bundle)], { encoding: "utf8" });
      assert.equal(status, 0, stderr);
    });
    if (spawnSync("arch", [`-${arch}`, "/usr/bin/true"]).status === 0) await tryApp(`${bundle}/Contents/MacOS/ShakesScriptScissors`);
    else {
      assert.ok(!process.env.CI, `the app for ${chip} could not be started here`); // nobody reads the log of a run that passed
      console.log(`– The app for ${chip} was not started: this Mac cannot run it`);
    }
  }
} else {
  await tryApp(process.platform === "win32" ? "win-unpacked/ShakesScriptScissors.exe" : "linux-unpacked/shakes-script-scissors");
}
