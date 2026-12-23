import assert from "node:assert/strict";
import test from "node:test";
import { Document, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, type IRunOptions } from "docx";
import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import { expandScene } from "@/lib/cuts/expandUtils";
import { buildSceneView } from "@/lib/cuts/scriptView";
import { isResolvedSpeech, resolveScene } from "@/lib/cuts/sceneUnits";
import { renderScriptDocx } from "@/lib/export/renderScriptDocx";
import { extractParagraphs, type DocxParagraph } from "@/lib/import/DocxHighlightExtractor";
import { parseWordCuts, type WordImportResult } from "@/lib/import/WordCutParser";
import { loadPlay, makeCut, makeDirection, makePlay, makeSpeech, skipWithoutTexts } from "./helpers";

const opts = { skip: skipWithoutTexts };

async function wordFile(children: Array<Paragraph | Table>): Promise<File> {
  return new File([new Uint8Array(await Packer.toBuffer(new Document({ sections: [{ children }] })))], "script.docx");
}

/** «Marked» text is highlighted. */
const runs = (text: string) => text.split(/[«»]/).map((t, i) => ({ text: t, isHighlighted: i % 2 === 1 }));

const paragraph = (text: string, highlight: Partial<IRunOptions> = { highlight: "yellow" }) =>
  new Paragraph({ children: runs(text).map((run) => new TextRun({ text: run.text, ...(run.isHighlighted && highlight) })) });

function parse(play: Play, paragraphs: DocxParagraph[]): WordImportResult {
  const result = parseWordCuts(paragraphs, play);
  assert.ok(!("code" in result), "the document was refused");
  return result;
}

/** The lines still spoken after an import */
function spoken(play: Play, cuts: Partial<Cut>): string[] {
  const cut = makeCut(cuts);
  return play.acts.flatMap((act) => act.scenes.flatMap((scene) =>
    resolveScene(scene, cut, play.castList).flatMap((r) => (isResolvedSpeech(r) ? r.keptLines.map((l) => l.text.trim()) : []))
  ));
}

const LINES = [
  "Whether ’tis nobler in the mind to suffer",
  "Th’ oppressor’s wrong, the proud man’s contumely,",
  "And, by opposing, end them. To die, to sleep—",
  "No more—and by a sleep to say we end.",
  "Never, never, never, never, never.",
];
const play = makePlay([[[
  makeDirection("d1", "entrance", ["HAMLET", "HELENA"]),
  makeSpeech("s1", "HAMLET", LINES.join("|")),
  makeSpeech("s2", "HELENA", "Your love is hidden|And I will follow it."),
  makeDirection("d2", "exit", ["HELENA"]),
  makeSpeech("s3", "HAMLET", "She is gone."),
]]]);
const HELENA = "HELENA  Your love is hidden And I will follow it.";
const GONE = "HAMLET  She is gone.";

const importScript = async (paragraphs: string[], headings = ["ACT 1", "«Scene 1»"]) =>
  parse(play, await extractParagraphs(await wordFile([...headings, ...paragraphs].map((p) => paragraph(p)))));

test("several highlighted lines inside a speech that is one paragraph are cut", async () => {
  const [a, b, c, d, e] = LINES;
  const result = await importScript([`HAMLET  ${a} «${b} ${c} ${d}» ${e}`, HELENA, GONE]);
  assert.deepEqual(spoken(play, result.cuts), [a, e, "Your love is hidden", "And I will follow it.", "She is gone."]);
  assert.deepEqual([result.speechesCut, result.linesCut, result.linesPartlyCut], [0, 3, 0]);
});

test("a document without act and scene headings can be imported", async () => {
  const { cuts } = await importScript([`HAMLET  ${LINES.join(" ")}`, HELENA, `«${GONE}»`], []);
  assert.deepEqual(cuts.cutMap, { s3: "cut" });
});

test("a highlighted speech is cut whole when an unmarked stage direction follows it", async () => {
  const result = await importScript([`HAMLET  ${LINES.join(" ")}`, `«${HELENA}» She exits.`, GONE]);
  assert.deepEqual(result.cuts.cutMap, { s2: "cut" });
  assert.deepEqual(result.unplaced, []);
});

test("one highlighted word is cut once, where it is highlighted", async () => {
  const text = LINES.join(" ").replace("to sleep—", "to «sleep»—").replace("Never, never, never,", "Never, «never», never,");
  const { cuts } = await importScript([`HAMLET  ${text}`, HELENA, GONE]);
  assert.deepEqual(spoken(play, cuts).slice(2, 5), ["And, by opposing, end them. To die, to", LINES[3], "Never, never, never, never."]);
});

test("words with apostrophes are found, whichever apostrophe Word used", async () => {
  const text = LINES.join(" ").replaceAll("’", "'").replace("oppressor's wrong", "«oppressor's wrong»");
  const { cuts } = await importScript([`HAMLET  ${text}`, HELENA, GONE]);
  assert.equal(spoken(play, cuts)[1], "Th’ the proud man’s contumely,");
});

test("highlighted text that is not in the play is listed, but not names or headings", async () => {
  const result = await importScript([
    `HAMLET  ${LINES.join(" ")}`, "«Something quite new goes here»", `«THE LADY HELENA»${HELENA.slice(6)}`, GONE,
  ]);
  assert.deepEqual(result.unplaced, ["Something quite new goes here"]);
  assert.deepEqual(result.cuts.cutMap, {});
});

test("a highlighted word that another edition spells differently still cuts the play's word", async () => {
  const text = LINES.join(" ").replace("the proud man’s contumely", "the «poor man’s» contumely");
  const { cuts } = await importScript([`HAMLET  ${text}`, HELENA, GONE]);
  assert.equal(spoken(play, cuts)[1], "Th’ oppressor’s wrong, the contumely,");
});

test("the script of another play is refused", async () => {
  const other = await wordFile([paragraph("MACBETH  «So foul and fair a day I have not seen.»")]);
  assert.deepEqual(parseWordCuts(await extractParagraphs(other), play), { code: "LOW_MATCH", matchRate: 0 });
});

// Highlight stretches of random length in a whole play. Hamlet has every kind of interrupted
// speech, and The Taming of the Shrew begins with an Induction.
for (const [id, isOneParagraph] of [["Ham", true], ["Shr", false]] as const) {
  test(`exactly what is highlighted is cut: ${id}, ${isOneParagraph ? "a paragraph for each speech" : "a paragraph for each line"}`, opts, async () => {
    const real = await loadPlay(id);
    let state = 1;
    const random = (max: number) => (state = (state * 1103515245 + 12345) % 2147483648) % max;
    let isHighlighted = false;
    const expected: string[] = [];
    const mark = (text: string) => text.trim().split(/\s+/).map((word) => {
      if (random(12) === 0) isHighlighted = !isHighlighted;
      if (!isHighlighted) expected.push(word);
      return isHighlighted ? `«${word} »` : `${word} `;
    }).join("");

    const paragraphs = real.acts.flatMap((act) => act.scenes.flatMap((scene) => [
      `${act.title}, ${scene.title}`,
      ...scene.units.flatMap((unit) => {
        if (unit.type === "stage") return [unit.text];
        const pieces = expandScene([unit], makeCut(), []).flatMap((u) => (u.type === "stage" ? [u.text] : u.lines.map((l) => mark(l.text))));
        const label = `${unit.speakerTag} ${unit.deliveryNote ?? ""}`;
        return isOneParagraph ? [`${label} ${pieces.join(" ")}`] : [label, ...pieces];
      }),
    ]));
    const result = parse(real, paragraphs.map(runs));

    const hasLetters = (word: string) => /\p{L}/u.test(word);
    assert.deepEqual(spoken(real, result.cuts).join(" ").split(/\s+/).filter(hasLetters), expected.filter(hasLetters));
    assert.deepEqual(result.unplaced, []);
  });
}

test("text around tabs and line breaks is read, in tables too", async () => {
  const file = await wordFile([
    new Paragraph({ children: [new TextRun({ highlight: "green", children: ["HAMLET", "\t", "To be"] }), new TextRun({ highlight: "green", text: "or not", break: 1 })] }),
    new Table({ rows: [new TableRow({ children: ["HELENA", "Your love"].map((text) => new TableCell({ children: [paragraph(text)] })) })] }),
  ]);
  const texts = (await extractParagraphs(file)).map((p) => p.map((run) => run.text).join(""));
  assert.match(texts[0], /^HAMLET\s*To be\nor not$/);
  assert.deepEqual(texts.slice(1), ["HELENA", "Your love"]);
});

test("coloured shading counts as highlighting, and cleared highlighting does not", async () => {
  const shading = (fill: string) => ({ shading: { type: ShadingType.CLEAR, color: "auto", fill } });
  const styles: Array<Partial<IRunOptions>> = [{ highlight: "yellow" }, shading("FFFF00"), { highlight: "none" }, shading("auto"), shading("FFFFFF")];
  const paragraphs = await extractParagraphs(await wordFile(styles.map((style) => paragraph("«text»", style))));
  assert.deepEqual(paragraphs.map((p) => p.some((run) => run.isHighlighted)), [true, true, false, false, false]);
});

test("a speaker's name takes no word from the speech before, and is not reported as missing", opts, async () => {
  // The play prints "FALSTAFF My lord. | CHIEF JUSTICE But since all is well", and the app says "Lord Chief Justice"
  const cases = [["2H4", "sp-0432"], ["H8", "sp-0731"], ["Cym", "sp-3088"], ["TNK", "sp-0034"]];
  for (const [playId, speechId] of cases) {
    const real = await loadPlay(playId);
    const items = real.acts.flatMap((act) => act.scenes.flatMap((scene) => buildSceneView(scene, makeCut(), real.castList)));
    const paragraphs = items.flatMap((item) => {
      if (item.type === "divider") return [];
      const isHighlighted = item.type === "speech" && item.id.split(":")[0] === speechId;
      const texts = item.type === "stage" ? [item.text] : [...item.isContinuation ? [] : [item.speaker], ...item.lines.map((line) => line.text)];
      return texts.map((text) => [{ text, isHighlighted }]);
    });
    const { cuts, unplaced } = parse(real, paragraphs);
    assert.deepEqual([Object.keys(cuts.cutMap)[0], unplaced], [speechId, []], playId);
    assert.deepEqual(spoken(real, cuts), items.flatMap((item) => (
      item.type === "speech" && item.id.split(":")[0] !== speechId ? item.lines.map((line) => line.text) : []
    )), playId);
  }
});

test("names that the app gave are not reported as missing, in capitals either", opts, async () => {
  for (const [playId, name] of [
    ["Ham", "LAERTES' FOLLOWERS"], ["AYL", "♪ FIRST LORD & SENIOR'S LORDS & JAQUES"],
    ["1H4", "SIR JOHN FALSTAFF & BARDOLPH & PETO & GADSHILL [advancing]"],
  ]) {
    const real = await loadPlay(playId);
    const paragraphs = await extractParagraphs(new File([new Uint8Array(await renderScriptDocx(real, makeCut(), "clean"))], "export.docx"));
    const names = paragraphs.filter((p) => p.map((run) => run.text).join("").trim() === name);
    assert.ok(names.length > 0, name);
    for (const run of names.flat()) run.isHighlighted = true;
    assert.deepEqual(parse(real, paragraphs).unplaced, []);
    // New words right after the name are not in the play
    paragraphs.splice(paragraphs.indexOf(names[0]) + 1, 0, [{ text: "Quite another thing that nobody wrote for any stage before today", isHighlighted: true }]);
    assert.match(parse(real, paragraphs).unplaced.join(), /another thing that nobody wrote/);
  }
});

test("the app's own Word export can be highlighted and imported", opts, async () => {
  const real = await loadPlay("Err");
  const scenes = real.acts.flatMap((act) => act.scenes);
  const withoutScene = { ...real, acts: real.acts.map((act) => ({ ...act, scenes: act.scenes.filter((s) => s !== scenes[3]) })) };
  for (const mode of ["clean", "standard"] as const) {
    const exported = new File([new Uint8Array(await renderScriptDocx(real, makeCut(), mode))], "export.docx");
    const paragraphs = await extractParagraphs(exported);
    const headings = paragraphs.flatMap((p, i) => (scenes.some((s) => s.title === p[0].text) ? [i] : []));
    for (const run of paragraphs.slice(headings[3], headings[4]).flat()) run.isHighlighted = true;
    const { cuts, unplaced } = parse(real, paragraphs);
    assert.deepEqual(spoken(real, cuts), spoken(withoutScene, {}));
    assert.deepEqual(unplaced, []);
  }
});
