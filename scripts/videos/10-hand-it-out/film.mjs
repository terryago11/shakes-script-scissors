import { APP, film, outOf, wordToPdf } from "../kit.mjs";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
// The files that the app writes while filming are kept in out/, with their real names in names.json, and later scenes show them.
const DIR = import.meta.dirname,
  FILES = outOf(DIR),
  NAMES = join(FILES, "names.json");
const names = () => (existsSync(NAMES) ? JSON.parse(readFileSync(NAMES, "utf8")) : {});
async function keep(download, file) {
  const d = await download;
  await d.saveAs(join(FILES, file));
  writeFileSync(NAMES, JSON.stringify({ ...names(), [file]: d.suggestedFilename() }));
}
const page = (t, file, html) => {
  writeFileSync(
    join(FILES, file),
    `<!DOCTYPE html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;height:100vh;overflow:hidden;background:#e7e5e4;font-family:system-ui,sans-serif;color:#44403c}iframe{border:0;display:block}</style>${html}`,
  );
  return t.page.goto("file://" + join(FILES, file));
};
/** Pages of a PDF as pictures, made once for each PDF */
function pictures(pdf, pages, resolution = 130) {
  const base = pdf.replace(/.*\/|\.pdf$/g, "") + "-page";
  for (const p of pages)
    execFileSync("pdftoppm", [
      "-r",
      String(resolution),
      "-png",
      "-singlefile",
      "-f",
      String(p),
      "-l",
      String(p),
      join(FILES, pdf),
      join(FILES, `${base}${p}`),
    ]);
  return pages.map((p) => `${base}${p}.png`);
}
const paper = (src, height, more = "") =>
  `<img src="${src}" style="height:${height}px;background:#fff;box-shadow:0 6px 26px #0003;${more}">`;
/** What the app moves by smooth scrolling, moved in the time of the film instead */
async function scrolled(t, box, change, seconds) {
  const top = () => box.evaluate((e) => e.scrollTop),
    put = (y) => box.evaluate((e, y) => e.scrollTo({ top: y, behavior: "instant" }), y);
  const from = await top();
  await change();
  await t.page.waitForTimeout(1700);
  const to = await top();
  await put(from);
  await t.glide(seconds, (e) => put(from + (to - from) * e));
}
/** A click that ends a scene: it stays on the button, and what the app does then is seen in the next scene */
async function last(t, target, seconds = 0.6) {
  await t.click(target, seconds, 400);
  t.shots.pop();
  t.shots.at(-1)[1] = 15;
}
const settings = async (t) => {
  await t.click(t.page.getByTitle("Settings"), 0.7, 500);
  return t.page.getByRole("dialog");
};

const NEAR = { x: 540, y: 318, width: 200, height: 200 };
/** Line Buddy in a phone. until(words): reveal, not filmed, until the cue with these words can be seen */
async function phone(t) {
  await page(
    t,
    "phone.html",
    `<style>#film svg{display:none!important}</style><div style="margin:14px auto 0;width:382px;border:11px solid #1c1917;border-radius:38px;overflow:hidden;background:#fff"><iframe src="buddy.html" style="width:360px;height:594px"></iframe></div>`,
  );
  const f = t.page.frameLocator("iframe"),
    reveal = f.locator("#btnReveal");
  await reveal.waitFor();
  const until = async (words) => {
    for (let i = 0; i < 150; i++) {
      const cue = f.getByText(words).first();
      if (await cue.isVisible().catch(() => false)) {
        const { y } = await cue.boundingBox();
        if (y < 560 && y > 60) return;
      }
      await reveal.click();
      await t.page.waitForTimeout(450);
    }
    throw new Error("no cue with: " + words);
  };
  return { f, reveal, until };
}
/** Tap Reveal: the page scrolls smoothly, in the time of the film */
async function tap(t, f, reveal, seconds = 0.3) {
  const root = f.locator("html"),
    top = () => root.evaluate((e) => e.scrollTop),
    from = await top();
  await t.click(reveal, seconds, 1200);
  t.shots.pop();
  const to = await top();
  await t.glide(0.4, (e) => root.evaluate((r, y) => r.scrollTo({ top: y, behavior: "instant" }), from + (to - from) * e));
}

/** The app's messages stand where the caption stands: put it above them */
const raise = (t, px) =>
  t.page.evaluate((px) => {
    let s = document.getElementById("film-raise");
    if (!s) {
      s = document.createElement("style");
      s.id = "film-raise";
      document.head.append(s);
    }
    s.textContent = px ? `#film>div:nth-child(2){bottom:${px}px!important}` : "";
  }, px);

const WHERE = 0.65; // how far down page 2 of the Word document the added line stands
const LAST_CUT = "What is he that you ask for, niece?";
const ADDED = "His uncle here will weep for joy at this.";

await film({
  dir: DIR,
  number: 10,
  title: "Hand it out, keep it safe",
  subtitle: "Much Ado About Nothing, from script to company",
  next: "On your phone",
  after: {
    b_file: "a_html",
    d_document: "c_word",
    f_paper: "e_print",
    h_pdfs: "g_cue",
    j_phone: "i_buddy",
    jj_long: "i_buddy",
    jk_added: "i_buddy",
    o_damaged: "n_full",
  },
  scenes: {
    // ---- Hand it out ----
    async a_html(t) {
      await t.open("start.sss.json");
      await t.at(ADDED, 300);
      t.place(720, 520);
      t.say("Cuts in red, and lines and words you added in green");
      await t.hold(1);
      await t.ring(await t.speech(ADDED));
      await t.hold(1.6);
      await t.ring(null);
      t.say("Now hand it out. HTML: one file for any browser");
      const box = await settings(t);
      const html = box.getByRole("button", { name: /HTML/ });
      await t.zoom(html, 620);
      await t.hold(0.4);
      const file = t.page.waitForEvent("download");
      await last(t, html);
      await keep(file, "script.html");
    },
    async b_file(t) {
      await page(
        t,
        "window.html",
        `<div style="height:42px;padding:8px 14px 0;display:flex"><div style="background:#fff;border-radius:9px 9px 0 0;padding:8px 18px;font-size:13px">${/<title>([^<]*)/.exec(readFileSync(join(FILES, "script.html"), "utf8"))[1]}</div></div><iframe src="script.html" style="width:1280px;height:678px"></iframe>`,
      );
      const f = t.page.frameLocator("iframe"),
        text = f.locator("#script-col");
      await f.getByRole("button", { name: "Clean" }).waitFor();
      await t.page.waitForTimeout(500);
      const put = (y) => text.evaluate((e, y) => e.scrollTo({ top: y, behavior: "instant" }), y),
        now = () => text.evaluate((e) => e.scrollTop);
      // Where the added line stands: 300 pixels below the top of the window
      const added = () => f.locator("#script-col").getByText(ADDED).filter({ visible: true }).first(),
        go = async (y, seconds) => {
          const from = await now(),
            to = from + (await added().boundingBox()).y - y;
          if (seconds) await t.glide(seconds, (e) => put(from + (to - from) * e));
          else await put(to);
        };
      t.place(620, 420);
      t.say("The designer reads it, without the app");
      await t.hold(1);
      await go(300, 1);
      t.say("Clean: your line reads like any other");
      await t.ring(await added().boundingBox());
      await t.hold(1.7);
      await t.ring(null);
      t.say("Standard: cuts in red, what you added in green");
      await t.click(f.getByRole("button", { name: "Standard" }), 0.6, 400);
      await go(400);
      await t.hold(0.3);
      await t.zoom({ x: 60, y: 200, width: 700, height: 340 }, 820, 0.6);
      await t.hold(2);
      await t.zoom(null, 0, 0.5);
      t.say("Side by side: “added” marks what was not there");
      await t.click(f.getByRole("button", { name: "Side by side" }), 0.4, 400);
      await go(330);
      await t.hold(0.3);
      await t.ring(await f.getByText("(added)").filter({ visible: true }).first().boundingBox());
      await t.hold(1.9);
      await t.ring(null);
      await t.click(f.getByRole("button", { name: "Clean" }), 0.4, 400);
      await t.hold(0.2);
      t.say("Click a name to see only that part");
      await t.click(f.locator("#char-panel [data-char]", { hasText: "Dogberry" }), 0.7, 300);
      await t.hold(1.7);
      t.say("Jump to scene…: straight to Act 5, Scene 1");
      const list = f.locator("#scene-jump");
      await t.ring(list);
      await t.move(list, 0.5);
      await t.hold(0.3);
      await t.ring(null);
      await scrolled(t, text, () => list.selectOption("Ado-a5-s1"), 0.8);
      await t.hold(1.1);
    },
    async c_word(t) {
      await t.open("start.sss.json");
      t.place(900, 300);
      await t.page.getByTitle("Settings").click();
      await t.page.waitForTimeout(500);
      const box = t.page.getByRole("dialog");
      await t.zoom(box.getByRole("button", { name: /HTML/ }), 620, 0);
      t.say("Word: for people who make notes in the script");
      await t.hold(0.5);
      await t.click(box.locator("button", { hasText: /^⊟Word$/ }), 0.7, 400);
      await t.page.getByRole("button", { name: "Download Anyway" }).scrollIntoViewIfNeeded();
      await t.zoom(t.page.getByText("Line numbers").last(), 620, 0.5);
      await t.hold(0.8);
      t.say("Choose Clean or Standard, and line numbers");
      await t.click(t.page.getByRole("radio", { name: "Standard" }), 0.6);
      await t.hold(1.3);
      const file = t.page.waitForEvent("download");
      await last(t, t.page.getByRole("button", { name: "Download Anyway" }), 0.5);
      await keep(file, "script.docx");
    },
    async d_document(t) {
      wordToPdf(join(FILES, "script.docx"), FILES);
      const [one, two, three] = pictures("script.pdf", [1, 2, 3], 170);
      await page(
        t,
        "document.html",
        `<div style="font-size:14px;text-align:center;padding:16px 0 14px">${names()["script.docx"]}</div><div style="display:flex;gap:22px;justify-content:center">${paper(one, 556)}${paper(two, 556)}${paper(three, 556)}</div>`,
      );
      await t.page.waitForTimeout(300);
      t.pointer(false);
      t.say("First the list of characters, then the script");
      await t.hold(1.6);
      t.say("Standard: red is cut, green is added");
      const two_ = await t.page.locator("img").nth(1).boundingBox();
      await t.zoom({ x: two_.x, y: two_.y + two_.height * WHERE - 40, width: two_.width, height: 80 }, 460, 0.8);
      await t.hold(2.3);
    },
    async e_print(t) {
      await t.open("start.sss.json");
      await t.page
        .getByRole("button", { name: /^Script/ })
        .first()
        .click();
      await t.page.locator("header").getByRole("button", { name: "Clean" }).click();
      await t.page.waitForTimeout(500);
      await t.page.locator(".no-print.fixed.top-14 button").nth(1).click();
      await t.page.locator(".no-print.fixed.top-14 .absolute button").filter({ hasText: "ACT 4 · Scene 1" }).click();
      await t.page.waitForTimeout(800);
      const printer = t.page.getByTitle("Print script");
      t.place(420, 380);
      t.say("The printer prints what you see");
      await t.ring(printer);
      await t.hold(2);
      await t.ring(null);
      const circle = t.page.getByTitle("Focus on current scene");
      t.say("Only one scene? Click the circle first");
      await t.ring(circle);
      await t.hold(0.6);
      await t.ring(null);
      await t.click(circle, 0.6, 600);
      await t.hold(1.2);
      await last(t, printer, 0.7);
      await t.page.evaluate(() => document.getElementById("film").remove());
      await t.page.pdf({
        path: join(FILES, "scene.pdf"),
        format: "Letter",
        margin: { top: "0.4in", right: "0.4in", bottom: "0.4in", left: "0.4in" },
      });
    },
    async f_paper(t) {
      const shown = pictures("scene.pdf", [1, 2, 3], 150);
      await page(
        t,
        "paper.html",
        `<div style="display:flex;gap:22px;justify-content:center;padding-top:64px">${shown.map((p) => paper(p, 506)).join("")}</div>`,
      );
      await t.page.waitForTimeout(300);
      t.pointer(false);
      t.say("Act 4, Scene 1 on paper");
      await t.hold(2.7);
    },
    async g_cue(t) {
      await t.open("start.sss.json", "/export");
      const list = t.page.locator("#cue-script-actor");
      await list.selectOption({ label: "Milo Hart" });
      await t.page.waitForTimeout(700);
      t.place(700, 420);
      t.say("A cue script: the actor’s lines, each with its cue");
      await t.hold(1.8);
      await t.zoom({ x: 170, y: 0, width: 940, height: 300 }, 960, 0.6);
      t.say("Choose the actor, and print it or save a PDF");
      await t.click(list, 0.5, 100);
      await list.selectOption({ label: "Ana Ruiz" });
      await t.page.waitForTimeout(700);
      await t.hold(0.6);
      await t.move(t.button("Print / Save PDF"), 0.6);
      await t.hold(0.6);
      const cue = t.page.getByText("joy at this").first(),
        line = t.page.getByText("Swagger").first();
      await t.zoom(null, 0, 0.4);
      await t.scroll((await cue.boundingBox()).y - 250, 0.6);
      const a = await cue.boundingBox(),
        b = await line.boundingBox();
      await t.zoom({ x: 250, y: a.y - 20, width: 780, height: b.y + 60 - a.y }, 860, 0.5);
      t.say("The line you added is now Beatrice’s cue");
      await t.ring(a);
      await t.hold(1.9);
      t.say("And your new word stands in her line");
      await t.ring(b);
      await t.hold(1.7);
      await t.ring(null);
      await t.zoom(null, 0, 0.4);
      await t.scroll(-(await t.page.evaluate(() => scrollY)), 0.4);
      t.say("Or for everyone at once: Download All as ZIP");
      const file = t.page.waitForEvent("download", { timeout: 90000 });
      await t.hold(0.3);
      await last(t, t.button("Download All as ZIP"), 0.7);
      await keep(file, "cue.zip");
    },
    async h_pdfs(t) {
      rmSync(join(FILES, "cue"), { recursive: true, force: true });
      execFileSync("unzip", ["-o", "-q", join(FILES, "cue.zip"), "-d", join(FILES, "cue")]);
      const pdfs = readdirSync(join(FILES, "cue"))
          .filter((n) => n.endsWith(".pdf"))
          .sort(),
        shown = pdfs.map((n) => pictures("cue/" + n, [1], 90)[0]);
      await page(
        t,
        "cue.html",
        `<div style="font-size:14px;text-align:center;padding:34px 0 12px">${names()["cue.zip"]}</div><div style="display:grid;grid-template-columns:repeat(7,160px);gap:20px 16px;justify-content:center;padding-top:26px">${shown.map((p, i) => `<div style="text-align:center;font-size:10px">${paper(p, 207)}<div style="margin-top:7px">${pdfs[i]}</div></div>`).join("")}</div>`,
      );
      await t.page.waitForTimeout(300);
      t.pointer(false);
      t.say(`${pdfs.length} actors, ${pdfs.length} cue scripts`);
      await t.hold(2.6);
    },
    async i_buddy(t) {
      await t.open("start.sss.json", "/export");
      await t.page.waitForTimeout(500);
      const b = t.button("Export Line Buddy");
      await t.zoom({ x: 170, y: 0, width: 940, height: 300 }, 960, 0);
      t.place(700, 330);
      t.say("Line Buddy: a page for learning lines");
      await t.hold(1);
      const file = t.page.waitForEvent("download");
      await last(t, b, 0.8);
      await keep(file, "buddy.html");
    },
    async j_phone(t) {
      const { f, reveal, until } = await phone(t);
      await f.locator("#sceneJump").selectOption({ label: "ACT 4 · Scene 1" });
      await t.page.waitForTimeout(500);
      await until("anything for thee");
      t.place(640, 520);
      t.say("See the cue, say the line, then tap Reveal");
      await t.hold(0.7);
      await t.zoom(NEAR, 860, 0.7);
      await t.hold(1.4);
      await tap(t, f, reveal);
      await t.hold(1.5);
    },
    async jj_long(t) {
      const { f, reveal, until } = await phone(t);
      await f.locator("#sceneJump").selectOption({ label: "ACT 4 · Scene 1" });
      await t.page.waitForTimeout(500);
      await until("Claudio thine enemy");
      t.place(640, 520);
      await t.zoom(NEAR, 860, 0);
      // Scroll on until the cue stands at the top, with the place of the whole hidden speech below it
      const root = f.locator("html"),
        cue = f.getByText("Claudio thine enemy").first(),
        next = f.getByText("Hear me, Beatrice").first(),
        from = await root.evaluate((e) => e.scrollTop),
        by = (await cue.boundingBox()).y - 221;
      t.say("A long speech? Every line has its place");
      await t.hold(0.7);
      await t.glide(0.7, (e) => root.evaluate((r, y) => r.scrollTo({ top: y, behavior: "instant" }), from + by * e));
      const a = await cue.boundingBox(),
        b = await next.boundingBox();
      await t.ring({ x: 470, y: a.y + a.height + 10, width: 340, height: b.y - a.y - a.height - 38 });
      await t.hold(1.9);
      await t.ring(null);
      t.say("Say the first line, then tap: was it right?");
      await t.hold(1.2);
      await tap(t, f, reveal);
      await t.hold(1.5);
      t.say("Then the next one, and so on, line by line");
      await t.hold(0.7);
      await tap(t, f, reveal);
      await t.hold(1);
      await tap(t, f, reveal);
      await t.hold(1.1);
      t.say("Only the cues today? Whole speech shows the rest");
      await t.hold(0.9);
      await tap(t, f, f.locator("#btnSpeech"), 0.5);
      await t.hold(2.4);
    },
    async jk_added(t) {
      const { f, reveal } = await phone(t);
      await f.locator("#sceneJump").selectOption({ label: "ACT 4 · Scene 1" });
      await t.page.waitForTimeout(500);
      const list = f.locator("#sceneJump");
      t.place(640, 520);
      t.say("Choose another scene from the list");
      await t.hold(0.3);
      await t.click(list, 0.5, 100);
      await list.selectOption({ label: "ACT 1 · Scene 1" });
      await t.page.waitForTimeout(900);
      await t.hold(0.8);
      t.say("What you added is here too, as cue and as line");
      await t.zoom({ x: 540, y: 150, width: 200, height: 150 }, 860, 0.6);
      await tap(t, f, reveal, 0.6);
      await t.hold(2.4);
    },
    // ---- Keep it safe ----
    async k_save(t) {
      for (const file of ["twelfth", "macbeth", "start"]) await t.open(file + ".sss.json");
      t.place(760, 420);
      await t.page.clock.setSystemTime(new Date("2026-12-23T18:30:00Z"));
      t.say("Your work stays in the browser or app you edit in");
      await t.hold(1.2);
      const box = await settings(t);
      const b = box.getByRole("button", { name: /Save Project/ });
      t.say("Save Project gives you a file to keep");
      await t.zoom(b, 620);
      await t.hold(1);
      let file = t.page.waitForEvent("download");
      await last(t, b, 0.5);
      await keep(file, "saved.sss.json");
      await raise(t, 100);
      await t.zoom(null, 0, 0.45);
      await t.click(t.page.locator("a.sss-logo-link"), 0.7, 1300);
      t.shots.pop();
      t.say("↓ Save all: every project in one ZIP");
      await t.move({ x: 1085, y: 330 }, 0.5);
      await t.zoom({ x: 200, y: 200, width: 880, height: 300 }, 940, 0.6);
      await t.hold(0.6);
      file = t.page.waitForEvent("download");
      await t.click(t.button("↓ Save all"), 0.6, 500);
      await keep(file, "all.zip");
      await t.hold(1.2);
    },
    async l_open(t) {
      for (const file of ["twelfth", "macbeth", "start"]) await t.open(file + ".sss.json");
      await t.page.goto(APP);
      await t.page.waitForTimeout(1000);
      t.place(1010, 258);
      t.say("Next day, your assistant sends a newer version");
      await t.hold(1.7);
      const chooser = t.page.waitForEvent("filechooser");
      await t.click(t.button("↑ Open Project"), 0.7, 100);
      await (await chooser).setFiles(join(DIR, "assistant.sss.json"));
      const box = t.page.getByRole("dialog");
      await box.waitFor();
      await t.page.waitForTimeout(500);
      await t.hold(0.3);
      t.say("Keep both, or replace yours: you decide");
      await t.zoom(box, 760, 0.6);
      await t.hold(2.3);
      await t.click(t.button("Keep both"), 0.6, 300);
      t.shots.pop();
      await t.page.waitForURL(/projects\//);
      await t.page.waitForSelector("[data-line-id]");
      await t.page.waitForTimeout(900);
      await t.zoom(null, 0, 0);
      t.say("The file opens as a project of its own");
      await t.hold(0.6);
      await t.zoom({ x: 0, y: 0, width: 520, height: 60 }, 700, 0.6);
      await t.ring({ x: 50, y: 5, width: 258, height: 40 });
      await t.hold(1.7);
    },
    async m_tabs(t) {
      const id = await t.open("start.sss.json"),
        size = { w: 1040, h: 960, k: 0.594 };
      // Two windows of the same browser. The app refuses to stand in another page, so this header is left out, only here.
      await t.page.route(
        (u) => u.pathname.startsWith("/projects/"),
        async (route) => {
          if (route.request().resourceType() !== "document") return route.continue();
          const answer = await route.fetch(),
            headers = { ...answer.headers() };
          delete headers["x-frame-options"];
          await route.fulfill({ response: answer, headers });
        },
      );
      const win = (label, path) =>
        `<div style="width:618px;height:596px;border-radius:10px;overflow:hidden;background:#fff;box-shadow:0 6px 26px #0003"><div style="background:#d6d3d1;height:26px;padding:5px 14px;font-size:12px">${label}</div><iframe src="/projects/${id}${path}" style="width:${size.w}px;height:${size.h}px;transform:scale(${size.k});transform-origin:0 0"></iframe></div>`;
      await t.page.route("**/two-windows", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `<!DOCTYPE html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;height:100vh;overflow:hidden;background:#e7e5e4;font-family:system-ui}iframe{border:0}</style><div style="display:flex;gap:16px;justify-content:center;padding-top:18px">${win("Script", "")}${win("Casting", "/casting")}</div>`,
        }),
      );
      await t.page.goto(APP + "/two-windows");
      const [script, casting] = [0, 1].map((i) => t.page.frameLocator("iframe").nth(i));
      await script.locator("[data-line-id]").first().waitFor();
      await casting
        .getByLabel(/Actor for Messenger/)
        .first()
        .waitFor();
      await t.page.waitForTimeout(1500);
      const list = casting.getByLabel(/Actor for Messenger/).last();
      await list.evaluate((e) => scrollBy({ top: e.getBoundingClientRect().top - 420, behavior: "instant" }));
      await t.page.waitForTimeout(400);
      t.place(900, 520);
      t.say("Work in two windows, such as Script and Casting");
      await t.hold(1.9);
      const row = script.getByText("Ivy Chen", { exact: true }).last(),
        at = async () => {
          const b = await row.boundingBox();
          return { x: b.x - 10, y: b.y - 4, width: 156, height: 26 };
        };
      const a = await at(),
        c = await list.boundingBox();
      await t.zoom({ x: (a.x + c.x + c.width) / 2 - 100, y: (a.y + c.y) / 2 + 10, width: 200, height: 40 }, 620, 0.7); // the list and the row of the actor
      t.say("What you change in one, the other shows at once");
      await t.click(list, 0.6, 100);
      await list.selectOption({ label: "Ivy Chen" });
      await t.page.waitForTimeout(700);
      await t.hold(0.4);
      await t.ring(await at());
      await t.hold(1.9);
    },
    // ---- When it matters ----
    async n_full(t) {
      // A smaller window, so that the whole message and its button stand in the picture and the camera can rest
      const size = { width: 1020, height: 574 },
        above = async (l) => raise(t, Math.round(((size.height - (await l.boundingBox()).y) / 1020) * 1280) + 14);
      await t.page.clock.setSystemTime(new Date("2027-01-14T18:30:00Z"));
      for (const file of ["twelfth", "macbeth", "start"]) await t.open(file + ".sss.json");
      await t.button("✎ Edit").click();
      await t.page.setViewportSize(size);
      await t.page.waitForTimeout(500);
      await t.at(LAST_CUT, 200);
      // Fill the storage of the browser to the last letter
      await t.page.evaluate(() => {
        for (let size = 1 << 20, i = 0; size >= 1;)
          try {
            localStorage.setItem("full" + i, "x".repeat(size));
            i++;
          } catch {
            size = Math.floor(size / 2);
          }
      });
      const speech = await t.speech(LAST_CUT);
      await t.zoom({ x: 0, y: 0, width: 1020, height: 482 }, 1020, 0);
      t.place(620, 330);
      t.say("Weeks later, one more cut");
      await t.hold(1);
      await t.click(speech.getByRole("button", { name: /cut/i }).first(), 0.7, 700);
      const note = t.page.getByRole("alert").filter({ hasText: "not saved" }),
        get = note.getByRole("button", { name: "Download backup" });
      await above(note);
      t.say("The storage is full: this cut is not saved");
      await t.hold(2.6);
      t.say("Download backup first: the cut is in the file");
      await t.hold(0.6);
      const file = t.page.waitForEvent("download");
      await t.click(get, 0.7, 300);
      await keep(file, "backup.sss.json");
      await t.hold(0.9);
      t.say("Then make room: delete a project you do not need");
      await t.click(t.button("✕ Done"), 0.6, 300);
      await t.click(t.page.locator("a.sss-logo-link"), 0.6, 1300);
      const old = t.page.locator("li", { hasText: "Twelfth Night" }).first();
      await above(note);
      await t.scroll((await t.page.getByText("Locally Cached Projects").boundingBox()).y - 60, 0.5);
      await t.click(old.getByTitle("Delete this project from this app"), 0.6, 300);
      await t.hold(0.5);
      await t.click(t.button("Yes, delete"), 0.5, 600);
      await raise(t, 0);
      t.say("The message goes: now everything is saved");
      await t.move({ x: 640, y: 330 }, 0.4);
      await t.ring(t.page.locator("li", { hasText: "Summer Much Ado" }).first());
      await t.hold(1.8);
    },
    async o_damaged(t) {
      await t.page.clock.setSystemTime(new Date("2027-01-15T18:30:00Z"));
      await t.open("macbeth.sss.json");
      const id = await t.open("backup.sss.json"); // a stored project that can no longer be read
      await t.page.evaluate((id) => {
        const k = "sss_project_" + id;
        localStorage.setItem(k, localStorage.getItem(k).replace('"cuts":[', '"cuts":[7,'));
      }, id);
      await t.page.goto(APP);
      await t.page.waitForTimeout(1000);
      const damaged = t.page.locator("li", { hasText: "(damaged)" });
      await t.zoom({ x: 200, y: 130, width: 880, height: 340 }, 960, 0);
      t.place(880, 470);
      t.say("If the app cannot read a project, it says so");
      await t.ring(damaged);
      await t.hold(2.2);
      await t.ring(null);
      t.say("Then open your last backup, and Replace");
      await t.hold(0.4);
      const chooser = t.page.waitForEvent("filechooser");
      await t.click(t.button("↑ Open Project"), 0.7, 100);
      await (await chooser).setFiles(join(FILES, "backup.sss.json"));
      const ask = t.page.getByRole("dialog");
      await ask.waitFor();
      await t.page.waitForTimeout(400);
      await t.zoom(ask, 720, 0.5);
      await t.hold(1.3);
      await t.click(t.button("Replace"), 0.6, 300);
      t.shots.pop();
      await t.page.waitForURL(/projects\//);
      await t.page.waitForSelector("[data-line-id]");
      await t.page.waitForTimeout(900);
      await t.at(LAST_CUT, 260);
      await t.zoom(null, 0, 0);
      t.say("All is back, your last cut too");
      await t.hold(0.4);
      const speech = await t.speech(LAST_CUT);
      await t.zoom(speech, 760, 0.7);
      await t.ring(speech);
      await t.hold(2);
    },
  },
});
