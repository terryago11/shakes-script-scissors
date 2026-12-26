import { film } from "../kit.mjs";
// ---- helpers ----
/** A scene of the Dashboard list */
const row = (t, act, scene) =>
  t.page
    .locator("div[draggable=true]")
    .filter({ has: t.page.getByText(`Scene ${scene}`, { exact: true }) })
    .filter({ hasText: `ACT ${act}` })
    .first();
/** Scroll so that something stands y pixels below the top; seconds 0 = not filmed */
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
/** The list of scenes, 24 to 600 pixels from the left, as a camera target */
const list = (y, height = 200) => ({ x: 14, y, width: 780, height });
const time = async (t) => {
  await t.page.getByRole("button", { name: "Time", exact: true }).click();
  await t.page.waitForTimeout(300);
};
const pauseAfter = async (t, y) => {
  const all = t.page.getByRole("button", { name: "+ Add pause" });
  const ys = await all.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().y));
  return all.nth(ys.findIndex((v) => v > y));
};
/**
 * Drag a scene. Under a real hand the browser reports the drag all the time, so the amber line stays; Playwright reports it once
 * for each move, and the line would flicker. So each step is reported three times.
 */
const dragScene = async (t, from, to, seconds) => {
  const { mouse } = t.page,
    move = mouse.move.bind(mouse),
    style = await t.page.addStyleTag({ content: "div[draggable]{transition:none!important}" });
  mouse.move = async (x, y) => {
    await move(x, y);
    await move(x + 1, y);
    await move(x, y);
    await t.page.waitForTimeout(25);
  };
  await t.drag(from, to, seconds, 500);
  mouse.move = move;
  await style.evaluate((s) => s.remove());
};

await film({
  dir: import.meta.dirname,
  number: 6,
  title: "Shape the evening",
  subtitle: "Twelfth Night, from first scene to interval",
  next: "Plan rehearsals",
  scenes: {
    async length(t) {
      await t.open("start.sss.json");
      t.place(760, 430);
      t.say("How long is our Twelfth Night?");
      await t.hold(1.7);
      await t.zoom({ x: 992, y: 84, width: 288, height: 230 }, 450);
      t.say("The panel counts Lines, Words or Time");
      await t.hold(1);
      await t.click(t.page.getByRole("button", { name: "Words", exact: true }), 0.7);
      await t.hold(1.3);
      await t.click(t.page.getByRole("button", { name: "Time", exact: true }), 0.4);
      await t.hold(0.5);
      t.say("2h 18m, at 135 words per minute");
      await t.hold(2);
    },
    async speed(t) {
      await t.open("start.sss.json");
      await time(t);
      t.place(1136, 250);
      t.say("Your actors may speak faster than that");
      await t.hold(0.6);
      await t.click(t.page.getByTitle("Settings"), 0.7, 500);
      await t.hold(0.3);
      const box = t.page.getByRole("dialog"),
        slider = box.locator("input[type=range]");
      const down = (await slider.boundingBox()).y - 330;
      await scrollIn(t, slider, down, 0.6);
      const s = await slider.boundingBox(),
        at = (wpm) => ({ x: s.x + 8 + ((s.width - 16) * (wpm - 80)) / 140, y: s.y + s.height / 2 });
      t.say("Drag to the speed of your company");
      await t.zoom({ x: s.x - 20, y: s.y - 40, width: s.width + 40, height: 130 }, 560, 0.6);
      await t.drag(at(135), at(163), 1.2);
      await t.hold(0.7);
      t.say("Or click a common speed, then Save");
      await t.click(t.button("Experienced 150"), 0.6);
      await t.hold(1);
      await t.zoom(null, 0, 0.5);
      const save = box.getByRole("button", { name: "Save", exact: true }); // not further: the lines below are about the app
      await scrollIn(t, slider, (await save.boundingBox()).y - 590, 0.5);
      await t.click(save, 0.5, 500);
      t.say("Now it runs 2h 5m");
      await t.zoom({ x: 992, y: 84, width: 288, height: 230 }, 520, 0.6);
      await t.hold(1.7);
      t.save(await t.project(), "stage2.sss.json");
    },
    async order(t) {
      await t.open("stage2.sss.json");
      await time(t);
      t.place(420, 300);
      t.say("Click the project’s name for the Dashboard");
      await t.hold(0.8);
      await t.click(t.page.locator('header a[title*="ashboard"]'), 0.7, 1200);
      await t.hold(0.4);
      t.say("Every scene, with its running time");
      await t.hold(0.3);
      const [one, two] = [row(t, 1, 1), row(t, 1, 2)],
        b1 = await one.boundingBox();
      await t.zoom(list(b1.y, 200), 860);
      await t.hold(1.4);
      t.say("Open with the shipwreck: drag Scene 2 up by ⠿");
      await t.move({ x: 320, y: (await two.boundingBox()).y + 24 }, 0.5);
      await t.hold(0.4);
      const grip = await two.getByText("⠿").boundingBox();
      await dragScene(t, { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 }, { x: 60, y: b1.y + 8 }, 1.5);
      await t.hold(1.4);
      t.say("Keep a note with a scene: + add note");
      const first = t.page.locator("div[draggable=true]").first();
      await t.move({ x: 320, y: (await first.boundingBox()).y + 16 }, 0.3);
      await t.page.waitForTimeout(250);
      await t.click(first.getByRole("button", { name: "+ add note" }), 0.4);
      await t.type("Open on the storm");
      await t.key("Enter");
      await t.hold(1.3);
      t.save(await t.project(), "stage3.sss.json");
    },
    async interval(t) {
      await t.open("stage3.sss.json", "/dashboard");
      await time(t);
      const four = row(t, 2, 4);
      await bring(t, four, 150);
      t.place(700, 480);
      const song = t.page.getByText("Come away, come away").locator("..");
      t.say("A song takes longer than its words");
      await t.zoom(list(140, 330), 860, 0);
      await t.hold(1.4);
      await t.click(song.getByRole("button", { name: "+ time" }), 0.7);
      await t.hold(0.3);
      await t.type("3", 6);
      await t.hold(0.3);
      await t.key("Enter", 300);
      t.say("Add 3 minutes: Scene 4 now runs 9m 20s");
      await t.hold(2);
      t.say("The interval: + Add pause after Act 2");
      const five = row(t, 2, 5),
        pause = await pauseAfter(t, (await five.boundingBox()).y + 20);
      await t.click(pause, 0.8);
      await t.hold(0.6);
      t.say("Give it a name and its minutes");
      await t.click(t.page.getByPlaceholder("Pause name"), 0.3);
      await t.page.keyboard.press("ControlOrMeta+a");
      await t.type("Interval");
      const minutes = t.page.locator("input[type=number]");
      await t.click(minutes, 0.4);
      await t.page.keyboard.press("ControlOrMeta+a");
      await t.type("20", 5);
      await t.click(t.page.getByRole("button", { name: "Save", exact: true }), 0.4, 300);
      await t.hold(1);
      await t.zoom(null, 0, 0.5);
      await t.scroll(-(await t.page.evaluate(() => scrollY)), 0.9);
      t.say("With the song and the interval: 2h 28m");
      await t.zoom({ x: 1080, y: 86, width: 190, height: 80 }, 520, 0.6);
      await t.hold(1.9);
      t.save(await t.project(), "stage4.sss.json");
    },
    async parts(t) {
      await t.open("stage4.sss.json", "/dashboard");
      await time(t);
      const four = row(t, 3, 4);
      await bring(t, four, 130);
      t.place(660, 420);
      t.say("Act 3, Scene 4 runs over 20 minutes: divide it");
      await t.zoom(list(120, 330), 860, 0);
      await t.hold(1.8);
      await t.click(t.button(/6 places to divide/), 0.6, 400);
      t.say("The app suggests where people come on");
      await t.hold(1.8);
      await t.click(t.page.getByRole("button", { name: "Apply split here" }).nth(3), 0.6, 400);
      await t.hold(1);
      t.say("Or type the line number where a part ends");
      await t.zoom(list(150, 330), 940, 0.5);
      const icon = await four.getByTitle("Subdivide scene by line no").boundingBox(); // it grows when pointed at
      await t.click({ x: icon.x + 9, y: icon.y + icon.height / 2 }, 0.5, 500);
      await t.hold(0.3);
      const box = t.page.getByRole("dialog");
      await t.type("89", 6);
      await t.page.waitForTimeout(600);
      await t.hold(1.8);
      await t.click(box.getByRole("button", { name: "Split here" }), 0.4, 400);
      await t.zoom(list(120, 330), 860, 0.4);
      t.say("Three parts, each with its own time");
      await t.hold(1.7);
      const partB = t.page.locator("div.ml-4").filter({ hasText: "Scene 4 B" }),
        pause = partB.locator("xpath=following-sibling::*[1]").getByRole("button", { name: "+ Add pause" });
      t.say("A pause can go between two parts");
      await t.click(pause, 0.6);
      await t.click(t.page.getByPlaceholder("Pause name"), 0.3);
      await t.page.keyboard.press("ControlOrMeta+a");
      await t.type("Short break");
      await t.click(t.page.locator("input[type=number]"), 0.3);
      await t.page.keyboard.press("ControlOrMeta+a");
      await t.type("5", 5);
      await t.key("Enter", 300);
      await t.hold(1.3);
      t.save(await t.project(), "stage5.sss.json");
    },
    async script(t) {
      await t.open("stage5.sss.json", "/dashboard");
      await time(t);
      t.place(330, 150);
      t.say("The script follows the new order");
      await t.click(t.button(/^Script/), 0.6, 300);
      await t.click(t.button(/Standard/), 0.4, 1800);
      await t.page.waitForSelector("[data-line-id]");
      await t.move({ x: 700, y: 330 }, 0.5);
      await t.ring({ x: 28, y: 148, width: 330, height: 156 });
      await t.hold(1.8);
      await t.ring(null);
    },
    async breaks(t) {
      await t.open("stage5.sss.json");
      await time(t);
      const part = t.page.getByText("Part C", { exact: true }).first();
      await bring(t, part, 330);
      await t.page.waitForTimeout(500);
      t.place(700, 520);
      t.say("It shows the parts and the pauses too");
      const bar = await t.page.getByText("Short break").first().locator("..").boundingBox();
      await t.ring({ x: 40, y: bar.y - 6, width: 910, height: (await part.boundingBox()).y + 30 - bar.y });
      await t.hold(2);
      await t.ring(null);
      t.say("One break too many? Go back to the Dashboard");
      await t.hold(0.5);
      await t.click(t.page.locator('header a[title*="ashboard"]'), 0.8, 1200);
      await t.hold(1);
      const row = t.page
        .getByText("Short break", { exact: true })
        .locator("xpath=ancestor::*[.//button[@title='Remove pause']][1]");
      await bring(t, row, 330, 1.7);
      t.say("✕ takes the pause out, ✎ changes it");
      await t.zoom(list((await row.boundingBox()).y - 90, 220), 860, 0.5);
      await t.hold(0.6);
      await t.click(row.getByTitle("Remove pause"), 0.7, 400);
      await t.hold(1.3);
      await t.zoom(null, 0, 0.4);
      await t.scroll(-(await t.page.evaluate(() => scrollY)), 0.8);
      t.say("Without it, the evening is back to 2h 28m");
      await t.ring({ x: 1130, y: 84, width: 138, height: 94 });
      await t.hold(2);
      await t.ring(null);
      t.save(await t.project(), "stage6.sss.json");
    },
    async notice(t) {
      await t.open("stage6.sss.json", "/dashboard");
      await time(t);
      t.place(760, 420);
      t.say("⚠ An entrance is missing: who, and where?");
      await t.hold(1);
      await t.click(t.page.locator("details summary"), 0.7, 400);
      await t.zoom({ x: 24, y: 225, width: 620, height: 150 }, 800, 0.6);
      await t.ring(t.page.locator("details li").first().locator("span").first().locator(".."));
      await t.hold(1.7);
      await t.ring(null);
      t.say("Not an error: a prompt to write the direction");
      await t.hold(2.2);
    },
    async entrance(t) {
      await t.open("stage6.sss.json");
      await time(t);
      await t.at("Enter Lady Olivia with Malvolio", 330);
      t.place(620, 300);
      t.say("The Fool came on in the lines we cut");
      await t.hold(1.9);
      await t.click(t.button("✎ Edit"), 0.6, 400);
      await t.click(t.button(/Edit SDs/), 0.5, 400);
      const enter = await t.speech("Enter Lady Olivia with Malvolio");
      await t.zoom(enter, 760, 0.6);
      t.say("⟳ sync entrances adds him to this one");
      // On the way there the page is not told where the cursor is: each gap it crosses would open its + Insert SD
      const { mouse } = t.page,
        tell = mouse.move,
        sync = enter.getByRole("button", { name: /sync entrances/ });
      mouse.move = async () => {};
      await t.move(sync, 0.65);
      mouse.move = tell;
      await t.click(sync, 0.1, 400);
      await t.hold(1.8);
      t.say("Now look at the Dashboard again");
      await t.zoom(null, 0, 0.5);
      await t.move(t.button("✕ Done"), 0.4);
      await t.button("✕ Done").click();
      await t.page.waitForTimeout(300);
      await t.page
        .getByLabel("Dismiss")
        .click({ timeout: 2000 })
        .catch(() => {});
      await t.page.waitForTimeout(300);
      await t.frame(4);
      await t.click(t.page.locator('header a[title*="ashboard"]'), 0.7, 1200);
      t.say("The notice is gone, and it runs 2h 28m");
      await t.ring({ x: 1130, y: 84, width: 138, height: 94 });
      await t.hold(2.4);
      await t.ring(null);
      t.save(await t.project(), "stage7.sss.json");
    },
  },
});
