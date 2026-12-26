import { film } from "../kit.mjs";
const CARD = ".group\\/card";
/** Open a project on the Casting page, with the card of a character `y` pixels below the top */
const open = async (t, file, character, y = 200) => {
  await t.open(file, "/casting");
  if (character) await t.at(character, y, CARD);
};
const card = (t, name) =>
  t.page.locator(CARD).filter({ has: t.page.getByRole("combobox", { name: "Actor for " + name, exact: true }) });
/** Click the list on a card and choose an actor, with or without ⚠ before the name */
async function pick(t, select, label) {
  await t.click(select);
  await select.selectOption(
    await select.evaluate((s, label) => [...s.options].find((o) => o.textContent.replace("⚠ ", "") === label).value, label),
  );
  await t.page.waitForTimeout(300);
  await t.frame(2);
}
const give = (t, character, actor) =>
  pick(t, t.page.getByRole("combobox", { name: "Actor for " + character, exact: true }), actor);
/** Around several things at once */
async function around(...locators) {
  const boxes = await Promise.all(locators.map((l) => l.boundingBox())),
    x = Math.min(...boxes.map((b) => b.x)),
    y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}
/** Scroll until something stands `y` pixels below the top */
const bring = async (t, locator, y, seconds) => t.scroll((await locator.boundingBox()).y - y, seconds);
const chip = (t, name) =>
  t.page.getByText(name, { exact: true }).first().locator("xpath=ancestor::div[contains(@class,'group/chip')]");
/** The part of the page that starts at x, y and is `width` wide, for zoom */
const view = (x, y, width) => ({ x: x + 0.04 * width, y, width: 0.95 * width, height: (0.84 * width * 9) / 16 });
const clear = async (t) => {
  await t.page.keyboard.press("ControlOrMeta+a");
};

await film({
  dir: import.meta.dirname,
  number: 8,
  title: "Cast the play",
  subtitle: "A Midsummer Night’s Dream: who can double?",
  next: "Compare casts",
  scenes: {
    async actors(t) {
      await open(t, "s1-actors.sss.json");
      t.place(820, 560);
      t.say("Add your actors by name");
      await t.hold(1);
      await t.click(t.page.getByPlaceholder("Actor name…"), 0.7);
      await t.type("Nina Frost", 3);
      await t.hold(0.2);
      await t.click(t.button("Add Actor"), 0.6);
      const nina = chip(t, "Nina Frost");
      await t.hold(0.9);
      t.say("Click a dot for another colour");
      await t.zoom(nina, 640);
      await t.click(nina.locator("label"), 0.6);
      await t.page.getByLabel("Color for Nina Frost").fill("#92400e");
      await t.page.waitForTimeout(200);
      await t.move({ x: (await nina.boundingBox()).x + 150, y: (await nina.boundingBox()).y + 70 }, 0.4);
      await t.hold(1.2);
    },
    async clash(t) {
      await open(t, "s2-clash.sss.json");
      t.place(900, 560);
      const puck = card(t, "Robin Goodfellow"),
        fairy = card(t, "A Fairy");
      t.say("Twelve have a part now. Ivy Chen is still free");
      await t.hold(0.4);
      await t.ring(chip(t, "Ivy Chen"));
      await t.hold(1.7);
      await t.ring(null);
      await bring(t, puck, 210, 0.9);
      const both = await around(puck, fairy);
      t.say("Click a name to change it");
      await t.zoom(both, 760);
      await t.click(puck.getByText("Robin Goodfellow", { exact: true }), 0.5);
      await t.page.keyboard.press("ControlOrMeta+a");
      await t.frame(4);
      await t.type("Puck", 4);
      await t.key("Enter");
      await t.hold(0.9);
      t.say("Choose who plays Puck on the card");
      await give(t, "Puck", "Ivy Chen");
      await t.hold(1);
      t.say("Can Ivy play the Fairy too?");
      await give(t, "A Fairy", "Ivy Chen");
      await t.hold(0.8);
      t.say("⚠ No: she would have to meet herself");
      await t.move({ x: both.x + both.width + 45, y: both.y + 60 }, 0.4);
      await t.hold(1.7);
      await t.zoom(null, 0, 0.6);
      t.say("Doubling Conflicts lists every clash");
      await bring(t, t.page.getByRole("heading", { name: "Doubling Conflicts" }), 200, 1.2);
      const row = t.page.locator("div.bg-red-50").first();
      await t.zoom(row, 900, 0.6);
      await t.hold(2);
    },
    async also(t) {
      await open(t, "s3-also.sss.json", "Egeus", 78);
      t.place(900, 560);
      const quince = card(t, "Peter Quince");
      t.say("Who else can Nina play? Open her card");
      await t.hold(0.6);
      await t.zoom(view(196, 62, 900), 900, 0.7);
      await t.click(quince.getByRole("button", { name: /can also play/ }), 0.5);
      const list = quince.locator(".max-h-40"),
        box = await list.boundingBox();
      await t.move({ x: box.x + 215, y: box.y + 30 }, 0.3);
      await t.hold(1.4);
      t.say("✓ fits, ⚠ clashes, with the reason");
      await t.hold(0.7);
      await t.glide(1.4, async (e) => {
        await list.evaluate(
          (l, top) => {
            l.scrollTop = top;
          },
          Math.round(170 * e),
        );
      });
      await t.hold(1.7);
      await list.evaluate((l) => l.scrollTo({ top: 0, behavior: "instant" }));
      t.say("So Nina plays Egeus as well");
      await give(t, "Egeus", "Nina Frost");
      await t.hold(1.3);
      await t.zoom(null, 0, 0.4);
      await t.hold(0.4);
    },
    async pairs(t) {
      await open(t, "s4-pairs.sss.json", "Theseus", 170);
      t.place(700, 600);
      const theseus = card(t, "Theseus"),
        hippolyta = card(t, "Hippolyta"),
        pair = await around(theseus, hippolyta);
      t.say("+ must double: Theseus and Oberon, one actor");
      await t.hold(0.8);
      await t.zoom(pair, 760);
      const link = async (from, name, to) => {
        await t.click(from.getByRole("button", { name: "+ must double" }), 0.5);
        await t.page.getByRole("combobox", { name: name + " must double with" }).selectOption({ label: to });
        await t.page.waitForTimeout(300);
        await t.frame(4);
        const b = await from.boundingBox();
        await t.move({ x: b.x + b.width - 70, y: b.y + 90 }, 0.35);
      };
      await link(theseus, "Theseus", "Oberon");
      await t.hold(1.3);
      t.say("The same for Hippolyta and Titania");
      await link(hippolyta, "Hippolyta", "Titania");
      await t.hold(1.4);
      await t.zoom(null, 0, 0.5);
    },
    async remove(t) {
      await t.open("s4b-remove.sss.json");
      const inList = t.page.getByText("Philostrate", { exact: true }).last();
      await inList.scrollIntoViewIfNeeded();
      await t.page.waitForTimeout(300);
      t.place(820, 560);
      t.say("Do without Philostrate? Click him in the list");
      await t.hold(0.8);
      await t.click(inList, 0.7, 600);
      t.say("Now the page shows only his part");
      await t.hold(1.5);
      t.say("Remove… takes him out in one step");
      await t.click(t.button("Remove…"), 0.7, 500);
      const box = t.page.getByRole("dialog");
      await t.zoom(box, 860, 0.6);
      t.say("Cut his lines, or give them to somebody else");
      await t.move(box.getByText("Give them to"), 0.6);
      await t.hold(1.7);
      await t.click(box.getByRole("button", { name: "Remove", exact: true }), 0.6, 600);
      t.say("The bar says that he is gone");
      await t.zoom(view(10, 60, 900), 900, 0.4);
      await t.hold(1.8);
      await t.zoom(null, 0, 0.4);
      t.say("And in Casting he needs no actor");
      await t.click(t.page.getByRole("link", { name: "Casting" }), 0.6, 1200);
      const head = t.page.getByRole("heading", { name: "Not in this draft" });
      await t.page.evaluate(() => {
        document.body.style.paddingBottom = "180px";
      });
      await t.page.evaluate((d) => scrollBy({ top: d, behavior: "instant" }), (await head.boundingBox()).y - 420);
      await t.page.waitForTimeout(300);
      await t.zoom(view(196, 330, 900), 900, 0.6);
      await t.hold(1.2);
      t.say("Bring back puts him in again, at any time");
      await t.move(t.button("Bring back"), 0.5);
      await t.hold(1.7);
    },
    async suggest(t) {
      await open(t, "s5-suggest.sss.json");
      t.place(1000, 420);
      t.say("How few actors can play it? Click Suggest");
      await t.hold(1.4);
      const suggest = t.button("Suggest");
      await t.click(suggest, 0.6);
      await t.page.waitForTimeout(500);
      const field = t.page.getByLabel("Desired # of actors:"),
        panel = field.locator("xpath=ancestor::div[contains(@class,'rounded-lg')][1]");
      t.say("The fewest it finds: 13");
      await t.zoom(panel, 900);
      await t.hold(1.7);
      t.say("Would twelve do? Type 12, then Replace");
      await t.click(field, 0.5);
      await t.type("12", 6);
      await t.click(t.page.getByRole("button", { name: /^Replace/ }), 0.6, 600);
      t.say("The preview says what twelve would cost");
      await t.move({ x: 1000, y: 480 }, 0.4);
      await t.hold(0.8);
      const costs = t.page.locator("div.bg-amber-50", { hasText: "These pairs share" });
      await t.zoom(costs, 700, 0.6);
      t.say("Puck and Quince would share an actor, and meet");
      await t.hold(2.2);
      await t.zoom(null, 0, 0.5);
      t.say("So keep thirteen, and choose Extend");
      await t.click(t.page.getByText("Dismiss", { exact: true }), 0.5);
      await t.click(suggest, 0.4, 500);
      await t.click(field, 0.4);
      await clear(t);
      await t.key("Delete");
      await t.click(t.page.getByRole("button", { name: /^Extend/ }), 0.5, 600);
      t.say("Your cast stays, the open parts find an actor");
      await t.move({ x: 1000, y: 400 }, 0.4);
      const plan = t.page.getByText(/^Suggested:/).locator("xpath=ancestor::div[contains(@class,'rounded-lg')][1]");
      await t.zoom(plan, 900, 0.6);
      await t.hold(2.4);
      await t.zoom(null, 0, 0.5);
      await t.click(t.page.getByRole("button", { name: "Apply", exact: true }), 0.5, 500);
      await t.move({ x: 1150, y: 330 }, 0.3);
      await t.hold(0.9);
    },
    async quick(t) {
      await open(t, "s6-quick.sss.json");
      const head = t.page.getByRole("heading", { name: "Quick-change Warnings" });
      await t.page.evaluate((d) => scrollBy({ top: d, behavior: "instant" }), (await head.boundingBox()).y - 130);
      await t.page.waitForTimeout(400);
      t.place(1000, 600);
      t.say("⚡ Too little time to change costume");
      await t.hold(0.8);
      const cards = t.page.locator("div.bg-amber-50.rounded", { hasText: "gap" });
      await t.zoom(cards.first(), 900, 0.7);
      await t.hold(1.8);
      await t.zoom(null, 0, 0.5);
      t.say("You say how much time is enough: in ⚙ Settings");
      await t.click(t.button("Open settings"), 0.7, 500);
      const dialog = t.page.getByRole("dialog"),
        number = dialog.locator("input[type=number]");
      const inner = number.first();
      await number.nth(3).evaluate((e) => {
        for (let p = e.parentElement; p; p = p.parentElement)
          if (p.scrollHeight > p.clientHeight + 5 && getComputedStyle(p).overflowY !== "visible") {
            p.scrollTop = 1e6;
            const over = e.getBoundingClientRect().bottom;
            if (over < 500) p.scrollTop -= 500 - over;
            break;
          }
      });
      await t.page.waitForTimeout(300);
      await t.zoom(await around(number.first(), number.nth(3)), 760, 0.6);
      await t.click(inner, 0.5);
      await clear(t);
      await t.type("0.5", 5);
      await t.hold(0.7);
      t.say("And the least time an actor should be on stage");
      await t.click(number.nth(3), 0.5);
      await clear(t);
      await t.type("25", 5);
      await t.hold(1.1);
      await t.zoom(null, 0, 0.5);
      await t.click(dialog.getByRole("button", { name: "Save", exact: true }), 0.6, 500);
      t.say("Two changes under half a minute are left");
      await t.move({ x: 1150, y: 480 }, 0.4);
      await t.hold(2);
    },
    async loads(t) {
      await open(t, "s7-loads.sss.json");
      t.place(1100, 520);
      t.say("Lines, words and time for each actor");
      await t.hold(0.4);
      await t.zoom(view(160, 165, 960), 960, 0.6);
      await t.hold(1.6);
      t.say("Sort them by time on stage");
      await pick(t, t.page.getByLabel("Sort:"), "Stage Time");
      await t.hold(1.3);
      t.say("⚠ marks less than 25 minutes on stage");
      await t.move({ x: 900, y: 632 }, 0.4);
      await t.hold(1.9);
      t.say("? explains Suggest, with notes on doubling");
      await t.click(t.page.getByRole("button", { name: "?", exact: true }), 0.5, 300);
      await t.zoom(view(210, 236, 860), 860, 0.6);
      await t.hold(2.2);
    },
    async who(t) {
      await open(t, "s7-loads.sss.json");
      t.place(1100, 520);
      const jump = async (l, y) => {
        await t.page.evaluate((d) => scrollBy({ top: d, behavior: "instant" }), (await l.boundingBox()).y - y);
        await t.page.waitForTimeout(300);
      };
      await jump(t.button("Suggest"), 130);
      const nina = chip(t, "Nina Frost"),
        milo = chip(t, "Milo Hart");
      await t.zoom(await around(chip(t, "Ana Ruiz"), nina), 900, 0);
      t.say("Nina leaves, and Jon Webb takes over: click the name");
      await t.hold(1);
      await t.click(nina.getByText("Nina Frost", { exact: true }), 0.6, 300);
      await clear(t);
      await t.frame(8);
      await t.type("Jon Webb", 3);
      await t.key("Enter", 300);
      t.say("He has both her parts, Quince and Egeus");
      await t.ring(chip(t, "Jon Webb"));
      await t.hold(1.9);
      await t.ring(null);
      t.say("Milo leaves too: ✕ removes an actor, and asks first");
      await t.click(milo.getByRole("button", { name: "Remove Milo Hart" }), 0.7, 400);
      await t.hold(1.7);
      await t.click(t.page.getByRole("button", { name: "Yes", exact: true }), 0.6, 500);
      t.say("Now his parts need an actor again");
      await t.zoom(null, 0, 0.5);
      await bring(t, card(t, "Tom Snout"), 230, 1);
      await t.ring(card(t, "Tom Snout"));
      await t.hold(1.7);
      await t.ring(null);
      t.say("Choose someone on the card, or Suggest with Extend");
      await t.move(t.page.getByRole("combobox", { name: "Actor for Tom Snout", exact: true }), 0.6);
      await t.hold(1.9);
    },
  },
});
