import { film, APP } from "../kit.mjs";
import { readFileSync } from "node:fs";

// ---- The phone: a second browser with a real touch screen. The film shows its pictures, taken anew at each change. ----
const SIZE = { width: 390, height: 650 },
  K = 0.92,
  W = SIZE.width * K,
  H = SIZE.height * K,
  LEFT = 640 - W / 2,
  TOP = 21,
  ZONE = "America/New_York";
/** A box on the phone, as a box in the picture */
const on = (b) => ({ x: LEFT + b.x * K, y: TOP + b.y * K, width: b.width * K, height: b.height * K });

/** Opens the phone with a project file, in the state in which the scene before left it. Not filmed. */
async function phone(t, file, { near = null } = {}) {
  const context = await t.page.context().browser().newContext({
    viewport: SIZE,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    colorScheme: "light",
    acceptDownloads: true,
    timezoneId: ZONE,
  });
  await context.addInitScript(() =>
    addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = ".animate-shakespeare-in{display:none!important}";
      document.head?.append(s);
    }),
  );
  const p = await context.newPage();
  p.setDefaultTimeout(15000);
  await p.goto(APP);
  await p.waitForTimeout(700);
  await t.page.setContent(
    `<!DOCTYPE html><meta charset="utf-8"><body style="margin:0;height:100vh;overflow:hidden;background:#e7e5e4"><div style="position:absolute;left:${LEFT - 10}px;top:${TOP - 13}px;width:${W + 20}px;height:${H + 26}px;border-radius:30px;background:#1c1917;box-shadow:0 10px 40px #0003"></div><div style="position:absolute;left:${LEFT}px;top:${TOP}px;width:${W}px;height:${H}px;border-radius:8px;overflow:hidden;background:#fff"><img style="width:100%;height:100%;display:block"><i style="position:absolute;width:40px;height:40px;margin:-20px;border-radius:50%;background:#44403c55;box-shadow:0 0 0 2px #fffc;display:none"></i></div>`,
  );
  t.pointer(false);
  const ms = (n) => p.waitForTimeout(n);
  const touch = async (at) => {
    await t.page.evaluate(
      ([at, k]) => {
        const dot = document.querySelector("i");
        dot.style.display = at ? "" : "none";
        if (at) {
          dot.style.left = `${at.x * k}px`;
          dot.style.top = `${at.y * k}px`;
        }
      },
      [at, K],
    );
  };
  const f = {
    p,
    ms,
    touch,
    async show() {
      const shot = await p.screenshot({ type: "jpeg", quality: 92 });
      await t.page.evaluate(
        async (src) => {
          const img = document.querySelector("img");
          img.src = src;
          await img.decode();
        },
        "data:image/jpeg;base64," + shot.toString("base64"),
      );
    },
    /** The camera: "top" or "bottom" of the phone, or a height; `width` as in t.zoom. null: the whole phone */
    async look(where, seconds = 0.6, width = 800) {
      if (where === null) return t.zoom(null, 0, seconds);
      const h = (width * 9) / 16,
        y = where === "top" ? 0 : where === "bottom" ? TOP + H + 17 - (638 * width) / 1280 : where;
      return t.zoom({ x: 640, y: y + h * 0.42, width: 0, height: 0 }, width, seconds);
    },
    /** Tap: the finger stands there, then the real tap, then what the app shows. `then`: a new caption at that moment */
    async tap(l, then = null, wait = 450, before = 0.35) {
      const b = await l.boundingBox();
      await touch({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
      await t.hold(before);
      await l.tap();
      await ms(wait);
      if (then !== null) t.say(then);
      await f.show();
      await t.frame(4);
      await touch(null);
      await t.frame();
    },
    async tapAt(x, y, wait = 400) {
      await touch({ x, y });
      await t.hold(0.35);
      await p.touchscreen.tap(x, y);
      await ms(wait);
      await f.show();
      await t.frame(4);
      await touch(null);
      await t.frame();
    },
    /** One movement of the finger; the page runs on a little, as on a real phone. `el`: something that scrolls by itself */
    async flick(pixels, seconds = 0.8, { el = null, x = 300, y = pixels > 0 ? 500 : 230, sideways = false } = {}) {
      let done = 0;
      const n = Math.round(seconds * 30),
        at = { x, y };
      for (let i = 1; i <= n; i++) {
        const u = i / n,
          d = Math.round(pixels * (1 - (1 - u) ** 3)),
          step = d - done;
        done = d;
        if (el)
          await el.evaluate(
            (e, [s, side]) => {
              side ? (e.scrollLeft += s) : (e.scrollTop += s);
            },
            [step, sideways],
          );
        else await p.evaluate((s) => scrollBy({ top: s, behavior: "instant" }), step);
        await touch(u <= 0.3 ? (sideways ? { x: at.x - d, y } : { x, y: at.y - d }) : null);
        await f.show();
        await t.frame();
      }
      await ms(200);
      await f.show();
    },
    /** Swipe until something stands `y` below the top */
    async bring(l, y, { most = 520, seconds = 0.8, pause = 0.05 } = {}) {
      const all = (await l.boundingBox()).y - y,
        n = Math.max(1, Math.ceil(Math.abs(all) / most));
      for (let i = 0; i < n; i++) {
        const left = (await l.boundingBox()).y - y;
        await f.flick(Math.round(left / (n - i)), seconds);
        if (i < n - 1) await t.hold(pause);
      }
    },
    speech: (id) => p.locator(`[data-unit-id="${id}"]`).first(),
    tool: (name) => p.locator("header").getByRole("button", { name }).first(),
    /** Where words stand in a line: { x, y, right } on the phone */
    words: (line, words) =>
      p.evaluate(
        ([line, words]) => {
          const e = [...document.querySelectorAll("[data-line-text]")].find((x) => x.textContent.includes(line)),
            k = document.createTreeWalker(e, 4);
          for (let n = k.nextNode(); n; n = k.nextNode()) {
            const i = n.textContent.indexOf(words);
            if (i < 0) continue;
            const r = document.createRange();
            r.setStart(n, i);
            r.setEnd(n, i + words.length);
            const b = r.getBoundingClientRect();
            return { x: b.left, y: b.top + b.height / 2, right: b.right };
          }
        },
        [line, words],
      ),
    /** Touch and hold a word, then pull on to the end of `to`. The test browser has no handles for this: the selection is set as a finger would set it. */
    async select(word, to = null, caption = null) {
      const set = (a, z) =>
        p.evaluate(
          ([a, z]) => {
            const place = (q) => {
              const c = document.caretRangeFromPoint(q.x, q.y);
              return [c.startContainer, c.startOffset];
            };
            const [x, i] = place(a),
              [y, j] = place(z);
            getSelection().setBaseAndExtent(x, i, y, j);
          },
          [a, z],
        );
      const from = { x: word.x + 1, y: word.y },
        middle = { x: (word.x + word.right) / 2, y: word.y + 3 };
      await touch(middle);
      await t.hold(0.5);
      await p.touchscreen.tap(middle.x, middle.y);
      await ms(150);
      await set(from, { x: word.right - 0.5, y: word.y });
      await ms(300);
      if (caption) t.say(caption);
      await f.show();
      await t.hold(0.5);
      if (to) {
        const start = { x: word.right, y: word.y + 12 };
        await touch(start);
        await t.hold(0.2);
        await t.glide(1.3, async (e) => {
          const at = { x: start.x + (to.right - start.x) * e, y: word.y + (to.y - word.y) * e };
          await touch({ x: at.x, y: at.y + 12 });
          await set(from, { x: Math.max(at.x - 0.5, 60), y: at.y });
          await ms(20);
          await f.show();
        });
        await set(from, { x: to.right - 0.5, y: to.y });
        await ms(300);
        await f.show();
        await t.hold(0.3);
      }
      await touch(null);
      await t.frame(3);
    },
    async type(text, frames = 3) {
      for (const c of text) {
        await p.keyboard.type(c);
        await f.show();
        await t.frame(frames);
      }
    },
    async key(name, wait = 400) {
      await p.keyboard.press(name);
      await ms(wait);
      await f.show();
      await t.frame(3);
    },
    /** Frame something on the phone in amber; null takes it away */
    async ring(target) {
      await t.ring(target ? on("width" in target ? target : await target.boundingBox()) : null);
    },
    /** Keep the project, the tool and the place for the next scene */
    async leave(name, unit = null) {
      const [project, y, tool, bar] = await p.evaluate(() => [
        JSON.parse(localStorage.getItem("sss_project_" + location.pathname.split("/")[2])),
        scrollY,
        document.querySelector("header .overflow-x-auto button.bg-white")?.textContent ?? null,
        document.querySelector("header .overflow-x-auto")?.scrollLeft ?? 0,
      ]);
      t.save(project, name + ".sss.json");
      t.save({ y, tool, bar, unit }, name + ".view.json");
      await context.close();
      t.pointer(true);
    },
  };
  if (file) {
    const [chooser] = await Promise.all([
      p.waitForEvent("filechooser"),
      p
        .getByRole("button", { name: /Open Project/ })
        .first()
        .tap(),
    ]);
    await chooser.setFiles(t.path(file + ".sss.json"));
    await p.waitForURL(/\/projects\//);
    await p.waitForSelector("[data-line-id]");
    await ms(900);
    const view = JSON.parse(readFileSync(t.path(file + ".view.json")));
    if (view.unit) {
      await p.getByRole("button", { name: /≡ (Info|On Stage)/ }).tap();
      await ms(300);
      await p.getByRole("button", { name: view.unit, exact: true }).last().tap();
      await ms(300);
      await p.getByRole("button", { name: "✕ Close" }).tap();
      await ms(300);
    }
    if (view.tool) {
      await p.getByRole("button", { name: "Script controls menu" }).tap();
      await ms(300);
      await p.getByRole("button", { name: "✎ Edit" }).last().tap();
      await ms(400);
      await p.locator("header .overflow-x-auto button").filter({ hasText: view.tool }).first().tap();
      await ms(400);
    }
    await p.evaluate(({ y, bar }) => {
      scrollTo({ top: y, behavior: "instant" });
      const b = document.querySelector("header .overflow-x-auto");
      if (b) b.scrollLeft = bar;
    }, view);
    await ms(500);
  }
  await f.show();
  if (near) await f.look(near, 0);
  return f;
}
const strip = (f) => f.p.locator(".no-print.fixed.top-14 button").nth(1);
const inList = (f, name) => f.p.locator(".no-print.fixed.top-14 .absolute button").filter({ hasText: name });

await film({
  dir: import.meta.dirname,
  number: 11,
  title: "On your phone",
  subtitle: "Othello, on the way to rehearsal",
  next: "Advanced editing",
  after: { k_back: "j_save" },
  scenes: {
    async a_open(t) {
      const f = await phone(t, null);
      const button = f.p.getByRole("button", { name: /Open Project/ }).first();
      t.say("On the way to rehearsal, in your phone’s browser");
      await t.hold(1.9);
      await f.look("top", 0.6);
      t.say("↑ Open Project: the file you saved and sent yourself");
      await t.hold(1.7);
      const b = await button.boundingBox();
      await f.touch({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
      await t.hold(0.6);
      const [chooser] = await Promise.all([f.p.waitForEvent("filechooser"), button.tap()]);
      await chooser.setFiles(t.path("0-computer.sss.json"));
      await f.p.waitForSelector("[data-line-id]");
      await f.ms(1200);
      await f.touch(null);
      await f.show();
      await t.hold(0.5);
      t.say("Your cuts are in it: Act 1 is 4% shorter");
      await f.ring({ x: 105, y: 109, width: 120, height: 16 });
      await t.hold(2);
      await f.ring(null);
      await f.leave("1");
    },
    async b_scene(t) {
      const f = await phone(t, "1", { near: "top" }),
        { p } = f;
      t.say("Tap the strip, and pick a scene");
      await t.hold(0.8);
      await f.tap(strip(f));
      await t.hold(0.4);
      const list = p.locator(".no-print.fixed.top-14 .absolute"),
        target = inList(f, "ACT 4 · Scene 3");
      await f.flick(200, 0.8, { el: list, y: 290, x: 260 });
      await t.hold(0.3);
      await f.tap(target, "Tonight: Emilia, Desdemona and the willow song", 900);
      await t.hold(2);
      t.say("☰, then ✎ Edit: now you can cut");
      await t.hold(0.3);
      await f.tap(p.getByRole("button", { name: "Script controls menu" }));
      await t.hold(0.5);
      await f.tap(p.getByRole("button", { name: "✎ Edit" }).last());
      await t.hold(1.7);
      await f.leave("2");
    },
    async c_word(t) {
      const f = await phone(t, "2", { near: "top" }),
        { p } = f;
      t.say("“Incontinent” means “at once” here");
      await t.hold(0.4);
      await f.bring(f.speech("sp-2990"), 290);
      await t.hold(0.2);
      const w = await f.words("He says he will return", "incontinent");
      await f.ring({ x: w.x + 3, y: w.y - 8, width: w.right - w.x - 4, height: 16 });
      await t.hold(1.8);
      await f.ring(null);
      t.say("Touch and hold the word, then ✂ Cut selection");
      await f.look("bottom", 0.6);
      await f.select(w);
      await t.hold(0.7);
      await f.tap(p.getByRole("button", { name: "✂ Cut selection" }));
      await t.hold(0.7);
      t.say("+ Insert: tap what you cut, and type");
      await f.look("top", 0.6);
      await f.tap(f.tool("+ Insert"));
      await t.hold(0.4);
      await f.look("bottom", 0.6);
      await t.hold(0.2);
      await f.tap(p.locator("del", { hasText: "incontinent" }));
      await t.hold(0.3);
      await f.type("at once");
      await t.hold(0.2);
      await f.tap(p.getByRole("button", { name: "Save", exact: true }));
      t.say("The old word is struck out, the new one is green");
      await t.hold(2.3);
      await f.leave("3");
    },
    async d_passage(t) {
      const f = await phone(t, "3", { near: "bottom" }),
        { p } = f;
      t.say("Next: the talk about Lodovico can go");
      await t.hold(0.4);
      await f.look("top", 0.6);
      await f.tap(f.tool(/Cut$/));
      await f.bring(f.speech("sp-3015"), 235);
      await t.hold(1);
      t.say("Hold the first word, then pull to the last");
      await f.look("bottom", 0.6);
      const a = await f.words("This Lodovico is", "This"),
        z = await f.words("barefoot to Palestine", "lip.");
      await f.select(a, z);
      await t.hold(0.3);
      await f.tap(p.getByRole("button", { name: "✂ Cut selection" }), "Five lines less, across four speeches");
      await t.hold(2);
      await f.leave("4");
    },
    async e_speech(t) {
      const f = await phone(t, "4", { near: "bottom" });
      t.say("Desdemona asks the same question twice");
      await t.hold(0.4);
      const first = f.speech("sp-3050"),
        second = f.speech("sp-3055");
      await f.look("bottom", 0.3, 900);
      await f.bring(first, 199, { most: 620, seconds: 0.75 });
      await f.ring(first);
      await t.hold(1);
      await f.ring(second);
      await t.hold(1.1);
      await f.ring(null);
      t.say("Cut a whole speech with ✂ cut beside the name");
      await t.hold(1.1);
      await f.tap(second.getByRole("button", { name: "✂ cut" }));
      await t.hold(1.7);
      await f.leave("5");
    },
    async f_restore(t) {
      const f = await phone(t, "5");
      await f.look("bottom", 0, 900);
      const speech = f.speech("sp-3073");
      t.say("Emilia’s big speech is cut. You want it back");
      await t.hold(0.4);
      await f.look("top", 0.5);
      await f.bring(speech, 150);
      await t.hold(0.8);
      t.say("↺ Restore, then ↩ restore beside her name");
      await t.hold(1.1);
      await f.tap(f.tool(/Restore/));
      await t.hold(0.7);
      await f.tap(speech.getByRole("button", { name: /restore/ }), "All 20 lines are spoken again");
      await f.ring(speech.getByText("(20L)"));
      await t.hold(1.9);
      await f.ring(null);
      await t.hold(0.3);
      await f.leave("6");
    },
    async g_enter(t) {
      const f = await phone(t, "6", { near: "top" }),
        { p } = f,
        enter = f.speech("Oth-stg-94"),
        exit = f.speech("Oth-stg-95");
      t.say("Who enters? Tap ⊕ Edit SDs: the stage directions");
      await t.hold(0.4);
      await f.bring(enter, 135, { most: 1100, seconds: 0.5, pause: 0 });
      await f.tap(f.tool(/Edit SDs/));
      await f.bring(enter, 160, { seconds: 0.4 });
      await t.hold(0.6);
      t.say("No one plays the attendants: tap their name");
      await t.hold(0.9);
      await f.tap(enter.getByRole("button", { name: /Attendants/ }));
      await t.hold(1);
      t.say("✎ changes the words of the direction, too");
      await f.tap(enter.getByRole("button", { name: "✎" }));
      const box = enter.locator("textarea");
      const b = await box.boundingBox();
      await t.hold(0.3);
      await box.evaluate((e) => e.setSelectionRange(e.value.length, e.value.length));
      await f.touch({ x: b.x + 80, y: b.y + b.height - 14 });
      await t.hold(0.35);
      await f.touch(null);
      for (let i = 0; i < ", Emilia, and Attendants.".length; i++) {
        await p.keyboard.press("Backspace");
        await f.show();
        await t.frame(i < 3 ? 4 : 1);
      }
      await f.type(" and Emilia.");
      await t.hold(0.3);
      t.say("✓ saves the new words, ✕ drops them");
      await t.hold(0.9);
      await f.tap(enter.getByRole("button", { name: "Save" }));
      await t.hold(1.5);
      t.say("The attendants do not exit, either");
      await f.bring(exit, 230);
      await t.hold(0.6);
      await f.tap(exit.getByRole("button", { name: /Attendants/ }));
      await t.hold(1.2);
      await f.leave("7");
    },
    async h_info(t) {
      const f = await phone(t, "7", { near: "top" }),
        { p } = f,
        panel = (name) => p.getByRole("button", { name, exact: true }).last();
      t.say("≡ Info, then On Stage: who is in the scene?");
      await t.hold(0.7);
      await f.tap(p.getByRole("button", { name: "≡ Info" }));
      await t.hold(0.3);
      await f.look("bottom", 0.6);
      await t.hold(0.4);
      await f.tap(panel("On Stage"), "Four characters and their actors, no attendants");
      await t.hold(2.2);
      t.say("Info, Time: how long the whole play lasts now");
      await f.tap(panel("Info"));
      await t.hold(0.2);
      await f.tap(panel("Time"));
      await t.hold(1.9);
      t.say("Back to Lines, then ✕ Close");
      await t.hold(0.3);
      await f.tap(panel(/^Lines/));
      await t.hold(0.6);
      await f.tap(p.getByRole("button", { name: "✕ Close" }));
      await t.hold(0.6);
      await f.leave("8");
    },
    async i_clean(t) {
      const f = await phone(t, "8", { near: "bottom" }),
        { p } = f,
        bar = p.locator("header .overflow-x-auto");
      t.say("Swipe the red bar to the end, then ✕ Done");
      await t.hold(0.4);
      await f.look("top", 0.5);
      await f.flick(1000, 1, { el: bar, sideways: true, x: 330, y: 28 });
      await t.hold(0.3);
      await f.tap(f.tool("✕ Done"), "A reminder to save a file. First, read the scene", 600);
      await f.look("bottom", 0.5);
      await t.hold(1.7);
      await f.tap(p.getByLabel("Dismiss"));
      t.say("Tap ≡ ▾ in the bar, then Clean");
      await f.look("top", 0.5);
      await t.hold(0.2);
      await f.tap(p.locator("header button", { hasText: "▾" }));
      await t.hold(0.6);
      await f.tap(p.locator("header").getByRole("button", { name: "Clean" }), "The scene as it will be played", 800);
      await t.hold(0.5);
      await f.look("bottom", 0.5);
      await t.hold(0.6);
      await f.flick(400, 1.3);
      await t.hold(0.7);
      await f.flick(400, 1.3);
      await t.hold(0.7);
      await f.flick(330, 1.2);
      await t.hold(1);
      await f.leave("9");
    },
    async j_save(t) {
      const f = await phone(t, "9", { near: "bottom" }),
        { p } = f;
      await p.locator("header button", { hasText: "▾" }).tap();
      await p.locator("header").getByRole("button", { name: "Clean" }).tap();
      await f.ms(700);
      await p.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), JSON.parse(readFileSync(t.path("9.view.json"))).y);
      await f.ms(400);
      await f.show();
      t.say("⚙, then Save Project: a file to send back");
      await t.hold(0.4);
      await f.look("top", 0.5);
      await t.hold(0.4);
      await f.tap(p.getByRole("button", { name: "Open settings" }), null, 600);
      await f.look("bottom", 0.6);
      await t.hold(0.5);
      const save = p.getByRole("button", { name: /Save Project/ }),
        [download] = await Promise.all([p.waitForEvent("download"), f.tap(save, null, 700)]);
      await download.saveAs(t.made("from-phone.sss.json"));
      await t.hold(0.3);
      t.say("Your changes are only on the phone: send the file");
      await t.hold(2.4);
      await p.context().close();
      t.pointer(true);
    },
    async k_back(t) {
      const cdp = await t.page.context().newCDPSession(t.page);
      await cdp.send("Emulation.setTimezoneOverride", { timezoneId: ZONE });
      await t.open("0-computer.sss.json");
      await t.page.goto(APP);
      await t.page.waitForTimeout(900);
      t.place(760, 420);
      t.say("Back at the computer: open the phone’s file");
      await t.hold(1.2);
      const [chooser] = await Promise.all([
        t.page.waitForEvent("filechooser"),
        t.click(t.page.getByRole("button", { name: /Open Project/ }).first(), 0.7, 100),
      ]);
      await chooser.setFiles(t.path("from-phone.sss.json"));
      const d = t.page.getByRole("dialog");
      await d.waitFor();
      await t.page.waitForTimeout(400);
      t.say("It is newer: Replace puts it in the old one’s place");
      await t.zoom(d, 720, 0.5);
      await t.hold(2.1);
      await t.click(d.getByRole("button", { name: "Replace" }), 0.5, 200);
      t.shots.pop();
      t.shots.at(-1)[1] = 9;
      await t.page.waitForSelector("[data-line-id]");
      await t.page.waitForTimeout(1200);
      await t.zoom(null, 0, 0);
      const desk = { p: t.page },
        list = t.page.locator(".no-print.fixed.top-14 .absolute");
      t.say("Now the computer has the changes, too");
      await t.hold(0.2);
      await t.click(strip(desk), 0.6, 400);
      await t.move({ x: 200, y: 260 }, 0.3);
      await t.glide(0.6, (e) =>
        list.evaluate((l, y) => {
          l.scrollTop = y;
        }, 220 * e),
      );
      await t.click(inList(desk, "ACT 4 · Scene 3"), 0.5, 1000);
      await t.move({ x: 640, y: 420 }, 0.3);
      await t.scroll(430, 1);
      await t.zoom({ x: 0, y: 90, width: 600, height: 400 }, 860, 0.6);
      await t.hold(2.2);
    },
  },
});
