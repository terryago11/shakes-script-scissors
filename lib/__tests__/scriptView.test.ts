import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import { generateScriptHtml } from "@/lib/cuts/HtmlExporter";
import { buildSceneView, ORIGINAL_TEXT, pairViews, type ScriptSpeech } from "@/lib/cuts/scriptView";
import { renderScriptDocx } from "@/lib/export/renderScriptDocx";
import { importProjectFromJson } from "@/lib/project/projectIO";
import { PROJECT_VERSION } from "@/lib/project/upgradeProject";
import type { Play, Speech } from "@/types/play";
import type { Cut, Project } from "@/types/project";
import { loadPlay, makeCut, makeDirection, makePlay, makeSpeech, PLAYS, skipWithoutTexts } from "./helpers";

const play = makePlay([[[
  makeDirection("in", "entrance", ["A", "B"]),
  makeSpeech("s1", "A", "one|two|three"),
  makeSpeech("s2", ["A", "B"], "four|five"),
  makeSpeech("s3", "B", "six"),
]]]);
const view = (cut: Cut) => buildSceneView(play.acts[0].scenes[0], cut, play.castList);
const speech = (cut: Cut, id: string) => view(cut).find((item): item is ScriptSpeech => item.type === "speech" && item.id === id)!;

test("no direction of a speech stands above a name that has a note beside it, which comes first in the play", { skip: skipWithoutTexts }, async () => {
  let withNote = 0;
  for (const { id } of PLAYS) {
    const { acts, castList } = await loadPlay(id);
    for (const scene of acts.flatMap((act) => act.scenes)) {
      const items = buildSceneView(scene, makeCut(), castList);
      items.forEach((item, i) => {
        if (item.type !== "speech" || !item.deliveryNote) return;
        withNote++;
        const above = items[i - 1];
        const isOwn = above?.type === "stage" && above.resolved.unit.inlineSpeechId && item.id.startsWith(above.resolved.unit.inlineSpeechId);
        assert.ok(!isOwn, `${id} ${item.id}`);
      });
    }
  }
  assert.ok(withNote > 1000);
});

test("standard line numbers match the uncut text; clean ones count what is left", () => {
  const cut = makeCut({
    lineCutMap: { "s1-l2": "cut" },
    insertions: { new: { id: "new", afterUnitId: "s1", characterId: "B", lines: [{ id: "n1", text: "added" }] } },
  });
  assert.deepEqual(speech(cut, "s1").lines.map((l) => [l.originalNumber, l.keptNumber]), [[1, 1], [2, null], [3, 2]]);
  assert.deepEqual(speech(cut, "new").lines.map((l) => [l.originalNumber, l.keptNumber]), [[null, 3]]);
  assert.deepEqual(speech(cut, "s3").lines.map((l) => [l.originalNumber, l.keptNumber]), [[6, 6]]);
});

test("a heading names whoever speaks now", () => {
  const cut = makeCut({ speechReassignments: { s2: ["B"] }, characterAliases: { B: "Banquo" } });
  assert.equal(speech(cut, "s2").speaker, "Banquo");
  assert.equal(speech(cut, "s2").originalSpeaker, "A & B");
  assert.equal(speech(cut, "s3").isContinuation, true);
});

test("a speech given to everyone on stage is for ALL, and no other", () => {
  const given = (to: string[], more: Partial<Cut> = {}) => makeCut({ speechReassignments: { s3: to }, ...more });
  const heading = (cut: Cut) => [speech(cut, "s3").speaker, speech(cut, "s3").originalSpeaker];
  assert.deepEqual(heading(given(["B", "A"])), ["ALL", "B"]);
  assert.deepEqual(heading(given(["__ALL__"])), ["ALL", "B"], "as old projects saved it");
  assert.deepEqual(heading(given(["A", "B"], { stageDirectionEdits: { in: ["A", "B", "C"] } })), ["ALL", "B"], "C is not in the cast list");
  assert.deepEqual(heading(given(["A", "B", "C"])), ["A & B & C", "B"]);
  assert.deepEqual(heading(given(["A"], { stageDirectionEdits: { in: ["A"] } })), ["A", "B"]);
  assert.equal(speech(makeCut(), "s2").speaker, "A & B", "the text's own heading stays");
  assert.match(exportedPage(play, given(["A", "B"]), "clean"), /ALL<\/div>/);
});

test("a speech given back to its own speakers reads as in the play", { skip: skipWithoutTexts }, async () => {
  const cut = makeCut({ speechReassignments: { s1: ["A"], s2: ["A", "B"] } });
  assert.deepEqual([speech(cut, "s1").marked, speech(cut, "s2").marked], [speech(makeCut(), "s1").marked, speech(makeCut(), "s2").marked]);
  assert.equal(exportedPage(play, cut, "standard"), exportedPage(play, makeCut(), "standard"));

  const { acts, castList } = await loadPlay("MND");
  const scene = acts.flatMap((act) => act.scenes).find((s) => s.units.some((u) => u.id === "sp-0332"))!;
  const fairies = scene.units.find((u): u is Speech => u.id === "sp-0332" && u.type === "speech")!;
  const given = makeCut({ speechReassignments: { [fairies.id]: fairies.characterIds! } });
  const shown = buildSceneView(scene, given, castList).find((i): i is ScriptSpeech => i.type === "speech" && i.id === fairies.id)!;
  assert.deepEqual([shown.speaker, shown.isGroup], ["ALL", true], "a group keeps its name");
});

test("a note beside the name of a group is printed once, and is no part of the name", { skip: skipWithoutTexts }, async () => {
  const macbeth = await loadPlay("Mac");
  const witches = buildSceneView(macbeth.acts[0].scenes[2], ORIGINAL_TEXT, macbeth.castList)
    .find((i): i is ScriptSpeech => i.type === "speech" && i.id === "sp-0124")!;
  assert.deepEqual([witches.speaker, witches.originalSpeaker, witches.deliveryNote], ["ALL", "ALL", "[dancing in a circle]"]);
});

test("side by side marks every kind of change, and only changes", () => {
  const changed = (cut: Cut) => pairViews(view(cut), view(ORIGINAL_TEXT)).filter((r) => r.isChanged).map((r) => r.key);
  assert.deepEqual(changed(makeCut()), []);
  assert.deepEqual(changed(makeCut({ cutMap: { s1: "cut" } })), ["s1"]);
  assert.deepEqual(changed(makeCut({ speechReassignments: { s1: ["B"] } })), ["s1"]);
  assert.deepEqual(changed(makeCut({ sdTextEdits: { in: "They enter." } })), ["in"]);
  assert.deepEqual(changed(makeCut({ speechSplits: { s1: { splitAtLineIndex: 1 } } })), [], "a split alone reads the same");
  assert.deepEqual(changed(makeCut({ insertedSDs: { bell: { id: "bell", afterUnitId: "s1", text: "Bell.", characters: [], stageType: "business" } } })), ["bell"]);
});

test("an untouched play lines up with itself, row by row", { skip: skipWithoutTexts }, async () => {
  for (const { id } of PLAYS) {
    const real = await loadPlay(id);
    for (const scene of real.acts.flatMap((a) => a.scenes)) {
      const items = buildSceneView(scene, ORIGINAL_TEXT, real.castList);
      const rows = pairViews(items, items);
      assert.ok(rows.every((r) => !r.isChanged && r.left.length === r.right.length), `${id} ${scene.id}`);
      assert.equal(rows.flatMap((r) => r.left).length, items.length, `${id} ${scene.id}`);
    }
  }
});

interface ExportedScript { setMode: (mode: string) => void; filterChar: (id: string) => void; clearFilter: () => void }

/** Run the scripts of an exported page with these for its column of text and its list of characters */
function openExported(html: string, column: object, list: object = column): ExportedScript {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const window: { SSS?: ExportedScript } = {};
  const document = { addEventListener() {}, querySelectorAll: () => [], getElementById: (id: string) => (id === "script-col" ? column : list) };
  new Function("window", "document", scripts.join("\n"))(window, document);
  return window.SSS!;
}

/** What the script of the exported HTML fills in: the page after a click on one of its views, or the list of characters. */
function exportedPage(source: Play, cut: Cut, mode: "clean" | "standard" | "diff" | "characters", cast: Partial<Project> = {}): string {
  const html = generateScriptHtml(source, cut, undefined, cast.actors, cast.assignments);
  const script = { innerHTML: "", getBoundingClientRect: () => ({ top: 0 }), querySelectorAll: () => [] };
  const page = openExported(html, script);
  if (mode === "characters") page.clearFilter();
  else page.setMode(mode);
  return script.innerHTML;
}

test("the exported HTML prints the note of a speech without a named speaker, and does not give it to the one before", () => {
  const noise = { ...makeSpeech("s2", "", "Mercy on us!"), deliveryNote: "[within]" };
  const storm = (nobody: Speech) => makePlay([[[makeSpeech("s1", "A", "one"), nobody, makeSpeech("s3", "B", "three")]]]);
  const headings = (source: Play, mode: "clean" | "standard" | "diff") => (
    [...exportedPage(source, makeCut(), mode).matchAll(/<div class="char-name[^>]*>(.*?)<\/div>/g)].map((m) => m[1].replace(/<.*?>/g, "").trim())
  );
  for (const mode of ["clean", "standard"] as const) {
    assert.deepEqual(headings(storm(noise), mode), ["A", "[within]", "B"]);
    assert.deepEqual(headings(storm({ ...noise, deliveryNote: undefined }), mode), ["A", "B"]);
  }
  assert.deepEqual(headings(storm(noise), "diff"), ["A", "A", "[within]", "[within]", "B", "B"]);
  assert.deepEqual([...exportedPage(storm(noise), makeCut(), "characters").matchAll(/data-char="(.*?)"/g)].map((m) => m[1]), ["A", "B"]);
});

test("the original side of the exported comparison keeps the indents of the uncut play", () => {
  const shared = makePlay([[[makeSpeech("s1", "A", "one"), makeSpeech("s2", "B", "two|three")]]]);
  const line = (shared.acts[0].scenes[0].units[1] as Speech).lines[0];
  Object.assign(line, { partIndent: true, partIndentChars: 19 });
  const cut = makeCut({ partIndentOverrides: { "s2-l1": false, "s2-l2": true } });
  const indents = [...exportedPage(shared, cut, "diff").matchAll(/<div data-at="[\d.]+"(?: style="padding-left:(\d+)ch")?><span class="line-num">/g)].map((m) => Number(m[1] ?? 0));
  assert.deepEqual(indents, [0, 0, 0, 10, 19, 0], "s1 on both sides, then the two lines of s2 as they are now and as they were");
});

test("two actors with the same name each have their own part of the exported list of characters", () => {
  const actors = ["#111111", "#222222"].map((color, i) => ({ id: `${i}`, name: "Dana Lee", color }));
  const list = exportedPage(play, makeCut(), "characters", { actors, assignments: [{ characterId: "A", actorId: "0" }, { characterId: "B", actorId: "1" }] });
  assert.deepEqual([...list.matchAll(/panel-section" style="color:(#\w+)[^"]*">(.*?)</g)].map((m) => m.slice(1)), [["#111111", "Dana Lee"], ["#222222", "Dana Lee"]]);
});

test("the exported page can tell a word that replaces a struck one from words added further on", () => {
  const line = makePlay([[[makeSpeech("s1", "A", "He is very near by this")]]]);
  const page = (added: { offset: number; text: string }) => exportedPage(line, makeCut({
    speechEdits: { s1: { unitId: "s1", ops: [{ type: "cut", lineId: "s1-l1", start: 6, end: 11 }, { type: "insert", lineId: "s1-l1", ...added }] } },
  }), "standard");
  // A gap goes only where the style sheet finds <del> and <ins> next to each other
  assert.match(page({ offset: 6, text: "quite" }), /<ins>quite ?<\/ins><del>very ?<\/del>|<del>very ?<\/del><ins>quite ?<\/ins>/);
  assert.match(page({ offset: 23, text: "," }), /<del>very ?<\/del><span>near by this<\/span><ins>,<\/ins>/);
});

test("the exported comparison heads both sides alike where nothing changed", () => {
  const twice = makePlay([[[makeSpeech("s1", "A", "one"), makeSpeech("s2", "A", "two"), makeSpeech("s3", "B", "three"), makeSpeech("s4", "A", "four")]]]);
  const headings = (cut: Cut) => [...exportedPage(twice, cut, "diff").matchAll(/<div class="char-name[^>]*>(.*?)<\/div>/g)].map((m) => m[1]);
  assert.deepEqual(headings(makeCut()), ["A", "A", "(cont.)", "(cont.)", "B", "B", "A", "A"]);
  assert.deepEqual(headings(makeCut({ cutMap: { s3: "cut" } })), ["A", "A", "(cont.)", "(cont.)", "B", "(cont.)", "A"]);
  assert.deepEqual(headings(makeCut({ deliveryNoteEdits: { s2: "[aside]" } })).slice(2, 4), [`A <span class="name-note">[aside]</span>`, "(cont.)"]);
});

test("the standard exports show who a speech was taken from, and a cut speech under its own name", async () => {
  const marked = (change: Partial<Cut>) => {
    const cut = makeCut({ characterAliases: { A: "Al", B: "Bea" }, ...change });
    const names = (id: string) => speech(cut, id).marked.map(({ type, text }) => [type, text]);
    return { cut, names };
  };
  const given = marked({ speechReassignments: { s3: ["A", "B"], s2: ["A"] } });
  assert.deepEqual(given.names("s1"), [["kept", "Al"]]);
  assert.deepEqual(given.names("s2"), [["cut", "Al & Bea"], ["insert", "Al"]], "also when the same person spoke before");
  const givenAndCut = marked({ speechReassignments: { s2: ["C"] }, cutMap: { s2: "cut" } });
  assert.deepEqual(givenAndCut.names("s2"), [["cut", "Al & Bea"]]);
  assert.deepEqual(givenAndCut.names("s3"), [["kept", "Bea"]]);
  assert.deepEqual(marked({ speechReassignments: { s2: ["B"] } }).names("s3"), [], "no name where the same person goes on");

  for (const [{ cut }, html, word] of [
    [given, "<del>Al &amp; Bea</del> <ins>Al</ins>", ["-AL &amp; BEA", " ", "AL"]],
    [givenAndCut, "<del>Al &amp; Bea</del>", ["-AL &amp; BEA"]],
  ] as const) {
    assert.ok(exportedPage(play, cut, "standard").includes(`<div class="char-name">${html}</div>`));
    const file = await JSZip.loadAsync(await renderScriptDocx(play, cut, "standard"));
    const paragraphs = (await file.file("word/document.xml")!.async("string")).split("</w:p>");
    const heading = paragraphs[paragraphs.findIndex((p) => p.includes(">four<")) - 1];
    const runs = heading.split("</w:r>").flatMap((run) => /<w:t[^>]*>([^<]*)/.exec(run)?.slice(1).map((text) => (run.includes("<w:strike") ? "-" : "") + text) ?? []);
    assert.deepEqual(runs, word);
  }
});

test("the header of a Word script has the play's title once, also when the project is called the same", async () => {
  const header = async (projectName?: string) => {
    const file = await JSZip.loadAsync(await renderScriptDocx(play, makeCut(), "clean", projectName));
    return (await file.file(/word\/header\d\.xml/)[0].async("string")).replace(/<[^>]+>/g, "").split(" | ").slice(0, -1);
  };
  assert.deepEqual(await header(), ["Test Play", "Test cut"]);
  assert.deepEqual(await header("Test Play"), ["Test Play", "Test cut"]);
  assert.deepEqual(await header("Winter Tour"), ["Winter Tour", "Test Play", "Test cut"]);
});

test("exports survive awkward names and pasted control characters", async () => {
  const cut = makeCut({
    name: `</script><script>alert(1)</script>`,
    characterAliases: { A: `Al" onclick="alert(1)` },
    speechEdits: { s1: { unitId: "s1", ops: [{ type: "insert", lineId: "s1-l1", offset: 3, text: "pasted\u000b\u0001" }] } },
  });
  assert.ok(!generateScriptHtml(play, cut).includes("<script>alert(1)"));
  assert.ok((await renderScriptDocx(play, cut, "standard")).length > 0);
});

test("the exported HTML names its three views as the app does", () => {
  const names = [...generateScriptHtml(play, makeCut()).matchAll(/class="mode-btn.*>(.+)<\/button>/g)].map((m) => m[1]);
  assert.deepEqual(names, ["Clean", "Standard", "Side by side"]);
});

test("in the exported HTML, a part begins at its top, and nothing else moves what is being read", () => {
  // Scene 1 has 20 speeches of two lines. In scene 2, the first speech and the middle of the last one are cut
  const speeches = Array.from({ length: 20 }, (_, i) => makeSpeech(`s${i}`, i % 4 ? "A" : "B", "one|two"));
  const last = makeSpeech("t2", "A", "a|b|c|d|e|f");
  const scene = makePlay([[speeches, [makeSpeech("t0", "A", "one|two"), makeDirection("d", "entrance", ["B"]), makeSpeech("t1", "B", "one"), last]]]);
  const cut = makeCut({ cutMap: { t0: "cut" }, lineCutMap: Object.fromEntries(last.lines.slice(1, 5).map((l) => [l.id, "cut"])) });
  // A page where every heading, line and direction is 10 high, seen through a window of 600 that begins 50 below the top of the screen
  const column = {
    innerHTML: "", scrollTop: 0, clientHeight: 600,
    getBoundingClientRect: () => ({ top: 50 }),
    querySelectorAll: () => [...column.innerHTML.matchAll(/<div[^>]*data-at="([^"]+)"[^>]*>/g)].map(([tag, at], i) => {
      const top = 50 + i * 10 - column.scrollTop;
      return { dataset: { at, type: /data-type="(\w+)"/.exec(tag)?.[1] }, getBoundingClientRect: () => ({ top }) };
    }),
  };
  const page = openExported(generateScriptHtml(scene, cut), column, { innerHTML: "" });
  const placeOf = (at: string) => column.querySelectorAll().find((el) => el.dataset.at === at)!.getBoundingClientRect().top - 50;
  const putAtTop = (at: string) => { column.scrollTop += placeOf(at); };
  /** Do something, and say how far that moved a place on the screen */
  const moved = (at: string, change: () => void) => {
    const was = placeOf(at);
    change();
    return placeOf(at) - was;
  };

  page.setMode("standard");
  putAtTop("0.17.1");
  page.filterChar("B");
  assert.equal(column.scrollTop, 0);
  assert.equal(moved("0", () => page.clearFilter()), 0);

  page.filterChar("B");
  putAtTop("0.12.1");
  assert.equal(moved("0.12.1", () => page.clearFilter()), 0, "everyone again, from the middle of a part");
  page.filterChar("B");
  putAtTop("1");
  assert.equal(moved("1", () => page.filterChar("B")), 0, "everyone again, with the same name");

  for (const [from, to] of [["standard", "clean"], ["clean", "standard"], ["clean", "diff"], ["diff", "clean"], ["diff", "standard"], ["standard", "diff"]]) {
    for (const at of ["0.7.1", "1", "1.3.5"]) {
      page.setMode(from);
      putAtTop(at);
      assert.equal(moved(at, () => page.setMode(to)), 0, `${at} from ${from} to ${to}`);
    }
  }
  page.setMode("standard");
  putAtTop("1.3.2");
  assert.equal(moved("1.3.5", () => page.setMode("clean")), 0, "the lines at the top are cut: the next one that is left stays");
});

test("saving and opening a project keeps everything in it", () => {
  const cut: Required<Omit<Cut, "id" | "name" | "createdAt">> & Cut = {
    id: "c", name: "n", createdAt: "x", cutMap: { s1: "cut" }, lineCutMap: { l1: "cut" },
    speechEdits: { s2: { unitId: "s2", ops: [{ type: "cut", lineId: "l2", start: 0, end: 1 }] } },
    sceneOrder: ["1.1"], stageDirectionEdits: { in: ["A"] }, pauses: { "after:1.1": { name: "Interval", minutes: 15 } },
    speechReassignments: { s2: ["A"] }, characterAliases: { A: "Al" }, characterLinks: [["A", "B"]], markedForRemoval: ["A"],
    removals: [{ characterId: "A", heirId: null, changes: { s1: { from: ["A"], to: [] } } }],
    speechSplits: { s1: { splitAtLineIndex: 0, splitAtWordOffset: 2, splitInStageNotePre: true, newCharacterId: "B" } },
    insertions: { i: { id: "i", afterUnitId: "s1", characterId: "A", lines: [{ id: "l", text: "t" }], directlyAfter: true } as never },
    partIndentOverrides: { l1: false }, stageDurations: { in: 2 },
    insertedSDs: { d: { id: "d", afterUnitId: "s1", text: "t", characters: [], stageType: "entrance" } },
    sdFlagOverrides: { in: { isSong: false } }, lineSongOverrides: { l1: true }, sdTextEdits: { in: "t" },
    deliveryNoteEdits: { s1: "" }, sceneSubdivisions: { "1.1": [{ id: "p", afterUnitId: "s1" }] } as never,
  };
  const project: Project = {
    version: PROJECT_VERSION, id: "p", playId: "Ham", playTitle: "Hamlet", name: "N",
    settings: { wordsPerMinute: 130, quickChangeThresholdMinutes: 1, rehearsalMinBlockMinutes: 7, rehearsalMaxBlockMinutes: 45, minActorStageTimeMinutes: 3 },
    actors: [{ id: "1", name: "Ann", color: "#fff" }], assignments: [{ characterId: "A", actorId: "1" }],
    castOptions: [{ id: "o", name: "o", order: 1, assignments: [], desiredActorCount: 4, characterLinks: [["A", "B"]], createdAt: "x" }],
    activeCastOptionId: "o", cuts: [cut], activeCutId: "c", actDescriptions: { 1: "a" }, sceneDescriptions: { "1.1": "s" }, createdAt: "x", updatedAt: "y",
  };
  const opened = importProjectFromJson(JSON.stringify(project));
  assert.deepEqual(opened.cuts, project.cuts);
  assert.deepEqual({ ...opened, cuts: null, updatedAt: null }, { ...project, cuts: null, updatedAt: null });
});

test("a deleted delivery note stays deleted on every part of the speech", () => {
  const speech = { ...makeSpeech("a", "A", "one|two|three"), deliveryNote: "aside" };
  speech.lines[2].stageNote = "Exit B";
  const scene = makePlay([[[speech]]]).acts[0].scenes[0];
  const notes = (cut: Cut) => buildSceneView(scene, cut, []).flatMap((i) => (i.type === "speech" ? [i.deliveryNote ?? ""] : []));
  const split = { speechSplits: { a: { splitAtLineIndex: 1 } } };
  assert.deepEqual(notes(makeCut(split)), ["aside", "", ""]);
  assert.deepEqual(notes(makeCut({ ...split, deliveryNoteEdits: { a: "" } })), ["", "", ""]);
});
