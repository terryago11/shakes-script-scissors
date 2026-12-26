import { film } from "../kit.mjs";

// The upper left of the page, one and a half times as large: the red bar and the script in one picture
const view = (width) => ({ x: 0, y: 0, width, height: ((width * 9) / 16) * 0.82 });
const EDIT_SPEAKERS = "Click to edit speakers for this speech",
  CHANGE = "Click to change this speaker";
/** There is much to show: clicks and the camera quicker than usual */
function quick(t) {
  const { click, zoom } = t;
  t.click = (target, seconds = 0.6, wait) => click(target, seconds * 0.75, wait);
  t.zoom = (target, width, seconds = 0.7) => zoom(target, width, seconds * 0.8);
}
async function openEdit(t, scene, tool, text, y) {
  quick(t);
  await t.open(`${scene}.sss.json`);
  await t.button("✎ Edit").click();
  await t.button(tool).click();
  await t.at(text, y);
}
const tick = (t, speech) => t.click(speech.getByRole("button", { name: "✓" }), 0.5);
/** ⇄ Reassign: the name, the name in the box, the list, ✓ */
async function give(t, speech, to) {
  await t.click(speech.getByTitle(EDIT_SPEAKERS));
  await t.click(speech.getByTitle(CHANGE), 0.3);
  await t.hold(0.35);
  await speech.locator("select").selectOption({ label: to });
  await t.page.waitForTimeout(150);
  await t.hold(0.4);
  await tick(t, speech);
}
/** Beside the text, where nothing reacts to the cursor */
const aside = async (t, target, x = 560) => {
  const b = await target.boundingBox();
  await t.move({ x, y: b.y + b.height / 2 }, 0.35);
};
/** The project as the next scene opens it */
const keep = async (t, next) => t.save(await t.project(), `${next}.sss.json`);

await film({
  dir: import.meta.dirname,
  number: 4,
  title: "Who speaks, who enters",
  subtitle: "A Midsummer Night’s Dream, with three fairies",
  next: "Drafts, and a cut from Word",
  scenes: {
    async reassign(t) {
      quick(t);
      await t.open("reassign.sss.json");
      await t.at("Enter a Fairy at one door", 120);
      t.place(700, 420);
      t.say("Three actors play all the fairies");
      await t.hold(1.8);
      await t.click(t.button("✎ Edit"), 0.7);
      await t.at("Enter a Fairy at one door", 120);
      t.say("Give a speech to someone else: ⇄ Reassign");
      await t.zoom(view(860), 860);
      await t.click(t.button("⇄ Reassign"));
      await t.hold(0.2);
      const speech = await t.speech("Over hill, over dale");
      await give(t, speech, "Peaseblossom");
      await t.move({ x: 480, y: 330 }, 0.35);
      await t.hold(1.3);
    },
    async split(t) {
      await openEdit(t, "split", "⇄ Reassign", "Enter a Fairy at one door", 120);
      await t.zoom(view(860), 860, 0);
      t.place(480, 330);
      t.say("Share it between two: ⌥ Split/Indent");
      await t.hold(0.25);
      await t.scroll((await (await t.speech("Over hill, over dale")).boundingBox()).y - 100, 0.7);
      await t.click(t.button("⌥ Split/Indent"));
      await t.hold(0.35);
      t.say("Click the word where the second part begins");
      await t.hold(0.4);
      const second = () => t.page.locator('[data-unit-id="sp-0366:s2"]').first(),
        besideName = async () => ({ x: 480, y: (await second().boundingBox()).y + 14 });
      let w = await t.words("I do wander");
      await t.click({ x: w.x + 4, y: w.start.y }, 0.8);
      await t.move(await besideName(), 0.35);
      await t.hold(1.1);
      t.say("Changed your mind? ↩ merge joins them again");
      await t.hold(0.45);
      await t.click(second().getByRole("button", { name: "↩ merge" }), 0.7);
      await t.hold(0.6);
      t.say("Split it one couplet later");
      w = await t.words("And I serve");
      await t.click({ x: w.x + 8, y: w.start.y }, 0.7);
      await t.move(await besideName(), 0.35);
      await t.hold(0.7);
      t.say("And give the second part to Cobweb");
      await t.click(t.button("⇄ Reassign"));
      await give(t, second(), "Cobweb");
      await t.move({ x: 480, y: 330 }, 0.35);
      await t.hold(1.3);
      await keep(t, "entrance");
    },
    async entrance(t) {
      await openEdit(t, "entrance", "⇄ Reassign", "Over hill, over dale", 100);
      await t.zoom(view(860), 860, 0);
      t.place(480, 330);
      const sd = await t.speech("Enter a Fairy at one door"),
        clear = async () => t.move({ x: 620, y: (await sd.boundingBox()).y + 8 }, 0.35); // not the gap below, where + Insert SD would open
      t.say("But Peaseblossom and Cobweb have no entrance here");
      await t.hold(0.3);
      await t.scroll((await sd.boundingBox()).y - 120, 0.8);
      await t.hold(1.1);
      t.say("⊕ Edit SDs: change the stage directions");
      await t.click(t.button("⊕ Edit SDs"));
      await t.hold(1);
      t.say("⟳ sync entrances adds whoever has no entrance yet");
      await t.move(sd.getByRole("button", { name: "⟳ sync entrances" }), 0.55);
      await t.hold(0.7);
      await t.click(sd.getByRole("button", { name: "⟳ sync entrances" }), 0.1);
      await clear();
      await t.hold(1.4);
      t.say("Click a name to take it out");
      await t.click(sd.getByRole("button", { name: "A Fairy ×" }), 0.7);
      await clear();
      await t.hold(1);
      t.say("✎ changes the words");
      await t.click(sd.getByTitle("Edit stage direction text"), 0.7);
      await sd.locator("textarea").evaluate((e) => {
        const at = e.value.indexOf("a Fairy");
        e.setSelectionRange(at, at + 7);
      });
      await t.hold(0.4);
      await t.type("two Fairies", 2);
      await t.hold(0.2);
      await t.key("Enter");
      await t.hold(1.6);
      await keep(t, "lullaby");
    },
    async lullaby(t) {
      await openEdit(t, "lullaby", "⇄ Reassign", "You spotted snakes", 125);
      await t.zoom(view(860), 860, 0);
      t.place(560, 330);
      const verse = await t.speech("You spotted snakes"),
        refrain = await t.speech("Philomel, with melody");
      t.say("Two voices for the lullaby: ＋ add");
      await t.hold(0.6);
      await t.click(verse.getByTitle(EDIT_SPEAKERS));
      await t.click(verse.getByTitle("Add a speaker"), 0.5);
      await t.hold(0.3);
      await verse.locator("select").selectOption({ label: "Cobweb" });
      await t.page.waitForTimeout(150);
      await t.hold(0.4);
      await tick(t, verse);
      await t.hold(1);
      t.say("→ ALL gives a speech to everyone on stage");
      await t.click(refrain.getByTitle(EDIT_SPEAKERS));
      await t.click(refrain.getByRole("button", { name: "→ ALL" }), 0.5);
      await t.hold(1);
      await tick(t, refrain);
      await t.hold(1.3);
      t.say("Titania is to sleep: ↺ orig restores the speaker");
      await t.hold(1.2);
      await t.click(refrain.getByTitle(EDIT_SPEAKERS), 0.5);
      await t.click(refrain.getByRole("button", { name: "↺ orig" }), 0.6);
      await t.hold(0.4);
      await tick(t, refrain);
      await t.move({ x: 560, y: 330 }, 0.35);
      await t.hold(1.4);
      await keep(t, "song");
    },
    async song(t) {
      await openEdit(t, "song", "⇄ Reassign", "Come, now a roundel", 105);
      await t.zoom(view(860), 860, 0);
      t.place(560, 330);
      t.say("Titania asks for a dance and a song");
      await t.ring(await t.words("Come, now a roundel and a fairy song;"));
      await t.hold(1.8);
      await t.ring(null);
      t.say("♪⊛ Song/Dance: mark the dance");
      await t.click(t.button("♪⊛ Song/Dance"));
      const sing = await t.speech("Fairies sing.");
      await t.click(sing.getByRole("button", { name: "⊛ dance" }), 0.7);
      await t.move({ x: 560, y: 330 }, 0.35);
      await t.hold(1.3);
      t.say("Click a line to mark it as sung ♪");
      const last = (await (await t.speech("Hence, away!")).boundingBox()).y;
      await t.scroll(last - 250, 1.1);
      await t.page.waitForTimeout(200);
      for (const line of ["Hence, away!", "One aloof stand"]) {
        const at = await t.words(line);
        await t.click({ x: at.x + 60, y: at.start.y }, 0.6);
      }
      await t.move({ x: 560, y: 330 }, 0.35);
      await t.hold(1.4);
      await keep(t, "voice");
    },
    async voice(t) {
      await openEdit(t, "voice", "♪⊛ Song/Dance", "Hence, away!", 250);
      await t.zoom(view(860), 860, 0);
      t.place(560, 330);
      const speech = await t.speech("Hence, away!"),
        panel = t.page.getByText("Mustardseed", { exact: true }).last();
      t.say("Mustardseed keeps watch, heard but not seen");
      await t.hold(0.35);
      await t.ring(await t.words("One aloof stand sentinel."));
      await t.hold(1.7);
      await t.ring(null);
      t.say("But On Stage still lists Mustardseed");
      await t.zoom(null);
      await t.click(t.button("On Stage"), 0.6);
      const row = await panel.boundingBox();
      await t.move({ x: 960, y: 330 }, 0.3);
      await t.ring({ x: row.x - 22, y: row.y, width: 100, height: row.height });
      await t.hold(1.5);
      await t.ring(null);
      t.say("⊕ Edit SDs, then + note: write [within]");
      await t.click(t.button("⊕ Edit SDs"), 0.8);
      await t.hold(0.2);
      const b = await speech.boundingBox();
      await t.zoom({ x: 0, y: b.y - 60, width: 700, height: 200 }, 860, 0.6);
      await t.click(speech.getByRole("button", { name: "+ note" }), 0.5);
      await t.page.waitForTimeout(200);
      await t.move({ x: 480, y: b.y + 40 }, 0.25);
      await t.type("[within]", 3);
      await t.hold(0.2);
      // The name in the list is framed until the note takes it away
      await t.zoom(null, 0, 0.6);
      const now = await panel.boundingBox();
      await t.ring({ x: now.x - 22, y: now.y, width: 100, height: now.height });
      await t.hold(0.6);
      await t.ring(null);
      await t.key("Enter");
      t.say("Only a voice now: off the list, no entrance needed");
      await t.hold(2.4);
      await keep(t, "shared");
    },
    async shared(t) {
      await openEdit(t, "shared", "⇄ Reassign", "Enter three Fairies", 80);
      t.place(600, 330);
      t.say("Let these short speeches share one line of verse");
      await t.zoom(view(1000), 1000);
      await t.hold(1.4);
      t.say("⌥ Split/Indent: ⊕⇥ indents a line");
      await t.click(t.button("⌥ Split/Indent"));
      const own = await t.page.locator('[data-line-id="ftln-0969"]').first().boundingBox();
      await t.zoom({ x: 0, y: own.y - 95, width: 740, height: 350 }, 740); // from Peaseblossom’s name to the last of the four
      await t.hold(0.3);
      for (const line of ["ftln-0969", "ftln-0971", "ftln-0972"])
        await t.click(t.page.locator(`[data-line-id="${line}"] > button`).first(), 0.5);
      await t.move({ x: 600, y: 330 }, 0.35);
      await t.hold(1.4);
      await keep(t, "robin");
    },
    async robin(t) {
      await openEdit(t, "robin", "⊕ Edit SDs", "Come, wait upon him", 190);
      t.place(620, 420);
      t.say("Robin should see Titania lead Bottom away");
      await t.zoom(view(860), 860);
      await t.hold(1.4);
      const speech = await t.speech("Come, wait upon him"),
        top = (await speech.boundingBox()).y;
      t.say("Point at the gap, and click + Insert SD");
      await t.move({ x: 200, y: top - 6 }, 0.55);
      await t.page.waitForTimeout(250);
      await t.hold(0.7);
      await t.click({ x: 110, y: top - 4 }, 0.4);
      const dialog = t.page.getByRole("dialog");
      await t.page.waitForTimeout(300);
      t.say("Write your own stage direction");
      await t.zoom({ x: 160, y: 130, width: 960, height: 414 }, 960, 0.6);
      await t.type("Enter Robin, unseen.", 2);
      t.say("The app sees who it is, and that he enters");
      await t.hold(2);
      await t.click(dialog.getByRole("button", { name: "Insert", exact: true }), 0.7);
      await t.zoom(view(860), 860, 0.6);
      await t.hold(1);
      t.say("Say whom she speaks to: + note beside the name");
      await t.click(speech.getByRole("button", { name: "+ note" }));
      await t.page.waitForTimeout(300);
      await t.type("[to the fairies]", 2);
      await t.key("Enter");
      await t.hold(1.2);
      const exit = t.page.locator('[data-unit-id="MND-stg-45"]').first();
      t.say("⟳ sync exits: all who are on stage go off");
      await t.scroll((await exit.boundingBox()).y - 300, 0.7);
      await t.click(exit.getByRole("button", { name: "⟳ sync exits" }), 0.8);
      await t.move({ x: 700, y: (await speech.boundingBox()).y + 70 }, 0.35);
      await t.ring(exit.getByRole("button", { name: "Robin Goodfellow ×" }));
      await t.hold(1.6);
      await t.ring(null);
      await keep(t, "cobweb");
    },
    async cobweb(t) {
      await openEdit(t, "cobweb", "⊕ Edit SDs", "Cobweb exits", 102);
      t.place(760, 330);
      t.say("Cobweb is sent off, yet Bottom still needs him");
      await t.ring((await t.speech("Cobweb exits")).getByText("Cobweb exits.").last());
      await t.hold(1.3);
      await t.ring(null);
      await t.zoom({ x: 0, y: 80, width: 1000, height: ((1000 * 9) / 16) * 0.84 }, 1000);
      await t.ring(await t.words("Cobweb to scratch."));
      await t.hold(1.6);
      await t.ring(null);
      t.say("So cut that exit: ✂ cut");
      const exit = await t.speech("Cobweb exits");
      await t.click(exit.getByRole("button", { name: "✂ cut" }), 0.8);
      await aside(t, await t.speech("Give me your neaf"), 760);
      await t.hold(1.1);
      const all = t.page.locator('[data-unit-id="sp-1545-emb-stg-0"]').first();
      await t.scroll((await all.boundingBox()).y - 280, 1);
      await t.page.waitForTimeout(200);
      t.say("He goes with the other fairies instead: + add");
      await t.click(all.locator("select"), 0.7);
      await all.locator("select").selectOption({ label: "Cobweb" });
      await t.page.waitForTimeout(150);
      await t.hold(0.5);
      await t.move({ x: 600, y: 395 }, 0.35);
      await t.ring(all.getByRole("button", { name: "Cobweb ×" }));
      await t.hold(1.5);
      await t.ring(null);
    },
  },
});
