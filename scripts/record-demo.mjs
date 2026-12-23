// Records the clip at the top of README.md: open a play, cut, watch the counts, find a cast, read a cue script.
//
//   npm run build && npm start             (with AUTH_DISABLED=true)
//   node scripts/record-demo.mjs http://localhost:3000 docs/demo.gif
//
// Needs Playwright with Chromium and ffmpeg. Neither is a dependency of the app.
// Every frame is a screenshot, so the clip does not depend on the speed of the computer.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const [address, output] = process.argv.slice(2);
const FPS = 10;
const size = { width: 1120, height: 680 };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: size, colorScheme: "light" });
page.setDefaultTimeout(20000);
const folder = mkdtempSync(join(tmpdir(), "demo-"));
let frames = 0;
let mouse = { x: 760, y: 560 };

/** The cursor and the caption are drawn into the page. They let clicks through. */
async function draw(caption, pressed = false) {
  await page.evaluate(({ caption, mouse, pressed }) => {
    let layer = document.getElementById("demo");
    if (!layer) {
      layer = document.createElement("div");
      layer.id = "demo";
      layer.style.cssText = "position:fixed;inset:0;z-index:99999;pointer-events:none;font-family:system-ui,sans-serif";
      layer.innerHTML = `<div style="position:absolute;left:50%;bottom:26px;transform:translateX(-50%);background:#1c1917;color:#fff;font-size:21px;font-weight:600;padding:11px 22px;border-radius:10px;white-space:nowrap"></div>
        <i style="position:absolute;width:34px;height:34px;margin:-17px;border-radius:50%;background:#dc262655"></i>
        <svg width="24" height="30" viewBox="0 0 16 20" style="position:absolute"><path d="M1 1v15l4-4 3 7 3-1-3-7h6z" fill="#111" stroke="#fff" stroke-width="1.3"/></svg>`;
      document.documentElement.append(layer);
    }
    const [text, ring, arrow] = layer.children;
    text.textContent = caption;
    for (const part of [ring, arrow]) Object.assign(part.style, { left: `${mouse.x}px`, top: `${mouse.y}px` });
    ring.style.display = pressed ? "" : "none";
  }, { caption, mouse, pressed });
  await page.screenshot({ path: join(folder, `${String(frames++).padStart(4, "0")}.png`) });
}

const hold = async (caption, seconds) => { for (let i = 0; i < seconds * FPS; i++) await draw(caption); };

async function moveTo(target, caption, seconds = 0.6, pressed = false) {
  const from = { ...mouse };
  const steps = Math.round(seconds * FPS);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, ease = t * t * (3 - 2 * t);
    mouse = { x: from.x + (target.x - from.x) * ease, y: from.y + (target.y - from.y) * ease };
    await page.mouse.move(mouse.x, mouse.y);
    await draw(caption, pressed);
  }
}

async function middleOf(locator) {
  const box = await locator.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function click(locator, caption) {
  await moveTo(await middleOf(locator), caption);
  await draw(caption, true);
  await page.mouse.down();
  await page.mouse.up();
  await draw(caption, true);
}

/** Where on the screen the line that contains `text` begins and ends */
const line = (text) => page.evaluate((text) => {
  const element = [...document.querySelectorAll("[data-line-id] [data-line-text]")].find((e) => e.textContent.includes(text));
  const range = document.createRange();
  range.selectNodeContents(element);
  const box = range.getBoundingClientRect();
  return { start: { x: box.left + 1, y: box.top + box.height / 2 }, end: { x: box.right - 1, y: box.top + box.height / 2 } };
}, text);

const button = (name, index = 0) => page.getByRole("button", { name }).nth(index);

// 1. Pick a play
let caption = "Pick any of 38 plays";
await page.goto(address);
await button("Hamlet").waitFor();
await hold(caption, 0.8);
await click(button("Hamlet"), caption);
await button("Create").waitFor();
await hold(caption, 0.4);
await click(button("Create"), caption);
await page.waitForSelector("[data-line-id]");

// 2. Cut lines, then a whole speech
await page.evaluate(() => [...document.querySelectorAll("[data-line-id]")]
  .find((e) => e.textContent.includes("To be or not to be")).scrollIntoView({ block: "start" }));
await page.evaluate(() => scrollBy(0, -170));
await page.waitForTimeout(900);
caption = "Cut lines by dragging across them";
await hold(caption, 0.6);
await click(button("✎ Edit"), caption);
await page.waitForTimeout(300);
const from = await line("For who would bear"), to = await line("The pangs of despised love");
await moveTo(from.start, caption);
await page.mouse.down();
await moveTo(to.end, caption, 1.2, true);
await page.mouse.up();
await page.waitForTimeout(200);
caption = "The counts follow at once";
await hold(caption, 1.4);

await click(page.getByRole("button", { name: "Time", exact: true }).first(), caption);
caption = "So does the running time";
await hold(caption, 1);
await click(page.locator("[data-unit-id]", { hasText: "To be or not to be" }).getByTitle("Cut this speech").first(), caption);
await page.waitForTimeout(200);
await hold(caption, 1.6);

// 3. Cast it
caption = "Find the smallest cast for your cut";
await click(button("✕ Done"), caption);
await page.getByRole("button", { name: "Dismiss" }).first().evaluate((notice) => notice.click()); // it would stand behind the caption
await click(page.getByRole("link", { name: "Casting" }).first(), caption);
await button("Suggest").waitFor();
await hold(caption, 0.6);
await click(button("Suggest"), caption);
await page.waitForTimeout(400);
await hold(caption, 0.6);
await click(button(/^Suggest$/, 1), caption);
await page.waitForTimeout(400);
await hold(caption, 1.4);
await click(button("Apply"), caption);
await page.waitForTimeout(400);
await hold(caption, 0.5);

// 4. Its cue scripts
caption = "And print a cue script for each actor";
await click(page.getByRole("link", { name: "Cue Scripts" }).first(), caption);
await page.getByText("A little more than kin").first().waitFor();
await hold(caption, 0.8);
for (let i = 0; i < 0.8 * FPS; i++) {
  await page.evaluate((pixels) => scrollBy(0, pixels), 210 / (0.8 * FPS));
  await draw(caption);
}
await hold(caption, 2.4);

// One palette for all frames, so that the colours do not flicker
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(folder, "%04d.png"),
  "-vf", "split[a][b];[a]palettegen=max_colors=256:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", "-loop", "0", output]);
console.log(`${output}: ${frames / FPS} s`);
await browser.close();
rmSync(folder, { recursive: true });
