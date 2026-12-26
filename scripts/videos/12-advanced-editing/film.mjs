import { film } from "../kit.mjs";

const wait = (t, ms) => t.page.waitForTimeout(ms);
/** A box on the screen for the camera */
const box = (x, y, width, height) => ({ x, y, width, height });
/** The upper left of the page: the red bar and the script in one picture */
const view = (width) => box(0, 0, width, ((width * 9) / 16) * 0.82);
const EDIT_SPEAKERS = "Click to edit speakers for this speech",
  CHANGE = "Click to change this speaker";
/** There is much to show: clicks and the camera a little quicker than usual */
function quick(t) {
  const { click, zoom } = t;
  t.click = (target, seconds = 0.6, ms) => click(target, seconds * 0.8, ms);
  t.zoom = (target, width, seconds = 0.7) => zoom(target, width, seconds * 0.85);
}
/** A button of the red bar */
const tool = (t, name) => t.page.locator("header").getByRole("button", { name }).first();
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
/** Not filmed: open the project in edit mode, with a tool, and `text` standing `y` pixels below the top */
const begin = async (t, file, text, y, name) => {
  quick(t);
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
/** Where `words` stand in the line that has `line` in it (cut words too) */
const inLine = (t, line, words = line) =>
  t.page.evaluate(
    ([line, words]) => {
      const l = [...document.querySelectorAll("[data-line-id] [data-line-text]")].find((x) => x.textContent.includes(line)),
        from = l.textContent.indexOf(words);
      let seen = 0;
      const place = (at) => {
        seen = 0;
        for (let k = document.createTreeWalker(l, NodeFilter.SHOW_TEXT), n = k.nextNode(); n; n = k.nextNode()) {
          if (at < seen + n.length) {
            const r = document.createRange();
            r.setStart(n, at - seen);
            r.setEnd(n, at - seen + 1);
            return r.getBoundingClientRect();
          }
          seen += n.length;
        }
      };
      const a = place(from),
        b = place(from + words.length - 1);
      return { x: a.x + 1, y: a.y + a.height / 2, right: b.right - 1, top: a.top, bottom: a.bottom };
    },
    [line, words],
  );
/** Scroll, filmed, so that the line stands `y` pixels below the top */
const bring = async (t, line, y, seconds) => {
  await t.scroll(Math.round((await inLine(t, line)).y - y), seconds);
  await wait(t, 250);
};
/** The camera with its upper left corner at x, y, showing `w` of the 1280 pixels */
const from = (x, y, w) => box(x + w * 0.25, y, w * 0.5, ((w * 9) / 16) * 0.84);
/** The strip under the bar with the name of the scene, and its list of scenes */
const strip = (t) => t.page.locator(".no-print.fixed.top-14 button").nth(1),
  inList = (t, name) => t.page.locator(".no-print.fixed.top-14 .absolute button").filter({ hasText: name }).first();
/** ⇄ Reassign: the name, the name in the box, the list, ✓. `look`: how long "Change to…" is seen */
async function give(t, speech, to, look = 0.3) {
  await t.click(speech.getByTitle(EDIT_SPEAKERS), 0.55);
  await t.click(speech.getByTitle(CHANGE), 0.2);
  await t.hold(look);
  await speech.locator("select").selectOption({ label: to });
  await wait(t, 150);
  await t.hold(0.4);
  await t.click(speech.getByRole("button", { name: "✓" }), 0.4);
}
/** ✎ of a stage direction: these words go, others come */
async function reword(t, sd, pencil, out, words, look = 0.35) {
  await t.click(pencil, 0.6, 300);
  await sd.locator("textarea").evaluate((e, out) => {
    const at = e.value.indexOf(out);
    if (at < 0) throw new Error("no: " + out);
    e.setSelectionRange(at, at + out.length);
  }, out);
  await t.hold(look);
  if (words) await t.type(words, 1);
  else {
    await t.page.keyboard.press("Delete");
    await t.frame(8);
  }
  await t.hold(0.15);
  await t.key("Enter", 400);
}
/** The camera shows only the upper part of the window: let the end of the page come up that far, too */
const room = (t) =>
  t.page.evaluate(() => {
    document.body.style.paddingBottom = "300px";
  });
const keep = async (t, file) => t.save(await t.project(), file);

await film({
  dir: import.meta.dirname,
  number: 12,
  title: "Advanced editing",
  subtitle: "Henry V: three jobs, from start to finish",
  next: "",
  scenes: {
    // ---- 1. The Prologue for several voices ----
    async a_chorus(t) {
      await begin(t, "1.sss.json", "Enter Chorus as Prologue", 180);
      await t.zoom(view(860), 860, 0);
      t.place(620, 330);
      t.say("Job 1: three people share the Prologue");
      await t.hold(2.7);
      t.say("⌥ Split/Indent: click where a new voice begins");
      await t.click(tool(t, "⌥ Split/Indent"), 0.7, 300);
      await t.hold(0.2);
      await bring(t, "But pardon, gentles all", 270, 0.5);
      let w = await inLine(t, "But pardon, gentles all");
      await t.click({ x: w.x + 5, y: w.y }, 0.5, 350);
      await t.hold(0.6);
      await bring(t, "Suppose within the girdle", 270, 0.7);
      w = await inLine(t, "Suppose within");
      await t.click({ x: w.x + 5, y: w.y }, 0.4, 350);
      await t.hold(0.4);
      t.say("⇄ Reassign: click the name, choose another, then ✓");
      await t.click(tool(t, "⇄ Reassign"), 0.6, 300);
      await give(t, await t.speech("Suppose within the girdle"), "Boy", 0.6);
      await t.hold(0.4);
      t.say("The same for the Hostess, and for Pistol");
      await bring(t, "But pardon, gentles all", 230, 0.5);
      await give(t, await t.speech("But pardon, gentles all"), "Hostess Quickly");
      await t.hold(0.2);
      const sd = await t.speech("Enter Chorus as Prologue");
      await t.scroll(Math.round((await sd.boundingBox()).y - 190), 0.5);
      await give(t, await t.speech("O, for a muse of fire"), "Pistol");
      await t.hold(0.4);
      t.say("⊕ Edit SDs, ⟳ sync entrances: all three come on");
      await t.click(tool(t, "⊕ Edit SDs"), 0.6, 300);
      await t.click(sd.getByRole("button", { name: "⟳ sync entrances" }), 0.7, 350);
      await t.hold(1);
      t.say("The Chorus stays off: click the name, then ✎");
      await t.click(sd.getByRole("button", { name: "Chorus ×" }), 0.6, 350);
      await t.hold(0.4);
      await reword(t, sd, sd.getByTitle("Edit stage direction text"), "Chorus as Prologue", "Pistol, Hostess, and Boy");
      await t.hold(0.8);
      t.say("The same at the exit: ⟳ sync exits, and no Chorus");
      const exit = await t.speech("He exits.");
      await t.scroll(Math.round((await exit.boundingBox()).y - 300), 1);
      await wait(t, 250);
      await t.click(exit.getByRole("button", { name: "⟳ sync exits" }), 0.5, 350);
      await t.hold(0.4);
      await t.click(exit.getByRole("button", { name: "Chorus ×" }), 0.4, 350);
      await t.hold(0.2);
      await reword(t, exit, exit.getByTitle("Edit stage direction text"), "He exits", "They exit", 0.2);
      await t.hold(0.5);
      t.say("Split off the last line, and give it to → ALL");
      await t.click(tool(t, "⌥ Split/Indent"), 0.6, 300);
      const w2 = await inLine(t, "Gently to hear");
      await t.click({ x: w2.x + 5, y: w2.y }, 0.6, 350);
      await t.hold(0.3);
      await t.click(tool(t, "⇄ Reassign"), 0.6, 300);
      const last = await t.speech("Gently to hear");
      await t.click(last.getByTitle(EDIT_SPEAKERS), 0.6);
      await t.click(last.getByRole("button", { name: "→ ALL" }), 0.4);
      await t.hold(0.5);
      await t.click(last.getByRole("button", { name: "✓" }), 0.4);
      await t.move({ x: 620, y: 300 }, 0.35);
      t.say("Three voices, and one line for all of them");
      await t.hold(1.9);
      await keep(t, "2.sss.json");
    },
    // ---- 2. The Salic law, without its middle ----
    async b_salic(t) {
      await begin(t, "2.sss.json", "Then hear me, gracious sovereign", 130);
      await t.zoom(view(860), 860, 0);
      t.place(620, 330);
      const speech = await t.speech("Then hear me, gracious sovereign"),
        count = (text) =>
          speech.evaluate((e, text) => {
            const c = [...e.querySelectorAll("span")]
              .filter((x) => x.textContent.replace(/\s+/g, "") === text)
              .at(-1)
              .getBoundingClientRect();
            return { x: c.x, y: c.y, width: c.width, height: c.height };
          }, text);
      t.say("Job 2: cut the middle out of a 63-line speech");
      await t.hold(0.7);
      await t.ring(await count("(63L)"));
      await t.hold(2.05);
      await t.ring(null);
      t.say("Keep both ends: click where the cut begins…");
      await t.hold(0.6);
      let w = await inLine(t, "To be the realm of France", "and Pharamond");
      await t.click({ x: w.x, y: w.y }, 0.8, 250);
      await t.hold(0.7);
      t.say("…scroll on, and Shift+click where it ends");
      await bring(t, "To hold in right and title", 290, 1.5);
      w = await inLine(t, "To hold in right and title", "To");
      await t.move({ x: w.right, y: w.y }, 0.6);
      await t.hold(0.3);
      await t.page.keyboard.down("Shift");
      await t.click({ x: w.right, y: w.y }, 0.03, 600);
      await t.page.keyboard.up("Shift");
      await t.hold(0.9);
      t.say("Now stitch it: + Insert, and click a cut word");
      await t.click(tool(t, "+ Insert"), 0.7, 300);
      await t.hold(0.2);
      w = await inLine(t, "hold in right and title", "To");
      await t.click({ x: (w.x + w.right) / 2, y: w.y }, 0.7, 350);
      await t.type("Did", 4);
      await t.hold(0.3);
      await t.key("Enter", 400);
      await t.hold(0.6);
      await bring(t, "Then hear me, gracious sovereign", 150, 1.4);
      t.say("The same at the other end");
      w = await inLine(t, "To be the realm of France", "and Pharamond");
      await t.click({ x: w.x + 30, y: w.y }, 0.6, 350);
      await t.type("yet their own kings", 2);
      await t.hold(0.2);
      await t.key("Enter", 400);
      await t.hold(0.9);
      t.say("16 / 63L: sixteen lines are left");
      await t.ring(await count("16/63L"));
      await t.hold(1.8);
      await t.ring(null);
      await keep(t, "3.sss.json");
      t.say("✕ Done, then under Script, choose Clean");
      await t.zoom(null, 0, 0.5);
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
      await t.click(t.page.getByRole("button", { name: /^Script/ }).first(), 0.6, 300);
      await t.hold(0.2);
      await t.click(t.page.locator("header").getByRole("button", { name: "Clean" }), 0.5, 900);
      await t.at("Then hear me, gracious sovereign", 104);
      await t.hold(0.3);
      t.say("Read it: the two ends meet, and the sense is whole");
      await t.move({ x: 640, y: 300 }, 0.4);
      await t.zoom(box(0, 185, 600, 200), 860, 0.7);
      await t.hold(0.7);
      const a = await inLine(t, "To be the realm of France"),
        b = await inLine(t, "Did hold in right and title of the female.");
      await t.ring(box(a.x, a.top, 268, b.bottom - a.top));
      await t.hold(2.9);
      await t.ring(null);
    },
    // ---- 3. One lord less ----
    async c_fold(t) {
      quick(t);
      await t.open("3.sss.json");
      await t.at("Enter the Constable of France, the Lord Rambures", 170);
      t.place(820, 400);
      const panel = t.page.locator("div.w-72").first(),
        row = t.page.locator("div.cursor-pointer.rounded").filter({ hasText: "Lord Rambures" });
      t.say("Job 3: fold Lord Rambures into Orléans");
      await t.hold(2.5);
      t.say("Click him in the list, then Remove…");
      await t.move({ x: 1130, y: 420 }, 0.5);
      const down = (await row.boundingBox()).y - 330;
      await t.glide(0.8, (e) =>
        panel.evaluate((p, y) => {
          p.scrollTop = y;
        }, down * e),
      );
      await t.hold(0.2);
      await t.click(row, 0.6, 700);
      await t.hold(0.6);
      await t.click(t.button("Remove…"), 0.7, 400);
      const d = t.page.getByRole("dialog");
      t.say("Give them to: Duke of Orléans");
      await t.zoom(from(190, 92, 900), 900, 0.6);
      await t.click(d.getByRole("radio").last(), 0.5, 200);
      await t.click(d.locator("select"), 0.4, 100);
      await d.locator("select").selectOption({ label: "Duke of Orléans" });
      await wait(t, 200);
      await t.hold(1.6);
      await t.zoom(from(190, 152, 900), 900, 0.4);
      await clickAnd(
        t,
        d.getByRole("button", { name: "Remove", exact: true }),
        "Three entrances still name him: ✎ Reword",
        0.6,
        700,
      );
      await t.zoom(view(860), 860, 0.6);
      await room(t);
      const status = t.page.locator("p[role=status]");
      await t.hold(0.3);
      await t.ring(
        await status.evaluate((e) => {
          const r = document.createRange();
          r.selectNodeContents(e);
          const b = r.getBoundingClientRect();
          return { x: b.x, y: b.y, width: b.width, height: b.height };
        }),
      );
      await t.hold(1.3);
      await t.ring(null);
      for (const [out, words] of [
        ["the Lord Rambures, ", ""],
        ["Rambures, ", ""],
        ["Dauphin, and Rambures", "and Dauphin"],
      ]) {
        const b = await t.button(/Reword/).boundingBox();
        if (b.y > 380) {
          await t.scroll(Math.round(b.y - 280), 0.7);
          await wait(t, 200);
        }
        const id = await t.button(/Reword/).evaluate((e) => e.closest("[data-unit-id]").dataset.unitId);
        await reword(t, t.page.locator(`[data-unit-id="${id}"]`).first(), t.button(/Reword/), out, words, 0.3);
        if (words) break;
        t.say("Reword all three: the bar counts them down");
        await t.hold(0.4);
      }
      t.say("No entrance names him any more");
      await t.hold(2.85);
      await keep(t, "4.sss.json");
    },
    async d_dogs(t) {
      // The camera needs the page to stand still: the arrows go to an edit at once instead of gliding there
      await t.page.addInitScript(() => {
        const go = Element.prototype.scrollIntoView;
        Element.prototype.scrollIntoView = function (o) {
          return go.call(this, typeof o === "object" ? { ...o, behavior: "instant" } : o);
        };
      });
      quick(t);
      await t.open("4.sss.json");
      await t.page.locator("div.cursor-pointer.rounded").filter({ hasText: "Lord Rambures" }).click();
      await wait(t, 700);
      await room(t);
      await t.at("Enter Constable, Orléans, Bourbon", 275);
      await t.zoom(view(860), 860, 0);
      t.place(502, 302);
      const back = t.page.getByTitle("Previous edit");
      t.say("✕ shows everyone again");
      await t.click(t.page.getByLabel("Show everyone"), 0.7, 800);
      await t.hold(1.05);
      t.say("✎ Edit, to check what Orléans says now");
      await t.zoom(null, 0, 0.5);
      await t.click(t.button("✎ Edit"), 0.6, 400);
      await t.zoom(view(860), 860, 0.6);
      await t.hold(0.35);
      t.say("With ⇄ Reassign, the arrows go to each new speaker");
      await t.click(tool(t, "⇄ Reassign"), 0.6, 300);
      const a = await back.boundingBox(),
        z = await t.page.getByTitle("Next edit").boundingBox();
      await t.ring(box(a.x, a.y, z.x + z.width - a.x, a.height));
      await t.hold(0.8);
      await t.ring(null);
      await t.click(back, 0.5, 700);
      await t.hold(0.5);
      await t.click(back, 0.05, 700);
      await t.hold(0.4);
      const praise = await t.speech("That island of England");
      await t.scroll(Math.round((await praise.boundingBox()).y - 104), 0.6);
      await wait(t, 200);
      const p = await praise.boundingBox(),
        curs = await (await t.speech("Foolish curs, that run")).boundingBox();
      t.say("Orléans praises English dogs, then mocks them");
      await t.ring(box(40, p.y, 330, curs.y + curs.height - p.y));
      await t.hold(2.6);
      await t.ring(null);
      t.say("So let the Constable praise them");
      await give(t, praise, "Constable of France");
      await t.hold(0.5);
      t.say("✂ Cut “Just, just”: he no longer agrees");
      await t.click(tool(t, /Cut$/), 0.6, 300);
      const w = await t.words("Just, just;");
      await t.drag(w.start, w.end, 0.5);
      await t.move({ x: 560, y: 330 }, 0.4);
      await t.hold(1.2);
      await keep(t, "5.sss.json");
      t.say("✕ Done, then Time in the panel on the right");
      await t.zoom(null, 0, 0.5);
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
      const panel = t.page.locator("div.w-72").first(),
        low = await panel.evaluate((p) => p.scrollTop);
      await t.move({ x: 1130, y: 330 }, 0.35);
      await t.glide(0.5, (e) =>
        panel.evaluate(
          (p, y) => {
            p.scrollTop = y;
          },
          Math.round(low * (1 - e)),
        ),
      );
      await wait(t, 200);
      await t.click(t.page.getByRole("button", { name: "Time", exact: true }), 0.4, 400);
      t.say("3h 7m instead of 3h 9m, and one part fewer to cast");
      await t.ring(
        await panel.evaluate((p) => {
          const e = [...p.querySelectorAll("*")].filter((x) => /^3h 7m\s*\/\s*3h 9m$/.test(x.textContent.trim())).at(-1),
            r = document.createRange();
          r.selectNodeContents(e);
          const b = r.getBoundingClientRect();
          return { x: b.x, y: b.y + 3, width: b.width, height: b.height - 6 };
        }),
      );
      await t.hold(3);
      await t.ring(null);
      t.say("Click the strip, and go back to the Prologue");
      await t.click(strip(t), 0.6, 400);
      await t.hold(0.2);
      await t.click(inList(t, "Prologue"), 0.5, 1000);
      await t.hold(0.4);
      t.say("In Clean, only the finished text is left");
      await t.click(t.page.getByRole("button", { name: /^Script/ }).first(), 0.5, 300);
      await t.hold(0.15);
      await t.click(t.page.locator("header").getByRole("button", { name: "Clean" }), 0.5, 900);
      await t.move({ x: 640, y: 300 }, 0.4);
      await t.scroll(430, 1.6);
      await t.hold(1.7);
    },
  },
});
