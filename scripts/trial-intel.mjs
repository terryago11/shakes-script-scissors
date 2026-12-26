// For one trial, goes again: how long does each Intel app take to show its window, and how does it end?
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
for (const [name, app] of process.argv.slice(2).map((x) => x.split("="))) {
  const began = Date.now(), took = () => ((Date.now() - began) / 1000).toFixed(1) + " s";
  const child = spawn(`${app}/Contents/MacOS/ShakesScriptScissors`, [`--user-data-dir=${mkdtempSync("/tmp/p-")}`, "--remote-debugging-port=47322"], { detached: true });
  let log = "", end = null;
  child.stdout.on("data", (t) => (log += t)); child.stderr.on("data", (t) => (log += t));
  child.on("exit", (code, signal) => (end = `ended with code ${code}, signal ${signal} after ${took()}`));
  let windows = [], debug = null, server = null;
  while (!end && Date.now() - began < 200_000) {
    windows = await fetch("http://127.0.0.1:47322/json").then((r) => { debug ??= took(); return r.json(); }, () => []);
    if (!server && await fetch("http://localhost:47321").then(() => true, () => false)) server = took();
    if (windows.some((w) => w.type === "page" && w.url.startsWith("http://localhost:47321/"))) break;
    await sleep(500);
  }
  console.log(`### ${name}: ${end ?? `waited ${took()}`}; Chromium answers after ${debug}, server after ${server}, windows ${JSON.stringify(windows.map((w) => w.url))}`);
  console.log(log.slice(0, 2500));
  try { process.kill(-child.pid, "SIGKILL"); } catch {}
  await sleep(2000);
}
console.log(spawnSync("bash", ["-c", "ls -t ~/Library/Logs/DiagnosticReports | head; f=$(ls -t ~/Library/Logs/DiagnosticReports/Shakes* 2>/dev/null | head -1); [ -n \"$f\" ] && head -c 4000 \"$f\""], { encoding: "utf8" }).stdout);
