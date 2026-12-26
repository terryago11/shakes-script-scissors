import { film } from "../kit.mjs";
const CARD = ".group\\/card";
/** Open a project on the Casting page, in Auditions, with option number `option`. Not filmed. */
async function auditions(t, file, option = 0) {
  await t.open(file, "/casting");
  await t.button("Auditions").click();
  await t.page.waitForTimeout(500);
  if (option) {
    await chip(t, option).click();
    await t.page.waitForTimeout(400);
  }
}
const exact = (t, name) => t.page.getByRole("button", { name, exact: true });
const chip = (t, number) => t.page.getByRole("button", { name: new RegExp(`^${number} · `) });
const box = (t) => t.page.locator("div.bg-blue-50").first();
/** The part of the page that starts at x, y and is `width` wide, for zoom */
const view = (x, y, width) => ({ x: x + 0.04 * width, y, width: 0.95 * width, height: (0.84 * width * 9) / 16 });
/** Click a list and choose what it shows, with or without ⚠ before the name */
async function pick(t, select, label) {
  await t.click(select);
  await select.selectOption(
    await select.evaluate((s, label) => [...s.options].find((o) => o.textContent.replace("⚠ ", "") === label).value, label),
  );
  await t.page.waitForTimeout(300);
  await t.frame(3);
}
const panelOf = (t) => t.page.getByText(/^Suggested:/).locator("xpath=ancestor::div[contains(@class,'rounded-lg')][1]");
/** + New Option with a name */
async function newOption(t, name) {
  await t.click(exact(t, "+ New Option"), 0.5);
  await t.page.keyboard.press("ControlOrMeta+a");
  await t.frame(4);
  await t.type(name, 2);
  await t.hold(0.2);
  await t.key("Enter", 350);
}

const cardOf = (t, part) =>
  t.page.locator(CARD).filter({ has: t.page.getByRole("combobox", { name: "Actor for " + part, exact: true }) });
const give = (t, part, actor) => pick(t, t.page.getByRole("combobox", { name: "Actor for " + part, exact: true }), actor);
/** Scroll on camera until the card stands `y` pixels below the top */
const bring = async (t, part, y, seconds = 0.8) => t.scroll((await cardOf(t, part).boundingBox()).y - y, seconds);
const top = async (t, seconds = 0.7) => t.scroll(-(await t.page.evaluate(() => scrollY)), seconds);
/** Keep what is on the page as a new option, on camera, from the top of the page */
async function keep(t, name) {
  await top(t);
  await t.zoom(box(t), 900, 0.5);
  await newOption(t, name);
  await t.move({ x: 820, y: 205 }, 0.4);
}
/** The three columns of cards, as large as they fit */
const CARDS = { x: 215, y: 58, width: 850, height: 480 };
const actor = (t, name) =>
  t.page.getByText(name, { exact: true }).first().locator("xpath=ancestor::div[contains(@class,'border')][1]");

await film({
  dir: import.meta.dirname,
  number: 9,
  title: "Compare casts",
  subtitle: "Macbeth: who should play whom?",
  next: "Hand it out, keep it safe",
  scenes: {
    async auditions(t) {
      await t.open("a-start.sss.json", "/casting");
      t.place(1100, 560);
      t.say("Ben plays Macbeth, Ana plays Lady Macbeth");
      await t.hold(0.6);
      const a = await actor(t, "Ana Ruiz").boundingBox(),
        b = await actor(t, "Ben Jones").boundingBox();
      await t.zoom(view(196, a.y - 90, 820), 820, 0.6);
      await t.ring({ x: a.x, y: a.y, width: b.x + b.width - a.x, height: a.height });
      await t.hold(1.8);
      await t.ring(null);
      await t.zoom(null, 0, 0.5);
      t.say("Who else could? Auditions keeps your cast safe");
      await t.click(t.button("Auditions"), 0.7, 500);
      await t.hold(1.3);
      t.say("Your cast is the first option. ✎ names it");
      await t.zoom(box(t), 900);
      await t.hold(0.7);
      await t.click(t.page.getByTitle("Rename", { exact: true }), 0.6);
      await t.page.keyboard.press("ControlOrMeta+a");
      await t.frame(4);
      await t.type("Ben and Ana", 2);
      await t.key("Enter", 300);
      await t.move({ x: 700, y: 200 }, 0.4);
      await t.hold(1);
      t.save(await t.project(), "n1.sss.json");
    },
    async dev(t) {
      await auditions(t, "n1.sss.json");
      t.place(1100, 560);
      t.say("Let Dev try Macbeth: choose him on the card");
      await bring(t, "Macbeth", 72, 0.9);
      await t.zoom(CARDS, 960, 0.5);
      await t.hold(0.3);
      await give(t, "Macbeth", "Dev Shah");
      await t.move({ x: 480, y: 235 }, 0.3);
      await t.hold(0.8);
      t.say("⚠ Dev is Banquo too, and the two meet on stage");
      {
        const m = await cardOf(t, "Macbeth").boundingBox(),
          q = await cardOf(t, "Banquo").boundingBox();
        await t.ring(m);
        await t.hold(1.3);
        await t.ring(q);
        await t.hold(1.3);
        await t.ring(null);
      }
      t.say("So Ben takes over Dev’s parts: Banquo and Siward");
      await give(t, "Banquo", "Ben Jones");
      await t.hold(0.3);
      await bring(t, "Siward", 330, 0.6);
      await give(t, "Siward", "Ben Jones");
      await t.hold(0.6);
      t.say("+ New Option keeps this cast as well");
      await keep(t, "Dev and Ana");
      await t.hold(1.2);
      t.save(await t.project(), "n2.sss.json");
    },
    async cleo(t) {
      await auditions(t, "n2.sss.json", 2);
      t.place(1100, 560);
      t.say("Now Cleo as Lady Macbeth, opposite Dev");
      await bring(t, "Macbeth", 72, 0.8);
      await t.zoom(CARDS, 960, 0.5);
      await t.hold(0.2);
      await give(t, "Lady Macbeth", "Cleo Park");
      await t.hold(0.6);
      t.say("Cleo and Ana trade all their parts");
      await give(t, "Seyton", "Ana Ruiz");
      await bring(t, "Lady Macduff", 330, 0.5);
      await give(t, "Lady Macduff", "Cleo Park");
      await bring(t, "First Witch", 200, 0.7);
      await give(t, "First Witch", "Ana Ruiz");
      await t.hold(0.6);
      t.say("Keep it: three casts of the same twelve actors");
      await keep(t, "Dev and Cleo");
      await t.hold(1.9);
      t.save(await t.project(), "n3.sss.json");
    },
    async compare(t) {
      await auditions(t, "n3.sss.json", 3);
      t.place(900, 560);
      t.say("Compare puts up to three side by side");
      await t.hold(0.4);
      await t.click(exact(t, "Compare"), 0.5, 600);
      await t.zoom(view(180, 26, 920), 920, 0.5);
      await pick(t, t.page.getByLabel("Column 1"), "1 · Ben and Ana");
      await pick(t, t.page.getByLabel("Column 2"), "2 · Dev and Ana");
      await pick(t, t.page.getByLabel("Column 3"), "3 · Dev and Cleo");
      await t.hold(0.8);
      const dialog = t.page.getByRole("dialog"),
        tab = (name) => dialog.getByRole("button", { name }),
        away = () => t.move({ x: 1072, y: 300 }, 0.3);
      t.say("Who plays what, and how much of the evening");
      await t.click(tab("Time"), 0.5);
      await away();
      await t.hold(1.6);
      const row = (name) => dialog.getByRole("row").filter({ hasText: name });
      t.say("Ben: an hour as Macbeth, or 27 minutes as Banquo");
      await t.ring(row("Ben Jones"));
      await t.hold(2.4);
      t.say("Cleo: 18 minutes as a Witch, or 38 as the Lady");
      await t.ring(row("Cleo Park"));
      await t.hold(2.4);
      await t.ring(null);
      t.say("By words or lines too. Click a heading to sort");
      await t.click(tab(/^Lines/), 0.5);
      await t.hold(0.5);
      const head = dialog.getByRole("columnheader", { name: /Dev and Cleo/ });
      await t.click(head, 0.5, 300);
      await away();
      await t.hold(1.6);
      await t.zoom(null, 0, 0.4);
      await t.key("Escape", 300);
      await t.hold(0.2);
    },
    async ten(t) {
      await auditions(t, "n3.sss.json", 3);
      t.place(1100, 560);
      t.say("Fewer actors? Unassign all, but not for good");
      await t.click(exact(t, "Unassign all"), 0.6, 300);
      await t.hold(0.5);
      await t.click(exact(t, "Unassign all").nth(1), 0.5, 400);
      await t.hold(0.4);
      t.say("Give your two leads their parts again");
      await bring(t, "Macbeth", 200, 0.7);
      await give(t, "Macbeth", "Dev Shah");
      await give(t, "Lady Macbeth", "Cleo Park");
      await t.hold(0.4);
      t.say("Suggest, then Extend, casts the rest around them");
      await top(t, 0.6);
      await t.click(t.button("Suggest"), 0.5, 500);
      await t.hold(0.4);
      await t.click(t.page.getByRole("button", { name: /^Extend/ }), 0.6, 800);
      const panel = panelOf(t);
      await t.scroll((await panel.boundingBox()).y - 90, 0.6);
      const b = await panel.boundingBox();
      t.say("Ten can play it, without a clash");
      await t.move({ x: 1010, y: b.y + 130 }, 0.3);
      await t.zoom(view(196, b.y - 20, 910), 910, 0.6);
      await t.hold(1.9);
      await t.zoom(null, 0, 0.4);
      await t.click(exact(t, "Apply"), 0.4, 500);
      t.say("That is one more option");
      await keep(t, "Ten actors");
      await t.hold(1.2);
      t.save(await t.project(), "n4.sss.json");
    },
    async change(t) {
      await auditions(t, "n4.sss.json", 3);
      t.place(1000, 560);
      await bring(t, "A Porter", 230, 0.8);
      t.say("Another Porter? Kit reads well");
      await t.hold(0.3);
      const b = await cardOf(t, "A Porter").boundingBox();
      await t.zoom(view(196, b.y - 120, 760), 760, 0.5);
      await give(t, "A Porter", "Kit Doyle");
      await t.move({ x: 480, y: 330 }, 0.3);
      await t.hold(0.7);
      await t.zoom(null, 0, 0.4);
      t.say("Not saved yet: Exit Auditions asks first");
      await t.click(t.button(/Exit Auditions/), 0.6, 400);
      await t.zoom(view(0, 0, 720), 720, 0.5);
      await t.hold(1.3);
      await t.zoom(view(560, 0, 720), 720, 0.5);
      await t.hold(0.3);
      await t.click(exact(t, "Cancel"), 0.4);
      await t.zoom(null, 0, 0.4);
      t.say("Update Option saves it in this option");
      await top(t, 0.6);
      await t.zoom(box(t), 900, 0.5);
      await t.click(exact(t, "Update Option").last(), 0.5, 400);
      await t.hold(1.1);
      t.save(await t.project(), "n5.sss.json");
    },
    async choose(t) {
      await auditions(t, "n5.sss.json", 3);
      t.place(820, 205);
      t.say("✓ marks the project’s cast: still Ben and Ana");
      await t.zoom(box(t), 900, 0);
      await t.move({ x: 455, y: 222 }, 0.5);
      await t.hold(1.5);
      t.say("Click an option to see it, ✕ deletes it");
      await t.click(chip(t, 2), 0.5, 400);
      await t.hold(0.7);
      await t.click(t.page.getByTitle("Delete", { exact: true }).nth(1), 0.5, 350);
      await t.hold(0.6);
      await t.click(exact(t, "Yes"), 0.5, 400);
      await t.click(t.page.getByRole("button", { name: /Dev and Cleo/ }).first(), 0.5, 400);
      await t.hold(0.4);
      t.say("Choose casting option: now it is your cast");
      await t.click(t.page.getByRole("button", { name: /^Choose casting option/ }), 0.6, 600);
      await t.move({ x: 1000, y: 300 }, 0.4);
      await t.zoom(null, 0, 0.5);
      await t.hold(0.8);
      t.say("Dev and Cleo lead your Macbeth");
      const c = await actor(t, "Cleo Park").boundingBox(),
        d = await actor(t, "Dev Shah").boundingBox();
      await t.zoom(view(196, c.y - 90, 820), 820, 0.6);
      await t.ring(c);
      await t.hold(1.1);
      await t.ring(d);
      await t.hold(1.5);
      await t.ring(null);
    },
  },
});
