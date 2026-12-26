import { film, APP } from "../kit.mjs";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const wait = (t, ms) => t.page.waitForTimeout(ms);
const strip = (t) => t.page.locator(".no-print.fixed.top-14 button").nth(1);
const inList = (t, name) => t.page.locator(".no-print.fixed.top-14 .absolute button").filter({ hasText: name });
const menu = (t) => t.page.getByRole("button", { name: /^Script/ }).first();
const inMenu = (t, name) => t.page.locator("header").getByRole("button", { name });
/** Not filmed: stand at the beginning of a scene */
const goTo = async (t, name) => {
  await strip(t).click();
  await inList(t, name).click();
  await wait(t, 900);
};
/** Click, and change the caption at the moment of the click */
const clickTo = async (t, target, caption, seconds, ms) => {
  const { mouse } = t.page,
    up = mouse.up;
  mouse.up = async (...a) => {
    await up.apply(mouse, a);
    mouse.up = up;
    t.say(caption);
  };
  await t.click(target, seconds, ms);
};
/** A box on the screen for the camera */
const box = (x, y, width, height) => ({ x, y, width, height });

await film({
  dir: import.meta.dirname,
  number: 2,
  title: "Find your way",
  subtitle: "A first look at Macbeth",
  next: "Cut and rewrite",
  scenes: {
    async start(t) {
      await t.page.goto(APP);
      await wait(t, 900);
      t.place(1130, 560);
      t.say("38 plays: pick yours");
      await t.hold(1.4);
      await t.scroll(400, 1.1);
      await clickTo(t, t.page.getByRole("button", { name: "Macbeth", exact: true }), "Give your production a name", 0.7, 500);
      await t.zoom(t.page.getByRole("dialog"), 760, 0.6);
      await t.hold(0.4);
      await t.type("Summer Macbeth");
      await t.hold(0.6);
      await t.zoom(null, 0, 0.5);
      await clickTo(t, t.page.getByRole("button", { name: "Create project" }), "The whole play opens, ready to read", 0.4, 3000);
      await t.move({ x: 700, y: 470 }, 0.6);
      await t.hold(1.6);
    },
    async scenes(t) {
      await t.open("summer.sss.json");
      t.place(700, 470);
      t.say("The strip shows which scene you are in");
      await t.hold(0.2);
      await t.zoom(box(0, 56, 600, 28), 640);
      await t.ring(box(4, 60, 200, 20));
      await t.hold(1.5);
      await t.ring(null);
      await clickTo(t, strip(t), "Click it, and pick a scene to go there", 0.6);
      await t.hold(1.5);
      await t.click(inList(t, "ACT 1 · Scene 5"), 0.6, 1000);
      await t.zoom(null, 0, 0.6);
      await t.move({ x: 480, y: 250 }, 0.5);
      await t.hold(0.7);
      t.say("Click a heading to fold a scene away");
      await t.hold(0.3);
      const heading = t.page.locator("[id^=scene-]").nth(4).locator("button").first();
      await t.click(heading, 0.6, 700);
      await t.hold(1.5);
      await t.click(heading, 0.1, 700);
      await t.hold(0.7);
    },
    async focus(t) {
      await t.open("summer.sss.json");
      await goTo(t, "ACT 1 · Scene 5");
      t.place(200, 108);
      t.say("Work on one scene: click the small circle");
      await t.hold(0.45);
      await t.zoom(box(0, 56, 400, 28), 560);
      await t.hold(0.7);
      await t.click(t.page.getByTitle("Focus on current scene"), 0.6, 700);
      await t.hold(0.6);
      t.say("Now only this scene is shown and counted");
      await t.zoom(null);
      await t.move({ x: 960, y: 420 }, 0.6);
      await t.hold(1.7);
      t.say("Click it again for the whole play");
      await t.click(t.page.getByTitle("Exit focus"), 0.8, 900);
      await t.hold(1.2);
    },
    async part(t) {
      await t.open("summer.sss.json");
      await goTo(t, "ACT 2 · Scene 2");
      await t.at("I have done the deed.", 210);
      t.place(900, 470);
      t.say("See one part: click the name");
      await t.hold(1.1);
      await clickTo(
        t,
        t.page.locator(".w-72").getByText("Lady Macbeth", { exact: true }),
        "Only her speeches and stage directions",
        0.7,
        900,
      );
      await t.hold(1.3);
      await t.move({ x: 860, y: 470 }, 0.4);
      await t.scroll(620, 1.8);
      await t.hold(0.6);
      await clickTo(t, strip(t), "Scenes without her are grey", 0.7, 400);
      await t.zoom(box(0, 200, 400, 20), 800, 0.6);
      await t.hold(1.8);
      await t.zoom(null, 0, 0.5);
      await t.click(strip(t), 0.2, 300);
      t.say("Clear filter brings the others back");
      await t.click(t.button("Clear filter"), 0.8, 900);
      await t.hold(1.3);
    },
    async stage(t) {
      await t.open("summer.sss.json");
      await goTo(t, "ACT 3 · Scene 3");
      await t.at("Who did strike out the light?", 330);
      t.place(900, 420);
      t.say("On Stage lists who is in the scene");
      await t.hold(0.4);
      await t.click(t.page.getByRole("button", { name: "On Stage", exact: true }), 0.7, 400);
      await t.move({ x: 930, y: 250 }, 0.5);
      await t.ring(box(1002, 128, 170, 156));
      await t.hold(1.4);
      await t.ring(null);
      t.say("Read on, and the list follows");
      await t.scroll(690, 1.8);
      await wait(t, 500);
      await t.hold(0.2);
      await t.zoom(box(980, 90, 300, 260), 720, 0.7);
      await t.hold(1.5);
    },
    async find(t) {
      // The camera needs the page to stand still: Find goes to a match at once instead of gliding there
      await t.page.addInitScript(() => {
        const go = Element.prototype.scrollIntoView;
        Element.prototype.scrollIntoView = function (o) {
          return go.call(this, typeof o === "object" ? { ...o, behavior: "instant" } : o);
        };
      });
      await t.open("summer.sss.json");
      t.place(980, 300);
      t.say("Find a line: click the magnifying glass");
      await t.hold(0.7);
      await t.click(t.page.getByTitle(/^Find in script/), 0.7, 500);
      await t.type("what's done", 3);
      await wait(t, 900);
      await t.hold(0.6);
      t.say("A plain ' finds the printed ’ as well");
      await t.zoom(box(0, 0, 600, 20), 780);
      await t.hold(2);
      t.say("Enter goes to the next match");
      await t.zoom(null, 0, 0.5);
      const count = await t.page
        .getByPlaceholder("Find in script…")
        .locator("xpath=following-sibling::span")
        .first()
        .boundingBox();
      await t.ring(count);
      await t.hold(0.7);
      await t.key("Enter", 1200);
      await t.hold(1.8);
    },
    async views(t) {
      await t.open("trimmed.sss.json");
      await goTo(t, "ACT 1 · Scene 6");
      await t.at("See, see our honored hostess!", 200);
      t.place(560, 330);
      await t.zoom(box(0, 0, 600, 20), 860, 0);
      t.say("After cutting: Standard shows the cuts struck out");
      await t.hold(1.9);
      await t.click(menu(t), 0.6, 300);
      await t.hold(0.7);
      await clickTo(t, inMenu(t, "Clean"), "Clean shows only what will be spoken", 0.5, 900);
      await t.move({ x: 620, y: 330 }, 0.4);
      await t.hold(1.4);
      await t.click(menu(t), 0.6, 300);
      await clickTo(t, inMenu(t, "Side by side"), "Side by side: your version and the original", 0.5, 1200);
      await t.zoom(null, 0, 0.6);
      await t.move({ x: 610, y: 540 }, 0.4);
      await t.hold(1.4);
      await clickTo(t, menu(t), "Line numbers: on or off", 0.6, 300);
      await t.hold(0.3);
      await t.click(inMenu(t, /Line numbers/), 0.5, 500);
      await t.hold(0.4);
      await t.click({ x: 610, y: 440 }, 0.5, 300);
      await t.hold(1.2);
    },
    async phone(t) {
      const context = await t.page
        .context()
        .browser()
        .newContext({
          viewport: { width: 375, height: 667 },
          deviceScaleFactor: 3,
          isMobile: true,
          hasTouch: true,
          colorScheme: "light",
        });
      const p = await context.newPage();
      p.setDefaultTimeout(15000);
      await p.goto(APP);
      const [chooser] = await Promise.all([
        p.waitForEvent("filechooser"),
        p
          .getByRole("button", { name: /Open Project/ })
          .first()
          .click(),
      ]);
      await chooser.setFiles(t.path("summer.sss.json"));
      await p.waitForURL(/\/projects\//);
      await p.waitForSelector("[data-line-id]");
      await p.waitForTimeout(1000);
      // The phone shows real pictures of the app at the size of a phone
      await t.page.setContent(
        `<!DOCTYPE html><meta charset="utf-8"><body style="margin:0;height:100vh;background:#e7e5e4;display:grid;place-items:start center"><div style="position:relative;margin-top:16px;border:11px solid #1c1917;border-radius:38px;overflow:hidden;width:334px;height:594px;background:#fff"><img style="width:334px;height:594px;display:block"><i style="position:absolute;width:34px;height:34px;margin:-17px;border-radius:50%;background:#dc262666;display:none"></i></div>`,
      );
      t.pointer(false);
      const show = async (tap) => {
        const shot = await p.screenshot({ type: "jpeg", quality: 92 });
        await t.page.evaluate(
          async ([src, tap]) => {
            const [img, dot] = document.querySelector("div").children;
            img.src = src;
            await img.decode();
            dot.style.display = tap ? "" : "none";
            if (tap) {
              dot.style.left = `${(tap.x * 334) / 375}px`;
              dot.style.top = `${(tap.y * 334) / 375}px`;
            }
          },
          ["data:image/jpeg;base64," + shot.toString("base64"), tap ?? null],
        );
      };
      const tap = async (l) => {
        const b = await l.boundingBox(),
          at = { x: b.x + Math.min(b.width / 2, 60), y: b.y + b.height / 2 };
        await show(at);
        await t.hold(0.35);
        await l.tap();
        await p.waitForTimeout(700);
        await show();
      };
      await show();
      t.say("It also works on a phone: see video 11");
      await t.hold(1.3);
      await tap(p.locator(".no-print.fixed.top-14 button").nth(1));
      await t.hold(0.7);
      await tap(p.locator(".no-print.fixed.top-14 .absolute button").filter({ hasText: "ACT 1 · Scene 5" }));
      await t.hold(0.8);
      let done = 0;
      await t.glide(1.3, async (e) => {
        const at = Math.round(420 * e);
        await p.evaluate((d) => scrollBy({ top: d, behavior: "instant" }), at - done);
        done = at;
        await show();
      });
      await t.hold(0.6);
      await context.close();
      t.pointer(true);
    },
    async themes(t) {
      await t.open("summer.sss.json");
      await goTo(t, "ACT 5 · Scene 1");
      await t.at("Out, damned spot, out, I say!", 150);
      t.place(900, 420);
      const theme = async (name, caption, close) => {
        const d = t.page.getByRole("dialog");
        await t.click(t.page.getByTitle("Settings"), 0.6, 500);
        if (close) {
          await t.zoom(d.getByRole("button", { name: "1602" }).locator("xpath=.."), 640, 0.6);
          await t.hold(0.9);
        } else await t.hold(0.3);
        await clickTo(t, d.getByRole("button", { name }), caption, 0.5, 900);
        await t.hold(0.4);
        if (close) await t.zoom(null, 0, 0.5);
        await t.click(d.getByRole("button", { name: /close/i }), 0.4, 500);
        await t.move({ x: 860, y: 480 }, 0.4);
      };
      t.say("⚙ Settings: a Light, a Dark and a 1602 theme");
      await t.hold(0.6);
      await theme("Dark", "Dark, for a dark rehearsal room", true);
      await t.hold(0.7);
      await theme("1602", "1602 looks like a page from an old book");
      await t.hold(0.3);
      await t.zoom(box(0, 80, 600, 300), 860, 0.8);
      await t.scroll(230, 2);
      await t.hold(1);
    },
    async guide(t) {
      // The real text of the user guide, as a page
      const text = execFileSync("pandoc", ["-f", "gfm", "-t", "html", join(import.meta.dirname, "../../../docs/USER_GUIDE.md")], {
          encoding: "utf8",
          maxBuffer: 1e8,
        }),
        file = t.made("guide.html");
      writeFileSync(
        file,
        `<!DOCTYPE html><meta charset="utf-8"><title>User Guide</title><style>body{margin:0 auto;padding:44px 0 80px;width:860px;font:16px/1.55 system-ui,sans-serif;color:#292524;background:#fff}h1,h2{border-bottom:1px solid #e7e5e4;padding-bottom:8px}table{border-collapse:collapse}td,th{border:1px solid #e7e5e4;padding:7px 13px}thead{display:none}blockquote{margin:0;padding:0 16px;border-left:4px solid #e7e5e4;color:#78716c}a{color:#b45309;text-decoration:none}hr{border:0;border-top:1px solid #e7e5e4}</style>${text}`,
      );
      await t.page.goto("file://" + file);
      await wait(t, 400);
      t.pointer(false);
      t.say("Need help? The user guide explains the whole app");
      await t.hold(1.7);
      const head = t.page.getByText("I want to…"),
        table = t.page.locator("table").first();
      await t.scroll((await head.boundingBox()).y - 60, 0.9);
      const h = await head.boundingBox(),
        b = await table.boundingBox();
      await t.zoom(box(b.x, h.y, b.width, b.y + b.height - h.y), 900, 0.6);
      t.say("It is on GitHub, in docs/USER_GUIDE.md");
      await t.hold(2.2);
    },
    async version(t) {
      // The home page in a narrow window: there the version stands alone, and the name of a person stays outside the picture. The film shows real pictures of it.
      const w = 452,
        h = 254,
        k = 1280 / w,
        context = await t.page
          .context()
          .browser()
          .newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 7, colorScheme: "light" });
      const p = await context.newPage();
      p.setDefaultTimeout(15000);
      await p.goto(APP);
      const [chooser] = await Promise.all([
        p.waitForEvent("filechooser"),
        p
          .getByRole("button", { name: /Open Project/ })
          .first()
          .click(),
      ]);
      await chooser.setFiles(t.path("summer.sss.json"));
      await p.waitForURL(/\/projects\//);
      await p.waitForSelector("[data-line-id]");
      await p.goto(APP);
      await p.getByText("Summer Macbeth").waitFor();
      await wait(t, 900);
      const foot = () =>
        p.evaluate((k) => {
          const nodes = [],
            walk = document.createTreeWalker([...document.querySelectorAll("footer p")].at(-1), NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n; n = walk.nextNode()) nodes.push(n);
          const text = nodes.map((n) => n.data).join("");
          const at = (words) => {
            const from = text.indexOf(words),
              to = from + words.length,
              r = document.createRange();
            let seen = 0,
              begun = false;
            for (const n of nodes) {
              if (!begun && from < seen + n.length) {
                r.setStart(n, from - seen);
                begun = true;
              }
              if (to <= seen + n.length) {
                r.setEnd(n, to - seen);
                break;
              }
              seen += n.length;
            }
            const b = r.getBoundingClientRect();
            return { x: b.x * k, y: b.y * k, width: b.width * k, height: b.height * k };
          };
          return {
            version: at(/v\d+\.\d+\.\d+ · updated [\d-]+/.exec(text)[0]),
            name: at(/Concept by (.*?),/.exec(text)[1]),
            down: document.documentElement.scrollHeight - innerHeight,
          };
        }, k);
      const { version, name, down } = await foot(),
        width = 235 * k,
        x = name.x - 3 * k - width;
      if (version.height > 20 * k || version.x < x || version.x + version.width > x + width - 5 * k)
        throw new Error("the lines break elsewhere: " + JSON.stringify({ version, name }));
      await t.page.setContent(
        `<!DOCTYPE html><meta charset="utf-8"><body style="margin:0;overflow:hidden"><img style="width:1280px;height:720px;display:block">`,
      );
      t.pointer(false);
      const show = async (y) => {
        await p.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y);
        const shot = await p.screenshot({ type: "jpeg", quality: 92 });
        await t.page.evaluate(
          async (src) => {
            const img = document.querySelector("img");
            img.src = src;
            await img.decode();
          },
          "data:image/jpeg;base64," + shot.toString("base64"),
        );
      };
      await show(0);
      t.say("If you report a problem, name your version");
      await t.hold(1.8);
      t.say("It stands at the foot of the home page");
      await t.glide(1.6, async (e) => {
        await show(Math.round(down * e));
        const u = Math.min(1, e * 1.5),
          cw = 1280 + (width - 1280) * u;
        await t.zoom(box((x + width / 2 - 640) * u + 640, 720, 0, 0), cw, 0);
      });
      await t.ring((await foot()).version);
      await t.hold(2);
      await context.close();
    },
  },
});
