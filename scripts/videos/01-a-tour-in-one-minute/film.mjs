import { writeFileSync } from "node:fs";
import { card, film } from "../kit.mjs";

/** Scroll, not filmed, so that the last element with this text stands `dy` pixels above (or below) the top */
const near = (t, selector, text, dy) =>
  t.page.evaluate(
    ([selector, text, dy]) => {
      const e = [...document.querySelectorAll(selector)].filter((x) => x.textContent.includes(text)).at(-1);
      scrollBy({ top: e.getBoundingClientRect().top + dy, behavior: "instant" });
    },
    [selector, text, dy],
  );
const wait = (t, ms) => t.page.waitForTimeout(ms);
const view = async (t, name, ms) => {
  await t.button("≡").click();
  await t.page.getByText(name).first().click();
  await wait(t, ms);
};
/** What the app has just said would stand where the caption stands */
const quiet = async (t) => {
  for (const b of await t.page.getByRole("button", { name: "Dismiss" }).all()) await b.evaluate((x) => x.click());
};
const big = (title, small, more = "") =>
  card(
    `<div style="font-size:54px;margin-bottom:10px">✂️</div><h1 style="font-size:62px;margin:0;letter-spacing:-.5px">${title}</h1><p style="font:500 27px system-ui;color:#78716c;margin:20px 0 0">${small}</p>${more}`,
  );

await film({
  dir: import.meta.dirname,
  number: 1,
  title: "A tour in one minute",
  cards: {
    seconds: 3,
    title: big(
      `<i>Hamlet</i>, without <s style="text-decoration-color:#dc2626;text-decoration-thickness:5px;color:#a8a29e">Fortinbras</s>`,
      "A one-minute tour of ShakesScriptScissors",
    ),
    end: big(
      "ShakesScriptScissors",
      "Cut &nbsp;·&nbsp; Count &nbsp;·&nbsp; Cast &nbsp;·&nbsp; Cue",
      `<p style="font:400 21px system-ui;color:#a8a29e;margin:26px 0 0">38 plays, in the browser or as a desktop app</p>`,
    ),
  },
  scenes: {
    async cut(t) {
      await t.open("a.sss.json");
      await near(t, "[data-unit-id]", "Go, Captain", -190);
      await wait(t, 700);
      t.place(700, 520);
      t.say("This is his scene: Act 4, Scene 4");
      await t.hold(1.8);
      await t.click(t.button("✎ Edit"));
      await wait(t, 300);
      t.say("Drag across the lines to cut them");
      await t.hold(0.7);
      const from = await t.words("Go, Captain"),
        to = await t.words("Go softly on");
      await t.drag(from.start, to.end, 1.5, 350);
      t.shots.pop();
      await quiet(t);
      t.say("The line counts follow at once");
      await t.hold(2.2);
    },
    async plot(t) {
      await t.open("b.sss.json");
      await view(t, "Side by side", 1500);
      await near(t, "[data-line-id], span, p", "With this affair along", -330);
      await wait(t, 500);
      t.pointer(false);
      t.say("Then the rest of his plot, scene by scene");
      await t.hold(1.6);
      await t.scroll(420, 2.2);
      t.say("Your version on the left, the full text on the right");
      await t.hold(2.4);
    },
    async reassign(t) {
      await t.open("b.sss.json");
      await t.button("✎ Edit").click();
      await near(t, "[data-unit-id]", "Let four captains", -330);
      await wait(t, 700);
      await quiet(t);
      t.place(760, 330);
      t.say("But who speaks the last speech now?");
      await t.hold(2);
      await t.click(t.button(/Reassign/), 0.8);
      const speech = await t.speech("Let four captains"),
        list = speech.locator("select");
      t.say("Give it to Horatio");
      await t.click(speech.getByTitle("Click to edit speakers for this speech"), 0.8);
      await t.click(speech.getByTitle("Click to change this speaker"), 0.3);
      await list.selectOption({ label: "Horatio" });
      await wait(t, 250);
      await t.hold(0.6);
      await t.click(speech.getByTitle("Confirm speaker list"), 0.5);
      await quiet(t);
      await t.move({ x: 700, y: 480 }, 0.5);
      await t.hold(1.4);
    },
    async clean(t) {
      await t.open("c.sss.json");
      await view(t, "Clean", 1200);
      await near(t, "[data-line-id]", "O, I die, Horatio", -190);
      await wait(t, 500);
      t.pointer(false);
      t.say("Read it through as it will be played");
      await t.hold(1.2);
      await t.scroll(230, 1.6);
      await t.hold(2);
    },
    async dashboard(t) {
      await t.open("d.sss.json", "/dashboard");
      t.place(900, 420);
      t.say("See the running time, scene by scene");
      await t.hold(0.6);
      await t.click(t.page.getByRole("button", { name: "Time", exact: true }).first());
      await t.hold(2.4);
      await t.click(t.button("Charts"), 0.7);
      t.say("And who speaks when");
      await t.click(t.button("Presence"), 0.4);
      await wait(t, 700);
      await t.hold(2.6);
    },
    async cast(t) {
      await t.open("c.sss.json", "/casting");
      t.place(900, 460);
      t.say("Find the smallest cast that can play it");
      await t.hold(0.7);
      await t.click(t.button("Suggest"));
      await t.hold(0.4);
      await t.click(t.button(/^Suggest$/, 1));
      await wait(t, 800);
      t.say("12 actors, with no doubling conflicts");
      await t.hold(2.6);
      await t.click(t.button("Apply"));
      await wait(t, 600);
      t.say("Lines, words and time on stage for each actor");
      await t.hold(2.6);
    },
    async cue(t) {
      await t.open("d.sss.json", "/export");
      t.place(900, 460);
      const list = t.page.locator("select").first();
      t.say("Every actor gets a cue script");
      await t.hold(1);
      await t.click(list);
      await list.selectOption({ label: "Actor 05" });
      await wait(t, 900);
      await t.hold(1.4);
      t.pointer(false);
      await t.page.evaluate(() => {
        document.body.style.paddingBottom = "200px";
      });
      await near(t, "p, div, span", "Let four captains", -760);
      await wait(t, 300);
      t.say("Horatio’s already ends with his new speech");
      await t.scroll(560, 1.5);
      await t.hold(2.4);
    },
    async buddy(t) {
      await t.open("d.sss.json", "/export");
      await t.page.locator("select").first().selectOption({ label: "Actor 05" });
      await wait(t, 700);
      const [file] = await Promise.all([t.page.waitForEvent("download"), t.button(/Export Line Buddy/).click()]);
      await file.saveAs(t.made("horatio.html"));
      writeFileSync(
        t.made("phone.html"),
        `<!DOCTYPE html><meta charset="utf-8"><body style="margin:0;height:100vh;background:#e7e5e4;display:grid;place-items:start center"><div style="margin-top:18px;border:11px solid #1c1917;border-radius:38px;overflow:hidden;width:360px;height:590px;background:#fff"><iframe src="horatio.html" style="border:0;width:360px;height:590px"></iframe></div>`,
      );
      await t.page.goto("file://" + t.made("phone.html"));
      const f = t.page.frameLocator("iframe"),
        scenes = f.locator("select").first(),
        reveal = f.getByRole("button", { name: /Reveal/ });
      await scenes.waitFor();
      await scenes.selectOption({ index: (await scenes.locator("option").count()) - 1 });
      await wait(t, 300);
      // On, not filmed, to the last eleven lines
      const left = () =>
        t.page.frames()[1].evaluate(() => {
          const [, at, all] = /(\d+) \/ (\d+) lines/.exec(document.body.innerText);
          return all - at;
        });
      while ((await left()) > 11) await reveal.click();
      await wait(t, 700);
      t.place(860, 470);
      const next = async (move, hold) => {
        await t.click(reveal, move);
        await wait(t, 500);
        await t.hold(hold);
      };
      t.say("And can learn it on a phone: see the cue…");
      await t.hold(1.9);
      t.say("…say the line, then check it");
      await next(0.6, 1.3);
      await next(0.1, 1.1);
      t.say("Line by line, also in a long speech");
      await next(0.1, 0.9);
      await next(0.1, 0.8);
      await next(0.1, 1.7);
    },
  },
});
