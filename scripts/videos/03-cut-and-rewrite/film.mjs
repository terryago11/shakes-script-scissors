import { film } from "../kit.mjs";

const wait = (t, ms) => t.page.waitForTimeout(ms);
/** A box on the screen for the camera */
const box = (x, y, width, height) => ({ x, y, width, height });
/** A button of the red bar */
const tool = (t, name) => t.page.locator("header").getByRole("button", { name }).first();
/** Not filmed: open the project in edit mode, with a tool, and `text` standing `y` pixels below the top */
const begin = async (t, file, text, y, name) => {
  await t.open(file);
  await t.button("✎ Edit").click();
  await wait(t, 400);
  if (name) {
    await tool(t, name).click();
    await wait(t, 400);
  }
  await t.at(text, y);
  await wait(t, 300);
};
/** Click, and do something at the moment the button is let go: change the caption, for example */
const clickAnd = async (t, target, then, seconds, ms) => {
  const { mouse } = t.page,
    up = mouse.up;
  mouse.up = async (...a) => {
    await up.apply(mouse, a);
    mouse.up = up;
    if (typeof then === "string") t.say(then);
    else await then();
  };
  await t.click(target, seconds, ms);
};
/** Two clicks in a row, as the browser sees a double click */
const doubleClick = async (t, target) => {
  await t.click(target, 0.7, 30);
  const { mouse } = t.page,
    { down, up } = mouse;
  mouse.down = () => down.call(mouse, { clickCount: 2 });
  mouse.up = () => up.call(mouse, { clickCount: 2 });
  await t.click(target, 0.07, 400);
  mouse.down = down;
  mouse.up = up;
};
/** Where `words` stand in the line that has `line` in it */
const inLine = (t, line, words) =>
  t.page.evaluate(
    ([line, words]) => {
      const l = [...document.querySelectorAll("[data-line-id] [data-line-text]")].find((x) => x.textContent.includes(line)),
        from = l.textContent.indexOf(words);
      let seen = 0;
      for (let k = document.createTreeWalker(l, NodeFilter.SHOW_TEXT), n = k.nextNode(); n; n = k.nextNode()) {
        if (from < seen + n.length) {
          const r = document.createRange();
          r.setStart(n, from - seen);
          r.setEnd(n, Math.min(n.length, from - seen + words.length));
          const b = r.getBoundingClientRect();
          return { x: b.x + 1, y: b.y + b.height / 2, right: b.right };
        }
        seen += n.length;
      }
    },
    [line, words],
  );

await film({
  dir: import.meta.dirname,
  number: 3,
  title: "Cut and rewrite",
  subtitle: "The balcony scene of Romeo and Juliet",
  next: "Who speaks, who enters",
  scenes: {
    async edit(t) {
      await t.open("1.sss.json");
      await t.at("O, speak again, bright angel", 130);
      t.place(900, 440);
      t.say("The balcony scene: shorter, and easier to follow");
      await t.hold(1.9);
      await clickAnd(t, t.button("✎ Edit"), "✎ Edit turns the bar red: now you can cut", 0.7, 400);
      await t.zoom(box(0, 0, 700, 40), 800, 0.7);
      await t.hold(1.5);
      const help = t.page.getByTitle("Toggle help text");
      await t.move(help, 0.5);
      await t.zoom(null, 0, 0.5);
      await clickAnd(t, help, "? explains the tool, and how to cut a play", 0.05, 400);
      await t.hold(2.1);
      await t.click(help, 0.1, 300);
      await t.hold(0.3);
    },
    async lines(t) {
      await begin(t, "1.sss.json", "O, speak again, bright angel", 130);
      t.place(620, 330);
      t.say("Drag across lines to cut them");
      const speech = await t.speech("O, speak again, bright angel");
      await t.hold(0.4);
      await t.zoom(speech, 720);
      await t.hold(0.4);
      const from = await t.words("Unto the white-upturnèd"),
        to = await t.words("the bosom of the air.");
      await t.drag(from.start, { x: to.end.x + 4, y: to.end.y }, 1.3, 500);
      await t.hold(0.6);
      await t.move({ x: 470, y: to.end.y + 20 }, 0.4);
      t.say("4 / 8L: four of its eight lines are left");
      await t.ring(
        await speech.evaluate((e) => {
          const c = [...e.querySelectorAll("span")]
            .filter((x) => /^\s*4\s*\/\s*8L\s*$/.test(x.textContent))
            .at(-1)
            .getBoundingClientRect();
          return { x: c.x, y: c.y, width: c.width, height: c.height };
        }),
      );
      await t.hold(2.2);
      await t.ring(null);
    },
    async word(t) {
      await begin(t, "2.sss.json", "O Romeo, Romeo, wherefore", 175);
      t.place(560, 250);
      await t.zoom(box(0, 0, 600, 20), 680, 0);
      t.say("Cut one word: double-click it");
      await t.hold(0.9);
      const w = await t.words("wherefore");
      await doubleClick(t, w);
      await t.hold(0.9);
      t.say("Then + Insert: click the cut word, type the new one");
      await t.click(tool(t, "+ Insert"), 0.8, 400);
      await t.hold(0.3);
      await t.click(t.page.locator("del", { hasText: "wherefore" }), 0.7, 400);
      await t.type("why", 5);
      await t.hold(0.3);
      await t.key("Enter", 400);
      await t.move({ x: 600, y: 68 }, 0.5);
      t.say("“Wherefore” means “why”, and now she says so");
      await t.hold(2.2);
    },
    async words(t) {
      await begin(t, "3.sss.json", "What o’clock tomorrow", 185, "+ Insert");
      const line = await inLine(t, "Shall I send to thee?", "to thee?");
      t.place(560, line.y);
      await t.zoom(box(0, 0, 600, 20), 680, 0);
      t.say("Add a word: + Insert, click in the line and type");
      await t.hold(1.1);
      await t.click(await inLine(t, "Shall I send to thee?", "to thee?"), 0.7, 400);
      await t.type("word", 4);
      await t.hold(0.2);
      await t.key("Enter", 400);
      await t.hold(0.9);
      t.say("Click added words to change them");
      await t.hold(0.4);
      await t.click(t.page.locator("ins", { hasText: "word" }), 0.5, 400);
      await t.page.keyboard.press("ControlOrMeta+a");
      await t.hold(0.3);
      await t.type("my nurse", 3);
      await t.hold(0.2);
      await t.key("Enter", 400);
      await t.move({ x: 560, y: line.y }, 0.5);
      await t.hold(1);
      t.say("Point at them and click × to take them out");
      const own = t.page.locator("ins", { hasText: "own" });
      await t.move(own, 0.7);
      await wait(t, 400);
      await t.hold(0.5);
      await t.click(own.locator("xpath=../..").getByTitle("Remove this inserted word"), 0.4, 400);
      await t.move({ x: 560, y: (await inLine(t, "My dear.", "dear")).y }, 0.5);
      await t.hold(1.3);
    },
    async passage(t) {
      await begin(t, "4.sss.json", "It is my soul that calls", 170);
      t.place(560, 330);
      const speech = await t.speech("It is my soul that calls");
      await t.zoom(box(0, 0, 600, 20), 800, 0);
      t.say("Cut a whole speech: ✂ cut beside the name");
      await t.hold(0.7);
      await t.move(await inLine(t, "How silver-sweet", "sound"), 0.6);
      await wait(t, 300);
      await t.hold(0.2);
      await t.click(speech.getByRole("button", { name: "✂ cut" }), 0.5, 400);
      await t.hold(0.9);
      t.say("A long passage: click where it begins…");
      await t.scroll(370, 0.9);
      await wait(t, 200);
      await t.click(await inLine(t, "’Tis twenty year till then.", "’Tis"), 0.7, 300);
      await t.hold(0.4);
      await t.scroll(560, 1.6);
      await wait(t, 300);
      t.say("…then Shift+click where it ends");
      const end = await inLine(t, "Yet I should kill thee", "with much cherishing.");
      await t.move({ x: end.right - 1, y: end.y }, 0.7);
      await t.hold(0.4);
      await t.page.keyboard.down("Shift");
      await t.click({ x: end.right - 1, y: end.y }, 0.03, 600);
      await t.page.keyboard.up("Shift");
      await t.move({ x: 640, y: end.y - 60 }, 0.4);
      await t.hold(1.1);
      t.say("⟲ Undo takes it back, ⟳ Redo cuts it again");
      await t.zoom(null, 0, 0.6);
      await t.click(t.button(/Undo/), 0.7, 500);
      await t.hold(1);
      await t.click(t.button(/Redo/), 0.4, 500);
      await t.hold(1.3);
    },
    async speech(t) {
      await begin(t, "5.sss.json", "I would I were thy bird.", 250, "+ Insert");
      t.place(700, 180);
      await t.zoom(box(0, 270, 600, 100), 980, 0);
      t.say("A new speech: + Insert, then click in a gap");
      await t.hold(0.9);
      const above = await (await t.speech("I would I were thy bird.")).boundingBox(),
        zones = t.page.locator(".group\\/insert");
      const at = await zones.evaluateAll(
        (all, y) =>
          all
            .map((z) => Math.abs((z.getBoundingClientRect().top + z.getBoundingClientRect().bottom) / 2 - y))
            .reduce((best, d, i, l) => (d < l[best] ? i : best), 0),
        above.y + above.height,
      );
      await t.move(zones.nth(at), 0.7);
      await wait(t, 300);
      await t.hold(0.6);
      await t.click(zones.nth(at).getByRole("button", { name: "+ Insert here" }), 0.1, 500);
      const d = t.page.getByRole("dialog");
      t.say("Choose who says it, and write the line");
      await t.hold(0.5);
      await t.click(d.locator("select"), 0.6, 100);
      await d.locator("select").selectOption({ label: "Nurse" });
      await wait(t, 200);
      await t.hold(0.6);
      await t.click(d.locator("textarea"), 0.4, 200);
      await t.type("Madam! ’Tis almost morning.", 1);
      await t.hold(0.6);
      await clickAnd(
        t,
        d.getByRole("button", { name: "Insert", exact: true }),
        "Now the Nurse gives Juliet a reason to go",
        0.5,
        600,
      );
      await t.move({ x: 620, y: 470 }, 0.5);
      await t.hold(2.3);
    },
    async restore(t) {
      // The camera needs the page to stand still: the arrows go to an edit at once instead of gliding there
      await t.page.addInitScript(() => {
        const go = Element.prototype.scrollIntoView;
        Element.prototype.scrollIntoView = function (o) {
          return go.call(this, typeof o === "object" ? { ...o, behavior: "instant" } : o);
        };
      });
      // The author in the corner is filmed as he comes up, picture by picture. Taking pictures lasts longer than the 3 s after which he goes.
      await t.page.addInitScript(() => {
        const later = window.setTimeout.bind(window);
        window.setTimeout = (f, ms, ...a) => later(f, ms === 3000 ? 60000 : ms, ...a);
      });
      await begin(t, "6.sss.json", "Now old desire doth in his", 230);
      t.place(600, 560);
      await t.page.evaluate(() =>
        [...document.querySelectorAll("style")]
          .filter((s) => s.textContent.includes("shakespeare-in{display:none"))
          .forEach((s) => s.remove()),
      );
      const author = t.page.locator(".animate-shakespeare-in"),
        corner = box(1000, 600, 280, 120),
        leaves = async () => {
          await author.evaluate((e) => e.click());
          await wait(t, 200);
        };
      const comesUp = async (target, caption, seconds) => {
        await clickAnd(
          t,
          target,
          async () => {
            if (caption) t.say(caption);
            await author.waitFor({ state: "attached" });
            await author.evaluate((e) => {
              const [a] = e.getAnimations();
              a.pause();
              a.currentTime = 0;
            });
          },
          seconds,
          100,
        );
        for (let i = 1; i <= 12; i++) {
          await author.evaluate(
            (e, ms) => {
              e.getAnimations()[0].currentTime = ms;
            },
            (i * 1000) / 30,
          );
          await t.frame();
        }
      };
      t.say("Second thoughts about a cut? ↺ Restore");
      await t.hold(0.9);
      await comesUp(tool(t, "↺ Restore"), "The author has an opinion", 0.7);
      await t.hold(0.2);
      await t.zoom(corner, 800, 0.5);
      await t.hold(1.3);
      await t.zoom(null, 0, 0.5);
      await leaves();
      t.say("↩ restore all brings a whole scene back");
      await t.ring(t.button("↩ restore all"));
      await t.hold(0.5);
      await t.move(t.button("↩ restore all"), 0.8);
      await t.ring(null);
      await comesUp(t.button("↩ restore all"), "", 0.03);
      await t.hold(0.9);
      t.say("He is glad to have it back");
      await t.zoom(corner, 800, 0.5);
      await t.hold(1.4);
      await t.zoom(null, 0, 0.5);
      await leaves();
      t.say("The arrows go from edit to edit");
      const next = t.page.getByTitle("Next edit"),
        to = await next.boundingBox(),
        from = await t.page.getByTitle("Previous edit").boundingBox();
      await t.ring(box(from.x + 2, from.y + 2, to.x + to.width - from.x - 4, to.height - 4));
      await t.click(next, 0.8, 900);
      await t.hold(1);
      await t.click(next, 0.05, 900);
      await t.hold(1);
      await t.click(next, 0.05, 900);
      await t.hold(0.6);
      await t.ring(null);
      t.say("Bring back one speech: ↩ restore");
      const speech = await t.speech("It is my soul that calls");
      await t.click(speech.getByRole("button", { name: "↩ restore", exact: true }), 0.8, 500);
      await t.hold(1.4);
    },
    async clean(t) {
      await begin(t, "7.sss.json", "What o’clock tomorrow", 200);
      t.place(760, 330);
      t.say("Click ✕ Done, then choose Clean under Script");
      await t.hold(0.7);
      await clickAnd(
        t,
        t.button("✕ Done"),
        async () => {
          await wait(t, 200);
          await t.page
            .getByLabel("Dismiss")
            .click({ timeout: 3000 })
            .catch(() => {});
        },
        0.6,
        300,
      );
      await t.click(t.page.getByRole("button", { name: /^Script/ }).first(), 0.7, 300);
      await t.hold(0.3);
      await clickAnd(
        t,
        t.page.locator("header").getByRole("button", { name: "Clean" }),
        "The scene as it will be played",
        0.5,
        900,
      );
      await t.move({ x: 640, y: 470 }, 0.5);
      await t.zoom(box(0, 60, 600, 500), 900, 0.7);
      await t.hold(3);
    },
  },
});
