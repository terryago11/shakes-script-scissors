import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { film, wordToPdf } from "../kit.mjs";

const DOC = "As You Like It, cuts.docx";
// The upper left of the page, one and a half times as large: the bar with the draft's name, and Settings beside it
const view = (width) => ({ x: 0, y: 0, width, height: ((width * 9) / 16) * 0.82 });
const bar = (t) => t.page.locator('header a[title*="ashboard"]').first();
const settings = (t) => t.page.getByRole("dialog", { name: "Settings" });
/** Scroll inside Settings until something stands `y` pixels below the top of the screen */
async function scrollIn(t, target, y, seconds = 0.7) {
  const by = (await target.boundingBox()).y - y;
  let done = 0;
  await t.glide(seconds, async (e) => {
    const at = Math.round(by * e);
    await target.evaluate((x, d) => {
      let box = x;
      while (!/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
      box.scrollTop += d;
    }, at - done);
    done = at;
  });
}
/** The app's messages stand where the caption stands: put it above them, `px` from the bottom */
const raise = (t, px) =>
  t.page.evaluate((px) => {
    let s = document.getElementById("film-raise");
    if (!s) {
      s = document.createElement("style");
      s.id = "film-raise";
      document.head.append(s);
    }
    s.textContent = `#film>div:nth-child(2){bottom:${px}px!important}`;
  }, px);
const start = async (t, file) => {
  await t.open(file);
  await t.at("Come, shall we go and kill us venison", 100);
};

await film({
  dir: import.meta.dirname,
  number: 5,
  title: "Drafts, and a cut from Word",
  subtitle: "As You Like It, cut by two people",
  next: "Shape the evening",
  scenes: {
    async draft(t) {
      await start(t, "drafts.sss.json");
      t.place(760, 420);
      t.say("Your cuts live in a draft");
      await t.hold(1.5);
      await t.zoom(bar(t), 460);
      t.say("This one is called “First pass”");
      await t.ring(bar(t).locator("span.not-italic"));
      await t.hold(2);
      await t.ring(null);
      t.say("⚙ Settings: + New starts another draft");
      await t.zoom(null);
      await t.click(t.page.getByTitle("Settings"), 0.7, 500);
      await t.zoom(view(860), 860);
      await t.hold(0.6);
      await t.click(settings(t).getByRole("button", { name: "+ New" }), 0.6, 400);
      const dialog = t.page.getByRole("dialog", { name: "New Draft" });
      await dialog.locator("input").evaluate((e) => {
        e.focus();
        e.select();
      });
      await t.hold(0.4);
      await t.type("Matinee", 3);
      t.say("Clone the first pass to carry on from there");
      await t.click(dialog.locator("select"), 0.6);
      await dialog.locator("select").selectOption({ label: "Clone from: First pass (current)" });
      await t.page.waitForTimeout(200);
      await t.hold(1.5);
      await t.click(dialog.getByRole("button", { name: "Create" }), 0.6, 400);
      t.say("You are in the new draft at once");
      await t.ring(bar(t));
      await t.hold(1.9);
      await t.ring(null);
      t.save(await t.project(), "change.sss.json");
    },
    async change(t) {
      await start(t, "change.sss.json");
      await t.page.getByTitle("Settings").click();
      await t.page.waitForTimeout(500);
      await t.zoom(view(860), 860, 0);
      t.place(620, 330);
      const box = settings(t);
      t.say("Rename gives it a better name");
      await t.click(box.getByRole("button", { name: "Rename" }), 0.6);
      await box.getByLabel("New name for this draft").evaluate((e) => e.select());
      await t.hold(0.3);
      await t.type("School matinee", 3);
      await t.key("Enter");
      await t.hold(1.3);
      t.say("Pick a draft in the list to go back to it");
      await t.hold(0.4);
      await t.click(box.getByLabel("Draft", { exact: true }), 0.6);
      await box.getByLabel("Draft", { exact: true }).selectOption({ label: "First pass" });
      await t.page.waitForTimeout(400);
      await t.ring(bar(t));
      await t.hold(1.8);
      await t.ring(null);
      await t.click(box.getByLabel("Close settings"), 0.6, 400);
      await t.zoom(null, 0, 0.6);
      await t.hold(0.3);
      t.save(await t.project(), "import.sss.json");
    },
    async document(t) {
      // The real pages of the document. The frames that the captions speak of are places on the second and the sixth page.
      wordToPdf(t.path(DOC), t.made(""));
      execFileSync("pdftoppm", ["-r", "130", "-png", t.made(DOC.replace(".docx", ".pdf")), t.made("page")]);
      const places = {
        2: `<b id="similes" style="left:15.96%;top:23.76%;width:54.59%;height:23.76%"></b>`,
        6: `<b id="question" style="left:12.40%;top:34.80%;width:41.69%;height:1.78%"></b>`,
      };
      writeFileSync(
        t.made("pages.html"),
        `<!DOCTYPE html><meta charset="utf-8"><title>${DOC}</title><style>body{margin:0;padding:22px 0;background:#d6d3d1;display:grid;grid-template-columns:580px 580px;justify-content:center;gap:22px}.page{position:relative;height:0;padding-bottom:141.42%;box-shadow:0 2px 10px #0003}.page img{position:absolute;width:100%;height:100%}.page b{position:absolute}</style>${[1, 2, 3, 4, 5, 6, 7].map((n) => `<div class="page"><img src="page-${n}.png">${places[n] ?? ""}</div>`).join("")}`,
      );
      await t.page.goto(pathToFileURL(t.made("pages.html")).href);
      await t.page.waitForTimeout(500);
      t.pointer(false);
      t.say("The dramaturg sends cuts as a Word document");
      await t.hold(2.2);
      t.say("Yellow means: this can go");
      await t.zoom(t.page.locator("#similes"), 620, 0.9);
      await t.hold(2);
      await t.zoom(null, 0, 0.7);
      const question = t.page.locator("#question");
      await t.scroll((await question.boundingBox()).y - 330, 1.4);
      t.say("One yellow line is a question, not a cut");
      await t.zoom(question, 620, 0.9);
      await t.hold(2.2);
    },
    async import(t) {
      await start(t, "import.sss.json");
      t.place(900, 420);
      const box = settings(t),
        near = (name) => box.getByRole("button", { name });
      /** The part of Settings from `y` down, `width` pixels wide */
      const part = (y, width) => ({ x: 640 - width / 2, y, width, height: ((width * 9) / 16) * 0.84 });
      t.say("The app can read that document");
      await t.hold(0.8);
      await t.click(t.page.getByTitle("Settings"), 0.7, 500);
      const open = near(/^Import cuts from a Word document/);
      t.say("⚙ Settings: Import cuts from a Word document");
      await t.zoom(part(100, 960), 960);
      await scrollIn(t, open, 330, 0.8);
      await t.hold(0.8);
      await t.click(open, 0.6, 400);
      const label = box.getByText("Import cuts from Word", { exact: true }),
        tick = box.getByRole("checkbox").last();
      await scrollIn(t, label, 122, 0.8);
      t.say("Only highlighted text becomes a cut");
      await t.hold(2.8);
      await t.click(tick, 0.6);
      await t.hold(0.3);
      await t.click(near("Continue →"), 0.5, 400);
      const pick = async (file, seconds) => {
        const picked = t.page.waitForEvent("filechooser");
        picked.catch(() => {});
        await t.click(near("↑ Choose .docx file"), seconds, 100);
        await (await picked).setFiles(t.path(file));
      };
      t.say("By mistake, you choose the cuts for another play");
      await t.zoom(part(102, 700), 700, 0.5);
      await t.hold(0.6);
      await pick("Much Ado, cuts.docx", 0.6);
      await box.getByText("Import failed").waitFor();
      await t.page.waitForTimeout(400);
      t.say("The app refuses it, and says why");
      await t.move({ x: 880, y: 300 }, 0.4);
      await t.hold(2.6);
      t.say("← Try another file, and choose the right one");
      await t.click(near("← Try another file"), 0.6, 300);
      await t.hold(0.3);
      await pick(DOC, 0.5);
      const create = near("Create draft");
      await create.waitFor();
      await t.page.waitForTimeout(400);
      await t.move({ x: 880, y: 300 }, 0.4);
      t.say("How much matched, and what will be cut");
      await t.hold(3);
      await t.ring(box.getByText("Could we do without this messenger altogether"));
      t.say("The question is not in the play, so it is listed");
      await t.hold(2.4);
      await t.ring(null);
      const name = box.getByPlaceholder("Draft name");
      await t.click(name, 0.6);
      await name.evaluate((e) => e.select());
      await t.hold(0.2);
      await t.type("From the dramaturg", 2);
      t.say("Create draft adds it as a new draft");
      await t.hold(0.5);
      await t.click(create, 0.6, 500);
      await t.hold(1.1);
      await t.click(near("View in script →"), 0.7, 1200);
      t.say("It starts from the full play, not from your draft");
      await t.zoom(null, 0, 0.6);
      await t.hold(2.4);
      t.save(await t.project(), "result.sss.json");
    },
    async result(t) {
      await t.open("result.sss.json");
      await t.at("O yes, into a thousand similes", 110);
      t.place(760, 420);
      t.say("The yellow lines are struck out in the new draft");
      await t.zoom(view(900), 900);
      await t.hold(2);
      await t.zoom(null, 0, 0.6);
      t.say("Compare it with your own: Script, Side by side");
      await t.click(t.page.getByRole("button", { name: /^Script/ }).first(), 0.7, 400);
      await t.click(t.page.locator("header").getByRole("button", { name: "Side by side" }), 0.6, 900);
      await t.hold(0.5);
      await t.click(t.page.getByLabel("Right:"), 0.7);
      await t.page.getByLabel("Right:").selectOption({ label: "First pass" });
      await t.page.waitForTimeout(700);
      await t.hold(0.8);
      t.say("Left and Right: two drafts. ● is the one you edit");
      await t.zoom({ x: 0, y: 0, width: 900, height: 415 }, 900);
      await t.hold(2.2);
      await t.zoom(null);
      t.say("The dramaturg’s cuts on the left, yours on the right");
      await t.scroll(-290, 1);
      await t.hold(2.4);
    },
    async delete(t) {
      await t.open("result.sss.json");
      await t.at("O yes, into a thousand similes", 110);
      await t.page.getByTitle("Settings").click();
      await t.page.waitForTimeout(500);
      await t.zoom(view(860), 860, 0);
      t.place(700, 380);
      const box = settings(t),
        list = box.getByLabel("Draft", { exact: true });
      t.say("No school matinee after all: pick its draft");
      await t.hold(0.6);
      await t.click(list, 0.6);
      await list.selectOption({ label: "School matinee" });
      await t.page.waitForTimeout(400);
      await t.hold(1.2);
      t.say("Delete asks first, because it is for good");
      await t.click(box.getByRole("button", { name: "Delete" }), 0.6);
      await t.move({ x: 640, y: 330 }, 0.35);
      await t.hold(1.7);
      await t.click(box.getByRole("button", { name: "Delete" }), 0.7, 500);
      t.say("Two drafts are left, and you are back in the first");
      await t.ring(bar(t));
      await t.hold(2.2);
      await t.ring(null);
      t.save(await t.project(), "export.sss.json");
    },
    async export(t) {
      await t.open("export.sss.json");
      await t.at("O yes, into a thousand similes", 110);
      await t.page.getByTitle("Settings").click();
      await t.page.waitForTimeout(500);
      await t.zoom(view(860), 860, 0);
      const box = settings(t),
        list = box.getByLabel("Draft", { exact: true }),
        html = box.getByRole("button", { name: /HTML/ });
      t.place(779.4, 265);
      t.say("Exports use the draft that is open");
      await t.ring(bar(t));
      await t.hold(1.9);
      await t.ring(null);
      t.say("To export the dramaturg’s cut, pick that draft first");
      await t.click(list, 0.6);
      await list.selectOption({ label: "From the dramaturg" });
      await t.page.waitForTimeout(400);
      await t.hold(1.5);
      // The camera then stands where the whole message will fit
      t.say("Then HTML, under Export");
      await t.zoom({ x: 240, y: 214, width: 800, height: 425 }, 900);
      await t.move(html, 0.6);
      await t.hold(0.5);
      // The message goes after 8 seconds. Filming takes much longer than what is filmed (4 seconds of it), so it has to wait
      await t.page.evaluate(() => {
        const real = window.setTimeout;
        window.setTimeout = (f, ms, ...a) => real(f, ms === 8000 ? 600000 : ms, ...a);
      });
      const file = t.page.waitForEvent("download"),
        { mouse } = t.page,
        up = mouse.up;
      mouse.up = async () => {
        mouse.up = up;
        await mouse.up();
        await raise(t, 96);
        t.say("The name of the file says which draft is in it");
      };
      await t.click(html, 0.1, 700);
      const name = (await file).suggestedFilename();
      console.log(name);
      const words = await t.page
        .getByRole("status")
        .filter({ hasText: name })
        .evaluate((e, name) => {
          const n = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
          while (n.nextNode()) {
            const at = n.currentNode.data.indexOf(name);
            if (at < 0) continue;
            const r = document.createRange();
            r.setStart(n.currentNode, at);
            r.setEnd(n.currentNode, at + name.length);
            const b = r.getBoundingClientRect();
            return { x: b.x - 6, y: b.y, width: b.width + 12, height: b.height };
          }
        }, name);
      await t.hold(0.3);
      /* the caption stays above the message */ const draw = t.frame;
      let n = 0;
      t.frame = async (k) => {
        const u = ++n / 18;
        await raise(t, 96 + 54 * u * u * (3 - 2 * u));
        await draw(k);
      };
      await t.zoom({ x: words.x - 6, y: 640, width: 560, height: 80 }, 560, 0.6);
      t.frame = draw;
      if (!(await t.page.getByRole("status").filter({ hasText: name }).isVisible())) throw new Error("the message is gone");
      await t.ring(words);
      await t.hold(2.5);
    },
  },
});
