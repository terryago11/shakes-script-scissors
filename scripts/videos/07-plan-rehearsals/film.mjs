import { film } from "../kit.mjs";
// ---- helpers ----
const tab = (t, name) => t.page.getByRole("button", { name, exact: typeof name === "string" }).first();
const bring = async (t, locator, y, seconds = 0) => {
  const d = Math.round((await locator.boundingBox()).y - y);
  if (seconds) await t.scroll(d, seconds);
  else await t.page.evaluate((d) => scrollBy({ top: d, behavior: "instant" }), d);
  await t.page.waitForTimeout(250);
};
/** Scroll inside a box, filmed */
const scrollIn = async (t, locator, pixels, seconds) => {
  let done = 0;
  await t.glide(seconds, async (e) => {
    const at = Math.round(pixels * e);
    await locator.evaluate((x, d) => {
      let box = x;
      while (box && !(box.scrollHeight > box.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(box).overflowY)))
        box = box.parentElement;
      box.scrollTop += d;
    }, at - done);
    done = at;
  });
};

await film({
  dir: import.meta.dirname,
  number: 7,
  title: "Plan rehearsals",
  subtitle: "Julius Caesar, the first week",
  next: "Cast the play",
  scenes: {
    async matrix(t) {
      await t.open("start.sss.json", "/dashboard");
      t.place(700, 440);
      t.say("Week one: who is called, and when?");
      await t.hold(1.5);
      await t.click(tab(t, "Matrix"), 0.7, 400);
      t.say("The Matrix: every part in every scene");
      await t.zoom({ x: 24, y: 90, width: 860, height: 420 }, 920, 0.6);
      await t.hold(1.5);
      t.say("Count it in Lines, Words or Time");
      await t.click(tab(t, "Words"), 0.6);
      await t.hold(0.8);
      await t.click(tab(t, "Time"), 0.3);
      await t.hold(1.3);
      // A column wide enough for the total of his minutes
      t.say("Click Decius Brutus: only his scenes");
      await t.click(t.button("Filter to scenes with Decius Brutus"), 0.7, 400);
      await t.move({ x: 700, y: 640 }, 0.4);
      await t.hold(1.4);
      await t.zoom(null, 0, 0.5);
      t.say("Then Act 2, Scene 1: only who is in it");
      await t.click(
        t.page
          .locator("tbody tr")
          .filter({ hasText: /ACT 2.*Scene 1/ })
          .first()
          .locator("td")
          .first(),
        0.6,
        400,
      );
      await t.hold(2);
      t.say("Clear shows everyone again");
      await t.click(tab(t, "Clear"), 0.6, 400);
      await t.hold(1);
    },
    async charts(t) {
      await t.open("start.sss.json", "/dashboard?tab=matrix");
      await tab(t, "Time").click();
      await t.page.waitForTimeout(300);
      t.place(330, 300);
      t.say("Charts, Bar: who is on stage the longest");
      await t.click(tab(t, "Charts"), 0.6, 400);
      await t.hold(1.8);
      t.say("Or who carries the most lines");
      await t.click(tab(t, /^Lines/), 0.6, 400);
      await t.hold(1.4);
      t.say("Presence: where in the play each part speaks");
      await t.click(tab(t, "Presence"), 0.6, 400);
      await t.hold(1.8);
      await t.scroll(170, 0.5);
      t.say("Pick out Marcus Brutus…");
      await t.click(t.button("Filter to Marcus Brutus"), 0.7, 500);
      await t.hold(1.2);
      t.say("…and see him scene by scene");
      // Room below the page, so that the caption does not cover the last scenes
      await t.page.evaluate(() => {
        document.body.style.paddingBottom = "110px";
      });
      await bring(t, t.page.getByRole("heading", { name: "By scene" }), 175, 1.3);
      await t.move({ x: 700, y: 150 }, 0.3);
      await t.hold(1.7);
    },
    // From here on Act 3, Scene 1 is divided in the project (divided.sss.json): Antony alone with the body is Part B
    async calls(t) {
      await t.open("divided.sss.json", "/dashboard?tab=chart");
      await tab(t, "Presence").click();
      await t.page.waitForTimeout(400);
      t.place(420, 420);
      t.say("Rehearsal: each actor’s scenes, for the calls");
      await t.click(tab(t, "Rehearsal"), 0.6, 400);
      await t.hold(1.5);
      await t.click(t.page.getByPlaceholder("Filter actors/characters…"), 0.6);
      t.say("Type a name: Cleo Park plays 5 parts in 9 scenes");
      await t.type("cleo", 4);
      await t.page.waitForTimeout(200);
      await t.zoom({ x: 24, y: 225, width: 600, height: 300 }, 660, 0.6);
      await t.hold(2.3);
    },
    async blocks(t) {
      await t.open("divided.sss.json", "/dashboard?tab=rehearsal");
      await t.page.getByPlaceholder("Filter actors/characters…").fill("cleo");
      await t.page.waitForTimeout(300);
      t.place(560, 246);
      const right = (y) => t.zoom({ x: 660, y: y + 5, width: 590, height: 312 }, 660, 0.7);
      // The camera goes on from where the last scene left it
      await t.zoom({ x: 24, y: 225, width: 600, height: 300 }, 660, 0);
      t.say("Suggested blocks: scenes that share people");
      await t.hold(0.35);
      await right(222);
      await t.hold(1.7);
      t.say("Long scenes are divided at major entrances");
      await t.hold(1.7);
      t.say("By actor: doubling is taken into account");
      await t.click(tab(t, "By actor"), 0.7, 400);
      await t.hold(1.2);
      t.say("★ Full company: the parts that need nearly everyone");
      await right(300);
      await t.hold(1.9);
      t.say("Divided a scene yourself? Choose Your parts");
      await right(222);
      await t.hold(0.3);
      await t.click(tab(t, "Your parts"), 0.6, 400);
      await t.hold(1.1);
      const heading = t.page.getByText("Block 4", { exact: true }),
        card = (inside) =>
          inside.locator("xpath=ancestor::div[contains(@class,'rounded-lg') and contains(@class,'p-4')]").first();
      t.say("Act 3, Scene 1, Part A calls all fourteen actors");
      await t.move({ x: 980, y: 690 }, 0.3);
      await t.scroll(Math.round((await card(heading).boundingBox()).y - 345), 1.1);
      const partB = await card(heading).boundingBox(),
        w = 770,
        h = (w * 9) / 16,
        view = (y, seconds) => t.zoom({ x: 660, y: y + h * 0.42, width: 590, height: 0 }, w, seconds);
      await view(partB.y - 280, 0.5);
      await t.hold(1.7);
      // Lower, so that the caption does not cover which part it is
      t.say("Part B, Antony beside the body: only three");
      await t.ring(partB);
      await view(partB.y + partB.height - h * 0.86, 0.5);
      await t.hold(2);
      await t.ring(null);
    },
    async short(t) {
      await t.open("divided.sss.json", "/dashboard?tab=rehearsal");
      await tab(t, "By actor").click();
      await t.page.waitForTimeout(300);
      t.place(980, 420);
      t.say("Some blocks are too short for a call?");
      await t.scroll(1040, 1.1);
      const short = await t.page.getByText("Block 3", { exact: true }).boundingBox();
      await t.ring({ x: 1160, y: short.y - 5, width: 82, height: 48 });
      await t.hold(1.5);
      await t.ring(null);
      await t.click(t.page.getByTitle("Settings"), 0.6, 500);
      const box = t.page.getByRole("dialog"),
        min = box.locator("input[type=number]").nth(1),
        save = box.getByRole("button", { name: "Save", exact: true });
      t.say("Set the shortest one in Settings: 10 minutes");
      await scrollIn(t, min, (await save.boundingBox()).y - 590, 0.6);
      const m = await min.boundingBox();
      await t.zoom({ x: m.x, y: m.y - 20, width: 340, height: 260 }, 700, 0.5);
      await t.click(min, 0.4);
      await t.page.keyboard.press("ControlOrMeta+a");
      await t.type("10", 6);
      await t.hold(1);
      await t.click(save, 0.5, 600);
      t.say("Now every block runs 10 minutes or more");
      await t.zoom(null, 0, 0.5);
      await t.move({ x: 960, y: 640 }, 0.3);
      await t.hold(1.6);
      t.say("In no block: what is left, so no scene is lost");
      await bring(t, t.page.getByText("In no block", { exact: true }), 170, 1.1);
      await t.hold(2);
      t.save(await t.project(), "stage1.sss.json");
    },
    async props(t) {
      await t.open("stage1.sss.json", "/dashboard?tab=rehearsal");
      t.place(500, 330);
      t.say("Props: a first list from the text");
      await t.click(tab(t, "Props"), 0.6, 400);
      await t.hold(1.5);
      const mark = t.page.getByText("Act 3, scene 2: ~l.183", { exact: true }).first();
      await t.zoom({ x: 24, y: 330, width: 560, height: 330 }, 760, 0.6);
      t.say("Point at a mark to read the words around it");
      await t.move(mark, 0.6);
      await t.page.waitForTimeout(300);
      await t.hold(2.2);
    },
    async missing(t) {
      await t.open("start.sss.json", "/dashboard?tab=props");
      t.place(560, 300);
      // The first check fills the picture: the others below it are not a subject here
      t.say("Integrity: loose ends in the draft");
      await t.zoom({ x: 0, y: 0, width: 600, height: 200 }, 620, 0.6);
      await t.click(tab(t, /^Integrity/), 0.6, 400);
      await t.hold(0.8);
      await t.click(t.button(/Entrance\/Exit Checks/), 0.6, 400);
      await t.hold(0.5);
      await t.zoom({ x: 24, y: 230, width: 780, height: 170 }, 860, 0.6);
      t.say("Act 4, Scene 3: nobody wrote that they come on");
      const line = await t.page.getByText("Caius Cassius; Marcus Brutus").first().boundingBox();
      await t.ring({ ...line, width: 285 });
      await t.hold(2.3);
      await t.ring(null);
      await t.zoom(null, 0, 0.4);
      t.say("So write it into the script");
      await t.click(t.page.getByRole("button", { name: /^Script/ }).first(), 0.5, 350);
      await t.click(t.page.getByRole("button", { name: /Standard/ }).first(), 0.4, 200);
    },
    async write(t) {
      await t.open("start.sss.json");
      await t.at("That you have wronged me", 330);
      t.place(700, 420);
      t.say("Act 4, Scene 3: ✎ Edit, then ⊕ Edit SDs");
      await t.hold(0.6);
      await t.click(t.button("✎ Edit"), 0.6, 400);
      await t.click(t.button(/Edit SDs/), 0.6, 500);
      const speech = await t.speech("That you have wronged me"),
        top = (await speech.boundingBox()).y;
      const zones = t.page.locator(".group\\/insert"),
        n = (await zones.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().y))).filter((y) => y < top).length - 1,
        gap = zones.nth(n);
      t.say("In the gap above the speech: + Insert SD");
      const g = await gap.boundingBox(),
        here = { x: 24, y: g.y - 70, width: 700, height: 300 };
      await t.zoom(here, 800, 0.6);
      await t.move({ x: g.x + 120, y: g.y + 4 }, 0.4);
      await t.page.waitForTimeout(300);
      await t.hold(0.9);
      await t.click(gap.getByRole("button", { name: "+ Insert SD" }), 0.4, 400);
      t.say("Entrance and both names are chosen as you type");
      const box = t.page.getByRole("dialog");
      await t.zoom({ x: 340, y: 118, width: 600, height: 460 }, 1030, 0.5);
      await t.type("Enter Brutus and Cassius", 2);
      await t.page.waitForTimeout(250);
      await t.hold(1.8);
      await t.click(box.getByRole("button", { name: "Insert", exact: true }), 0.6, 500);
      t.say("Now the script says who comes on");
      await t.zoom(here, 800, 0.6);
      await t.hold(1.6);
      t.save(await t.project(), "stage2.sss.json");
    },
    async gone(t) {
      await t.open("stage2.sss.json", "/dashboard?tab=integrity");
      await t.button(/Entrance\/Exit Checks/).click();
      await t.page.waitForTimeout(400);
      t.place(900, 420);
      await t.zoom({ x: 24, y: 230, width: 780, height: 170 }, 860, 0);
      t.say("Act 4, Scene 3 is off the list");
      await t.hold(2);
      t.say("Small parts: fewer than 10 lines");
      await t.zoom({ x: 656, y: 425, width: 590, height: 220 }, 660, 0.7);
      await t.hold(2);
    },
    async flagged(t) {
      await t.open("stage2.sss.json", "/dashboard?tab=integrity");
      await t.button(/Removed \/ Flagged/).click();
      await t.page.getByRole("button", { name: "▼", exact: true }).first().click();
      await t.page.waitForTimeout(400);
      t.place(760, 330);
      // 900 wide, and so high that the last heading of the page stays below the picture, also when the list gets 40 pixels shorter
      const low = (await t.button(/Name Diagnostics/).boundingBox()).y - 8,
        look = (x, seconds, bottom = low) => {
          const h = (900 * 9) / 16;
          return t.zoom({ x, y: bottom - h + h * 0.42, width: 800, height: 0 }, 900, seconds);
        };
      await look(0, 0);
      t.say("⚑ Popilius Lena is to go. He has no lines left…");
      await t.hold(2.1);
      const list = t.page.getByText("Still mentioned in stage directions").locator("../.."),
        b = await list.boundingBox();
      t.say("…but two stage directions still have him");
      await t.ring({ x: b.x + 6, y: b.y + 4, width: b.width - 12, height: b.height - 8 });
      await t.hold(2.1);
      await t.ring(null);
      t.say("Remove… takes him out of them, too");
      await look(380, 0.6);
      await t.click(t.page.getByRole("button", { name: "Remove…" }).first(), 0.6, 500);
      const box = t.page.getByRole("dialog");
      await look(190, 0.4, low - 40);
      await t.hold(1.3);
      await t.click(box.getByRole("button", { name: "Remove", exact: true }), 0.6, 500);
      t.say("Only his name is left, in one of them");
      await look(0, 0.6, low - 40);
      await t.move({ x: 760, y: 330 }, 0.3);
      await t.hold(1.9);
    },
  },
});
