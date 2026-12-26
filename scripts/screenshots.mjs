// Takes the pictures of the documentation (docs/images) with the example project, docs/macbeth-on-tour.sss.json.
// Run it after a change to what the app looks like, then look at every picture before you commit it.
//
//   npm install --no-save playwright && npx playwright install chromium   (once)
//   npm run build && AUTH_DISABLED=true npm start                         (in another window)
//   node scripts/screenshots.mjs [names…]                                 (no names: all of them)
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const APP = process.env.APP ?? "http://localhost:3000";
const root = join(import.meta.dirname, ".."), out = join(root, "docs/images");

/** Each opens a page, brings it into the state to show, and gives what the picture shows (nothing: the whole window) */
const shots = {
  async home({ page }) {
    await page.goto(APP);
    await page.getByRole("button", { name: "Hamlet" }).first().waitFor();
  },
  async script({ open, bring }) {
    await open();
    await bring("There’s one did laugh", 130);
  },
  async cutting({ page, open, bring, button, unit }) {
    await open();
    await button("✎ Edit").click();
    await bring("There are two lodged", 130);
    await unit("But wherefore could not I").hover();
    return { x: 0, y: 0, width: 1100, height: 560 };
  },
  async words({ open, bring, unit }) {
    await open();
    await bring("Methought I heard a voice", 150);
    return around(8, unit("Methought I heard a voice"), unit("Who was it that thus cried"));
  },
  async directions({ open, bring, button }) {
    await open();
    await button("✎ Edit").click();
    await button("⊕ Edit SDs").click();
    await bring("Banquet prepared", 160);
    return { x: 0, y: 0, width: 1100, height: 420 };
  },
  async panel({ open, button }) {
    await open();
    await button("Time", true).click();
    return { x: 812, y: 84, width: 288, height: 500 };
  },
  async drafts({ page, open }) {
    await open();
    await page.getByTitle("Settings").click();
    return { ...(await around(0, page.getByRole("dialog"))), height: 246 };
  },
  async "side-by-side"({ page, open, bring }) {
    await open();
    await page.getByRole("button", { name: /^Script/ }).first().click();
    await page.locator("header").getByRole("button", { name: "Side by side" }).click();
    await page.waitForTimeout(900);
    await bring("Methought I heard a voice", 190);
  },
  async casting({ page, open }) {
    await open("/casting");
    await page.locator(".group\\/card").first().evaluate((e) => scrollBy({ top: e.getBoundingClientRect().top - 90, behavior: "instant" }));
  },
  async "not-in-draft"({ page, open }) {
    await open("/casting");
    const heading = page.getByRole("heading", { name: "Not in this draft" });
    await heading.evaluate((e) => scrollBy({ top: e.getBoundingClientRect().top - 90, behavior: "instant" }));
    return { x: 110, y: 74, width: 880, height: 330 };
  },
  async remove({ page, open, bring }) {
    await open("/casting");
    await bring("Ross", 200, ".group\\/card");
    await page.locator(".group\\/card").filter({ has: page.getByRole("combobox", { name: "Actor for Ross", exact: true }) }).getByRole("button", { name: /Remove Ross/ }).click();
    return around(0, page.getByRole("dialog"));
  },
  async suggest({ page, open, button }) {
    await open("/casting");
    await button("Suggest").click();
    await page.getByLabel("Desired # of actors:").fill("9");
    await page.getByRole("button", { name: /^Replace/ }).click();
  },
  async compare({ page, open, button }) {
    await open("/casting");
    await button("Auditions").click();
    await button("Compare", true).click();
    await page.getByRole("dialog").getByRole("combobox").nth(2).selectOption({ label: "3 · Eight actors" });
    return around(0, page.getByRole("dialog"));
  },
  async dashboard({ page, open }) {
    await open("/dashboard");
    await page.getByText("Interval").first().evaluate((e) => scrollBy({ top: e.getBoundingClientRect().top - 420, behavior: "instant" }));
  },
  async matrix({ open }) { await open("/dashboard?tab=matrix"); },
  async presence({ open, button }) {
    await open("/dashboard?tab=chart");
    await button("Presence", true).click();
  },
  async rehearsal({ open }) { await open("/dashboard?tab=rehearsal"); },
  async "cue-script"({ page, open }) {
    await open("/export");
    await page.getByRole("combobox").first().selectOption({ label: "Ana Ruiz" });
  },
  async "line-buddy"({ page, open, button }) {
    await open("/export");
    await page.getByRole("combobox").first().selectOption({ label: "Ana Ruiz" });
    const [file] = await Promise.all([page.waitForEvent("download"), button("Export Line Buddy").click()]);
    await page.setViewportSize({ width: 760, height: 560 });
    const copy = join(tmpdir(), "line-buddy.html");
    await file.saveAs(copy);
    await page.goto(pathToFileURL(copy).href);
    const lines = page.locator(".line", { hasText: "Give him tending" });
    while (await lines.evaluate((line) => line.classList.contains("hidden"))) await page.keyboard.press("Space");
    for (let i = 0; i < 4; i++) await page.keyboard.press("Space");
  },
};

/** The box around some elements, with space on every side */
async function around(space, ...targets) {
  const boxes = await Promise.all(targets.map((target) => target.boundingBox()));
  const x = Math.min(...boxes.map((b) => b.x)) - space, y = Math.min(...boxes.map((b) => b.y)) - space;
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) + space - x, height: Math.max(...boxes.map((b) => b.y + b.height)) + space - y };
}

async function take(browser, name) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 700 }, deviceScaleFactor: 2, colorScheme: "light", reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const tools = {
    page,
    button: (text, exact = false) => page.getByRole("button", { name: text, exact }).first(),
    /** A speech or direction of the script */
    unit: (text) => page.locator("[data-unit-id]").filter({ hasText: text }).first(),
    /** Open the example project on one of its pages */
    async open(path = "") {
      await page.goto(APP);
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Open Project/ }).first().click()]);
      await chooser.setFiles(join(root, "docs/macbeth-on-tour.sss.json"));
      await page.waitForURL(/\/projects\//);
      const [project] = /^.*\/projects\/[^/?#]+/.exec(page.url());
      await page.goto(project + path);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(500);
    },
    /** Scroll until the first element with this text stands so many pixels below the top */
    async bring(text, top, selector = "[data-unit-id]") {
      await page.locator(selector).filter({ hasText: text }).first().evaluate((e, y) => scrollBy({ top: e.getBoundingClientRect().top - y, behavior: "instant" }), top);
      await page.waitForTimeout(400);
    },
  };
  const box = await shots[name](tools);
  // The little portrait in the corner and short messages would cover something
  await page.addStyleTag({ content: ".animate-shakespeare-in, [role=status] { display: none !important }" });
  await page.waitForTimeout(500);
  const { width, height } = page.viewportSize(), scroll = await page.evaluate(() => scrollY);
  const x = Math.max(0, box?.x ?? 0), y = Math.max(0, box?.y ?? 0);
  const clip = { x, y: y + scroll, width: Math.min(box?.width ?? width, width - x), height: Math.min(box?.height ?? height, height - y), scale: 1 };
  const { data } = await (await context.newCDPSession(page)).send("Page.captureScreenshot", { format: "webp", quality: 88, clip });
  writeFileSync(join(out, `${name}.webp`), Buffer.from(data, "base64"));
  await context.close();
  console.log(`${name}: ${Math.round(clip.width)} × ${Math.round(clip.height)}, ${Math.round(data.length * 0.75 / 1024)} KB`);
}

mkdirSync(out, { recursive: true });
const wanted = process.argv.slice(2), browser = await chromium.launch();
for (const name of wanted.length > 0 ? wanted : Object.keys(shots)) await take(browser, name).catch((error) => { console.error(`${name}: ${error.message}`); process.exitCode = 1; });
await browser.close();
