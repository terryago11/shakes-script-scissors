import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import JSZip from "jszip";
import { POST as castingSheet } from "@/app/api/export/casting-grid-pdf/route";
import { POST as cueScripts } from "@/app/api/export/cue-scripts-zip/route";
import { POST as lineBuddies } from "@/app/api/export/line-buddy-zip/route";
import { POST as wordScript } from "@/app/api/export/script-docx/route";
import { buildCueScript } from "@/lib/cuts/CueScriptBuilder";
import { setWords } from "@/lib/cuts/editCut";
import { exportLineBuddy } from "@/lib/cuts/LineBuddyExporter";
import { castingSheetCharacters } from "@/lib/export/castingGridPdf";
import { renderCueScriptPdf } from "@/lib/export/cueScriptPdf";
import { renderScriptDocx } from "@/lib/export/renderScriptDocx";
import { actorFileNames, sanitizeName } from "@/lib/export/fileNames";
import type { Cut } from "@/types/project";
import type { CueScript } from "@/types/cut";
import { allSpeeches, loadPlay, makeCut, makeDirection, makePlay, makeSpeech, skipWithoutTexts } from "./helpers";

const post = (body: unknown) => new Request("http://test/", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
const cast = (...names: string[]) => names.map((name, i) => ({ id: `a${i}`, name, color: "#3b82f6" }));
const cueScript = (over: Partial<CueScript> = {}): CueScript =>
  ({ actorId: "a", actorName: "Ann", playTitle: "Play", cutName: "Cut", characterNames: [], entries: [], ...over });
const inScene = { sceneId: "1.1", sceneTitle: "Scene 1", actTitle: "Act 1" };

test("every actor gets a file of their own in a ZIP", () => {
  const names = ["Dana Lee", "dana lee", "Dana Lee 2", "נעמי כהן", "李小龙", "José Núñez", "***", "?"];
  assert.deepEqual(actorFileNames(cast(...names), ".pdf"), [
    "Dana_Lee.pdf", "dana_lee_2.pdf", "Dana_Lee_2_2.pdf", "נעמי_כהן.pdf", "李小龙.pdf", "José_Núñez.pdf", "untitled.pdf", "untitled_2.pdf",
  ]);
  assert.equal(sanitizeName("../../etc/<b>"), "etc_b");
});

test("both ZIP downloads hold one file per actor", { skip: skipWithoutTexts }, async () => {
  for (const [route, suffix] of [[cueScripts, "cue_script.pdf"], [lineBuddies, "line_buddy.html"]] as const) {
    const res = await route(post({ playId: "Mac", cut: makeCut(), actors: cast("Sam", "Sam", "דנה", "נעם"), assignments: [] }));
    assert.equal(res.status, 200);
    const zip = await JSZip.loadAsync(await res.arrayBuffer());
    assert.deepEqual(Object.keys(zip.files), [`Sam_${suffix}`, `Sam_2_${suffix}`, `דנה_${suffix}`, `נעם_${suffix}`]);
  }
});

test("a request that is not an export request is answered with 400", async () => {
  const good = { playId: "Mac", cut: makeCut(), actors: [], assignments: [], characterLinks: [], viewMode: "clean" };
  const bad = ["not json", "null", "[]", {}, { ...good, playId: "Nope" }, { ...good, playId: 5 }, { ...good, cut: { id: 1 } }];
  for (const route of [castingSheet, cueScripts, lineBuddies, wordScript]) {
    for (const body of bad) assert.equal((await route(post(body))).status, 400, JSON.stringify(body));
  }
  for (const route of [castingSheet, cueScripts, lineBuddies]) {
    assert.equal((await route(post({ ...good, actors: "everyone" }))).status, 400);
  }
  assert.equal((await wordScript(post({ ...good, viewMode: "diff" }))).status, 400);
});

test("a PDF has a font for every letter, or says which it lacks", async () => {
  const render = async (text: string) => {
    const missing = new Set<string>();
    const pdf = await renderCueScriptPdf(cueScript({ entries: [{ type: "lines", text, ...inScene }] }), missing);
    return { usesWiderFont: pdf.includes("DejaVuSans"), missing: [...missing].join("") };
  };
  assert.deepEqual(await render("José says café — “quoted”"), { usesWiderFont: false, missing: "" });
  assert.deepEqual(await render("Łukasz Dvořák"), { usesWiderFont: true, missing: "" });
  assert.deepEqual(await render("שלום (עולם) مرحبا"), { usesWiderFont: true, missing: "" });
  assert.deepEqual(await render("李 speaks"), { usesWiderFont: true, missing: "李" });
});

test("the casting sheet lists the roles this cut needs", () => {
  const play = makePlay([[[
    makeDirection("d1", "entrance", ["Lead", "Silenced", "Gone", "Given", "Flagged"]),
    makeSpeech("s1", "Lead", 5), makeSpeech("s2", "Silenced", 5), makeSpeech("s3", "Gone", 5), makeSpeech("s4", "Flagged", 5),
    makeSpeech("s5", "Given", 5), makeSpeech("s6", ["Lead", "Chorus"], 5), makeSpeech("s7", "Lead", 5),
    makeDirection("d2", "entrance", ["Extra"]), makeSpeech("s8", "Lead", 5),
  ]]]);
  const cut = makeCut({
    cutMap: { s2: "cut", s3: "cut", s5: "cut" },
    speechReassignments: { s7: ["Given"] },
    stageDirectionEdits: { d1: ["Lead", "Silenced", "Flagged"] },
    markedForRemoval: ["Flagged"],
  });
  // Silenced still enters, Given has another role's speech, and Chorus only speaks with others
  const characters = castingSheetCharacters(play, cut, [["Flagged", "Lead"], ["Given", "Lead"], ["Gone", "Lead"]]);
  assert.deepEqual(characters.map((c) => [c.name, c.lines]), [["Lead", 3], ["Silenced", 0], ["Given", 1], ["Chorus", 1]]);
  assert.deepEqual(characters[0].mustDouble, ["Given"]);
});

test("the casting sheet keeps a role whose lines are cut but who still comes and goes", () => {
  const play = makePlay([[[makeSpeech("s1", "Lead", 5), makeDirection("d1", "exit", ["Fleance"]), makeSpeech("s2", "Fleance", 5)]]]);
  const listed = (cutMap: Cut["cutMap"]) => castingSheetCharacters(play, makeCut({ cutMap }), []).map((c) => c.name);
  assert.deepEqual(listed({ s2: "cut" }), ["Lead", "Fleance"]);
  assert.deepEqual(listed({ s2: "cut", d1: "cut" }), ["Lead"]);
});

test("the Word file strikes a name only when the character is gone, and a clean one leaves it out", async () => {
  const play = makePlay([[[
    makeSpeech("s1", "Lead", 5), makeDirection("d1", "entrance", ["Osric", "Lords"]), makeSpeech("s2", "Osric", 5), makeSpeech("s3", "Ghost", 5),
  ]]]);
  const characters = async (cutMap: Cut["cutMap"], viewMode: "standard" | "clean" = "standard") => {
    const zip = await JSZip.loadAsync(await renderScriptDocx(play, makeCut({ cutMap }), viewMode));
    const xml = await zip.file("word/document.xml")!.async("string");
    const list = xml.slice(xml.indexOf(">Characters<"), xml.indexOf("<w:pBdr>", xml.indexOf(">Characters<")));
    return [...list.matchAll(/<w:r>((?:(?!<\/w:r>).)*?)<w:t[^>]*>(.*?)<\/w:t>/g)].map(([, look, name]) => (look.includes("<w:strike/>") ? `-${name}` : name));
  };
  assert.deepEqual(await characters({}), ["Lead", "Osric", "Lords", "Ghost"]);
  assert.deepEqual(await characters({ s2: "cut", s3: "cut" }), ["Lead", "Osric", "Lords", "-Ghost"]); // Osric still enters
  assert.deepEqual(await characters({ s2: "cut", s3: "cut", d1: "cut" }), ["Lead", "-Osric", "-Lords", "-Ghost"]);
  assert.deepEqual(await characters({ s2: "cut", s3: "cut", d1: "cut" }, "clean"), ["Lead"]);
});

test("the casting sheet of a small company fits on a few pages", { skip: skipWithoutTexts }, async () => {
  const res = await castingSheet(post({ playId: "1H4", cut: makeCut(), actors: cast(..."ABCDEFGH"), characterLinks: [] }));
  assert.equal(Buffer.from(await res.arrayBuffer()).toString("latin1").match(/\/Type \/Page\n/g)?.length, 3);
});

test("Line Buddy shows names as they were typed", () => {
  const evil = '</script><img src=x onerror="alert(1)">';
  const html = exportLineBuddy(cueScript({ actorName: evil, cutName: evil, entries: [{ type: "lines", text: evil, characterName: evil, ...inScene, sceneTitle: evil }] }));
  assert.equal(html.match(/<\/script>/g)?.length, 1);
  assert.ok(!html.includes("<img"));
});

test("a partly sung speech shows which lines are sung", () => {
  const html = exportLineBuddy(cueScript({ entries: [{ type: "lines", text: "I will sing\nHey nonny", songLines: [false, true], ...inScene }] }));
  assert.match(html, /"lines":\[\{"text":"I will sing","isSong":false\},\{"text":"Hey nonny","isSong":true\}\]/);
});

/** Runs the script of a Line Buddy page with as much of a page as it needs. */
function openLineBuddy(script: CueScript) {
  const box = { top: 0, bottom: 0 };
  const makeElement = () => ({ innerHTML: "", textContent: "", value: 0, disabled: false, style: {}, previousElementSibling: null, appendChild() {}, focus() {}, closest: () => makeElement(), getBoundingClientRect: () => box });
  const elements = new Map<string, ReturnType<typeof makeElement>>();
  const byId = (id: string) => elements.get(id) ?? elements.set(id, makeElement()).get(id)!;
  let onKey: (e: object) => void = () => {};
  const document = {
    getElementById: byId, createElement: makeElement,
    querySelector: (selector: string) => (selector === "select:open" ? null : makeElement()),
    addEventListener: (type: string, listener: typeof onKey) => { if (type === "keydown") onKey = listener; },
  };
  const page = runInNewContext(`${exportLineBuddy(script).match(/<script>([^]*)<\/script>/)![1]}; ({ advance, revealSpeech, goBack, nextScene, jumpScene })`, { document, window: { scrollTo() {}, scrollBy() {} } });
  return {
    ...(page as Record<"advance" | "revealSpeech" | "goBack" | "nextScene", () => void> & { jumpScene: (scene: number) => void }),
    canGoBack: () => !byId("btnBack").disabled,
    press: (key: string, held: object = {}) => onKey({ key, preventDefault() {}, ...held }),
    button: () => byId("btnReveal").textContent,
    progress: () => byId("app").innerHTML.match(/progress-label">([^<]*)/)![1],
    /** The actor's lines of the scene that can be read. "_" for one that is hidden, "?" for the one to say next. */
    lines: () => [...byId("app").innerHTML.matchAll(/<div class="line([^"]*)"[^>]*><span>([^<]*)/g)]
      .map(([, look, text]) => (look.includes("next") ? "?" : look.includes("hidden") ? "_" : text)),
  };
}

const speech = (text: string, over = {}) => ({ type: "lines" as const, text, characterName: "Hamlet", ...inScene, ...over });

test("Line Buddy reveals verse, prose and songs one line at a time", () => {
  const page = openLineBuddy(cueScript({ entries: [
    speech("To be or not to be\nWhether ’tis nobler\nThe slings and arrows"), { type: "cue", text: "my lord", cueSpeakerName: "Ophelia", ...inScene },
    speech("I will sing\nHey nonny", { songLines: [false, true] }), speech("Adieu", { sceneId: "1.2", sceneTitle: "Scene 2" }),
  ] }));
  assert.deepEqual([page.lines(), page.progress()], [["?", "_", "_", "_", "_"], "0 / 5 lines"]);
  page.advance();
  assert.deepEqual([page.lines(), page.progress()], [["To be or not to be", "?", "_", "_", "_"], "1 / 5 lines"]);
  page.press(" ");
  assert.deepEqual(page.lines(), ["To be or not to be", "Whether ’tis nobler", "?", "_", "_"]);
  page.goBack();
  assert.deepEqual(page.lines(), ["To be or not to be", "?", "_", "_", "_"]);

  // The whole speech is one step, and goes back as one
  page.press("s");
  assert.deepEqual(page.lines(), ["To be or not to be", "Whether ’tis nobler", "The slings and arrows", "?", "_"]);
  page.press("s", { ctrlKey: true });
  assert.equal(page.progress(), "3 / 5 lines");
  page.press("ArrowLeft");
  assert.deepEqual(page.lines(), ["To be or not to be", "?", "_", "_", "_"]);

  for (let i = 0; i < 4; i++) page.advance();
  assert.deepEqual([page.progress(), page.button()], ["5 / 5 lines", "Next Scene →"]);
  page.advance();
  assert.deepEqual([page.lines(), page.progress(), page.button()], [["?"], "0 / 1 line", "Reveal ▼"]);
  page.goBack();
  assert.equal(page.progress(), "5 / 5 lines", "back to the end of the scene before");
  page.goBack();
  assert.equal(page.progress(), "4 / 5 lines");
  page.nextScene();
  page.goBack();
  assert.deepEqual(page.lines().slice(3), ["I will sing", "?"], "and never to lines that were not revealed");
  page.nextScene();
  page.revealSpeech();
  assert.deepEqual([page.lines(), page.button()], [["Adieu"], "Done ✓"]);
  page.advance();
  assert.deepEqual(page.lines(), ["Adieu"]);
});

test("Line Buddy goes back to where the actor was, also from a scene chosen in the list", () => {
  const scenes = [1, 2, 3].map((n) => ({ actTitle: "ACT 1", sceneId: `1.${n}`, sceneTitle: `Scene ${n}` }));
  const page = openLineBuddy(cueScript({ entries: scenes.map((scene) => speech("One\nTwo\nThree", scene)) }));
  assert.equal(page.canGoBack(), false);
  page.advance();
  page.revealSpeech();
  page.jumpScene(2);
  page.advance();
  assert.deepEqual(page.lines(), ["One", "?", "_"]);
  page.goBack();
  page.goBack();
  assert.equal(page.progress(), "3 / 3 lines", "the first scene, not the second");
  page.goBack();
  assert.deepEqual([page.progress(), page.canGoBack()], ["1 / 3 lines", true], "the whole speech is still one step");
  page.goBack();
  assert.deepEqual([page.progress(), page.canGoBack()], ["0 / 3 lines", false]);
  page.goBack();
  assert.equal(page.progress(), "0 / 3 lines");
});

test("Whole speech goes on past a direction, up to the next cue", () => {
  const cue = { type: "cue" as const, text: "my lord", cueSpeakerName: "Banquo", ...inScene };
  const page = openLineBuddy(cueScript({ entries: [
    speech("Is this a dagger\nThe handle"), { type: "stage", text: "He draws his dagger.", ...inScene }, speech("I see thee yet"), speech("I go"),
    cue, speech("Who’s there"), cue, speech("A friend"),
  ] }));
  page.advance();
  page.revealSpeech();
  assert.deepEqual(page.lines(), ["Is this a dagger", "The handle", "I see thee yet", "I go", "?", "_"]);
  page.revealSpeech();
  assert.deepEqual(page.lines().slice(4), ["Who’s there", "?"]);
});

test("a speech without words is only a name in Line Buddy", () => {
  const page = openLineBuddy(cueScript({ entries: [speech("", { characterName: "Marina [sings]" }), speech("Hail, sir"), speech("", { sceneId: "1.2" })] }));
  assert.deepEqual([page.lines(), page.progress()], [["?"], "0 / 1 line"]);
  page.advance();
  assert.equal(page.button(), "Done ✓", "a scene with nothing to say is left out");
});

test("Line Buddy has every line of a long part, and each takes one step", { skip: skipWithoutTexts }, async () => {
  for (const [id, name] of [["Ham", "Hamlet"], ["Ado", "Beatrice"]]) {
    const play = await loadPlay(id);
    const { id: characterId } = play.castList.find((c) => c.name === name)!;
    const script = buildCueScript(play, makeCut(), { id: "a", name: "Ann", color: "#000000" }, [{ characterId, actorId: "a" }]);
    const spoken = script.entries.flatMap((entry) => (entry.type === "lines" ? entry.text.split("\n") : []));
    const page = openLineBuddy(script);
    const said: string[] = [];
    while (page.button() !== "Done ✓") {
      const before = page.lines().indexOf("?");
      page.advance();
      if (before < 0) continue; // on to the next scene
      const after = page.lines();
      assert.equal(after.filter((line) => line !== "?" && line !== "_").length, before + 1);
      said.push(after[before]);
    }
    assert.ok(spoken.length > 200 && spoken.every((line) => line.trim()), `${spoken.length} lines`);
    assert.deepEqual(said, spoken.map((line) => line.replace(/&/g, "&amp;").replace(/"/g, "&quot;")));
  }
});

test("in the Word file a cut word and the one in its place stand apart", async () => {
  /** The line as the file has it, with "struck" cut and `words` in its place */
  async function replaced(text: string, struck: string, words: string) {
    const play = makePlay([[[makeSpeech("s1", "Lead", text)]]]);
    const start = text.indexOf(struck);
    const cut = makeCut({ speechEdits: { s1: { unitId: "s1", ops: [{ type: "cut", lineId: "s1-l1", start, end: start + struck.length }] } } });
    const edited = setWords(cut, "s1", allSpeeches(play)[0].lines[0], start + 0.5, words);
    return Promise.all((["standard", "clean"] as const).map(async (viewMode) => {
      const xml = await (await JSZip.loadAsync(await renderScriptDocx(play, edited, viewMode))).file("word/document.xml")!.async("string");
      return [...xml.matchAll(/<w:p>.*?<\/w:p>/g)].map(([p]) => [...p.matchAll(/<w:t[^>]*>([^<]*)/g)].map(([, t]) => t).join("")).find((line) => line.startsWith(text.slice(0, 2)));
    }));
  }
  assert.deepEqual(await replaced("Is Signior Mountanto returned?", "Mountanto", "Swagger"), ["Is Signior Mountanto Swagger returned?", "Is Signior Swagger returned?"]);
  assert.deepEqual(await replaced("Is it you, sir?", "sir", "lady"), ["Is it you, sir lady?", "Is it you, lady?"]);
  assert.deepEqual(await replaced("My noble, dear partner", "noble,", "gentle"), ["My noble, gentle dear partner", "My gentle dear partner"]);
  // No space before a comma and the like, nor inside a word
  assert.deepEqual(await replaced("Paddock calls.", ".", ","), ["Paddock calls.,", "Paddock calls,"]);
  assert.deepEqual(await replaced("As seemeth by his plight", "eth", "s"), ["As seemeths by his plight", "As seems by his plight"]);
  assert.deepEqual(await replaced("So methought", "me", "he"), ["So mehethought", "So hethought"]);
});
