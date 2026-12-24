import assert from "node:assert/strict";
import test from "node:test";
import type { Cut } from "@/types/project";
import { reassignSpeech, setDirectionCharacters, setDirectionFlags, setLineSong } from "@/lib/cuts/editCut";
import { expandScene } from "@/lib/cuts/expandUtils";
import { cueTexts } from "@/lib/cuts/cueLines";
import { buildEditIndex, buildSearchIndex, findInScript, splitAtMatches } from "@/lib/cuts/scriptIndex";
import { buildSceneView, involves } from "@/lib/cuts/scriptView";
import { formatAddedMinutes, formatMinutes, formatMinutesSeconds } from "@/lib/ui/formatMinutes";
import { moveEdit, updateEdits } from "@/lib/ui/EditNavContext";
import { countOf } from "@/lib/ui/textUtils";
import { makeCut, makeDirection, makePlay, makeSpeech } from "./helpers";

const play = makePlay([[[
  makeDirection("in", "entrance", ["ann", "ben"]),
  makeSpeech("a", "ann", "the first line|the second line"),
  makeSpeech("b", "ben", "a brave answer|and more of it"),
  makeDirection("out", "exit", ["ben"]),
  makeSpeech("c", "ann", "alone at last"),
]]]);
const scene = play.acts[0].scenes[0];
const viewOf = (cut: Cut) => buildSceneView(scene, cut, play.castList);
const find = (cut: Cut, query: string, isClean = false) =>
  findInScript(buildSearchIndex(viewOf(cut), cut, isClean), query).map((e) => e.selector);

test("Find looks in lines, names and directions, and points at the line", () => {
  const cut = makeCut();
  assert.deepEqual(find(cut, "second"), ['[data-unit-id="a"][data-line-id="a-l2"]']);
  assert.deepEqual(find(cut, "ben"), ['[data-unit-id="b"]']);
  assert.deepEqual(find(cut, "exit"), ['[data-unit-id="out"]']);
});

test("Find takes straight quotes for curly ones, and letters without accents for those with", () => {
  const index = ["’Tis bitter cold", "Of unimprovèd mettle", "“Give me your ‘hand’”", "“ O heavy lightness! ( he sighs)"].map((text) => ({ text, unitId: text, selector: "" }));
  const found = (query: string) => findInScript(index, query).map((e) => e.unitId);
  assert.deepEqual(found("'tis"), ["’Tis bitter cold"]);
  assert.deepEqual(found("’TIS "), ["’Tis bitter cold"]);
  assert.deepEqual(found("unimproved mettle"), ["Of unimprovèd mettle"]);
  assert.deepEqual(found("unimprovèd".normalize("NFD")), ["Of unimprovèd mettle"]);
  assert.deepEqual(found("\"give me your 'hand'\""), ["“Give me your ‘hand’”"]);
  assert.deepEqual(found("\"O heavy lightness! (he"), ["“ O heavy lightness! ( he sighs)"], "the texts have spaces after opening marks");
  assert.deepEqual(found("\" O heavy lightness! ( he"), ["“ O heavy lightness! ( he sighs)"], "or typed as it is on screen");
  assert.deepEqual(found(" "), []);
});

test("Find marks the printed words, also where they are not what was typed", () => {
  assert.deepEqual(splitAtMatches("’Tis bitter, ’tis cold", "'tis"), ["", "’Tis", " bitter, ", "’tis", " cold"]);
  assert.deepEqual(splitAtMatches("Of unimprovèd mettle", "unimproved"), ["Of ", "unimprovèd", " mettle"]);
  assert.deepEqual(splitAtMatches("She said “ O heavy”", '"o heavy'), ["She said ", "“ O heavy", "”"]);
  assert.deepEqual(splitAtMatches("What? (Aside.) No.", "? (a"), ["What", "? (A", "side.) No."], "signs that mean something in a pattern");
  assert.deepEqual(splitAtMatches("Good night.", " "), ["Good night."]);
  assert.deepEqual(splitAtMatches("Good night.", ""), ["Good night."]);
});

test("Find in a cue script looks through cues, their speakers, the actor's lines and directions", () => {
  const inScene = { sceneId: "1.1", sceneTitle: "Scene 1", actTitle: "Act 1" };
  const texts = cueTexts([
    { type: "stage", text: "Enter Ann.\nShe carries a lantern.", ...inScene },
    { type: "cue", text: "a brave answer", cueSpeakerName: "BEN", ...inScene },
    { type: "lines", text: "That’s all one,\nour play is done", characterName: "ANN", ...inScene },
  ]);
  const found = (query: string) => findInScript(texts, query).map((t) => t.id);
  assert.deepEqual(found("ann"), ["0-0", "2-name"]);
  assert.deepEqual(found("ben"), ["1-name"]);
  assert.deepEqual(found("that's all one"), ["2-0"]);
  assert.deepEqual(found("done"), ["2-1"]);
  assert.deepEqual(found("lantern"), ["0-0"], "a direction is one text on the page, also when it has two lines");
});

test("one of a thing is not many", () => {
  assert.deepEqual([0, 1, 2, 1234].map((n) => countOf(n, "line")), ["0 lines", "1 line", "2 lines", "1,234 lines"]);
  assert.deepEqual([1, 2].map((n) => countOf(n, "speech", "speeches")), ["1 speech", "2 speeches"]);
});

test("Find sees what the director added, and in Clean view only what is left", () => {
  const cut = makeCut({
    cutMap: { c: "cut" },
    speechEdits: { b: { unitId: "b", ops: [{ type: "cut", lineId: "b-l1", start: 2, end: 8 }, { type: "insert", lineId: "b-l1", offset: 8, text: "short " }] } },
    insertions: { new: { id: "new", afterUnitId: "a", characterId: "ben", lines: [{ id: "ins_new_0", text: "an added line" }] } },
  });
  assert.deepEqual(find(cut, "added line"), ['[data-unit-id="new"]']);
  assert.deepEqual(find(cut, "short"), ['[data-unit-id="b"][data-line-id="b-l1"]']);
  assert.equal(find(cut, "brave").length, 1);
  assert.equal(find(cut, "alone").length, 1);
  assert.equal(find(cut, "brave", true).length, 0);
  assert.equal(find(cut, "alone", true).length, 0);
});

test("each tool lists its own changes in reading order, and Restore lists them all", () => {
  const cut = makeCut({
    cutMap: { c: "cut" },
    lineCutMap: { "a-l2": "cut" },
    speechReassignments: { b: ["ann"] },
    sdTextEdits: { out: "Ben goes" },
    insertions: { new: { id: "new", afterUnitId: "a", characterId: "ben", lines: [{ id: "ins_new_0", text: "an added line" }] } },
  });
  const list = (tool: Parameters<typeof buildEditIndex>[2]) => buildEditIndex(viewOf(cut), cut, tool);
  assert.deepEqual(list("cut"), ["a", "c"]);
  assert.deepEqual(list("insert"), ["new"]);
  assert.deepEqual(list("reassign"), ["b"]);
  assert.deepEqual(list("edit-sds"), ["out"]);
  assert.deepEqual(list("restore"), ["a", "new", "b", "out", "c"]);
  assert.deepEqual(list("none"), []);
});

test("a direction or a line that is as in the play again is no longer an edit", () => {
  const song = makeSpeech("song", "ann", "la la");
  song.lines[0].isSong = true;
  const [entrance, dance] = [makeDirection("in", "entrance", ["ann", "ben"]), { ...makeDirection("dance", "business"), isDance: true }];
  const spoken = makeSpeech("a", "ann", "a line");
  const units = [entrance, dance, song, spoken];
  const edits = (cut: Cut) => buildEditIndex(buildSceneView({ ...scene, units }, cut, []), cut, "restore");

  const without = setDirectionCharacters(makeCut(), entrance, ["ben"]);
  assert.deepEqual(edits(without), ["in"]);
  assert.equal(setDirectionCharacters(without, entrance, ["ben"]), without);
  assert.deepEqual(setDirectionCharacters(without, entrance, ["ben", "ann"]), makeCut({ stageDirectionEdits: undefined }));

  const sung = setDirectionFlags(makeCut(), dance, true, true);
  assert.deepEqual(edits(sung), ["dance"]);
  assert.deepEqual(setDirectionFlags(sung, dance, false, true), makeCut({ sdFlagOverrides: undefined }));

  for (const [{ id, lines: [line] }, isSong] of [[song, true], [spoken, false]] as const) {
    const changed = setLineSong(makeCut(), id, line, !isSong);
    assert.deepEqual(edits(changed), [id]);
    assert.deepEqual(setLineSong(changed, id, line, isSong), makeCut({ lineSongOverrides: undefined }));
  }
  // An older version marked the whole speech as sung
  const marked = makeCut({ sdFlagOverrides: { a: { isSong: true } } });
  assert.deepEqual(setLineSong(marked, "a", spoken.lines[0], false).lineSongOverrides, { "a-l1": false });

  // What older versions saved when a change was taken back
  assert.deepEqual(edits(makeCut({
    stageDirectionEdits: { in: ["ben", "ann"] }, sdFlagOverrides: { dance: { isSong: false, isDance: true } }, lineSongOverrides: { "song-l1": true, "a-l1": false },
    speechReassignments: { a: ["ann"] },
  })), []);
  assert.deepEqual(["ben", "__ALL__"].map((to) => edits(makeCut({ speechReassignments: { a: [to] } }))), [["a"], ["a"]]);
});

test("a change in the second half of a split speech is listed at that half", () => {
  const cut = makeCut({ speechSplits: { a: { splitAtLineIndex: 1 } }, cutMap: { "a:s2": "cut" } });
  const ids = viewOf(cut).map((i) => i.id);
  assert.ok(ids.includes("a:s2"), ids.join());
  assert.deepEqual(buildEditIndex(viewOf(cut), cut, "cut"), ["a:s2"]);
});

test("a filter shows a speech that was given away for both its speakers, and in the clean view for the new one", () => {
  const cut = makeCut({ speechReassignments: { b: ["ann"] }, cutMap: { c: "cut" } });
  const spoken = (id: string, isClean: boolean) =>
    viewOf(cut).filter((i) => i.type === "speech" && involves(i, new Set([id]), isClean)).map((i) => i.id);
  assert.deepEqual(spoken("ann", false), ["a", "b", "c"]);
  assert.deepEqual(spoken("ben", false), ["b"]);
  assert.deepEqual(spoken("ann", true), ["a", "b"]);
  assert.deepEqual(spoken("ben", true), []);
});

test("reassigning a speech takes the part after an inline direction with it", () => {
  const speech = makeSpeech("x", "ann", "before|after");
  speech.lines[1].stageNote = "Aside";
  const unitsOf = (cut: Cut) => expandScene([speech], cut, []);
  const tail = unitsOf(makeCut()).filter((u) => u.type === "speech").map((u) => u.id)[1];
  assert.match(tail, /^x:sn\d+$/);

  const given = reassignSpeech(makeCut(), unitsOf(makeCut()), "x", ["ben"]);
  assert.deepEqual(given.speechReassignments, { x: ["ben"], [tail]: ["ben"] });
  assert.equal(reassignSpeech(given, unitsOf(given), "x", null).speechReassignments, undefined);

  // The tail can still be given to someone else, and then stays with them
  const split = reassignSpeech(given, unitsOf(given), tail, ["cat"]);
  assert.deepEqual(reassignSpeech(split, unitsOf(split), "x", null).speechReassignments, { [tail]: ["cat"] });

  // No change, no undo step
  assert.equal(reassignSpeech(given, unitsOf(given), "x", ["ben"]), given);
  const untouched = makeCut();
  assert.equal(reassignSpeech(untouched, unitsOf(untouched), "x", ["ann"]), untouched);
});

test("moving between edits starts at the first and keeps its place when one is undone", () => {
  let state = updateEdits({ tool: "none", edits: [], position: -0.5, moves: 0 }, "cut", ["a", "b", "c"]);
  const current = () => state.edits[state.position];
  state = moveEdit(state, 1);
  assert.equal(current(), "a");
  state = moveEdit(state, 1);
  assert.equal(current(), "b");
  state = updateEdits(state, "cut", ["a", "c"]); // b restored
  assert.equal(current(), undefined);
  assert.equal(state.edits[moveEdit(state, 1).position], "c");
  assert.equal(state.edits[moveEdit(state, -1).position], "a");
  state = updateEdits(moveEdit(state, 1), "cut", ["new", "a", "c"]); // an earlier edit added
  assert.equal(current(), "c");
  assert.equal(state.edits[moveEdit(state, 1).position], "new");
  assert.equal(updateEdits(state, "insert", ["z"]).position, -0.5);
  const fresh = updateEdits({ tool: "none", edits: [], position: -0.5, moves: 0 }, "cut", ["a", "b"]);
  assert.equal(moveEdit(fresh, -1).position, 1);
});

test("running times never say 60 minutes past the hour", () => {
  assert.equal(formatMinutes(179.8), "3h");
  assert.equal(formatMinutes(59.6), "1h");
  assert.equal(formatMinutes(44.6), "45 min");
  assert.equal(formatMinutes(125.2, "m"), "2h 5m");
  // Something short is not nothing
  assert.deepEqual([0.3, 0.6, 0, 1e-9].map((minutes) => formatMinutes(minutes)), ["<1 min", "1 min", "0 min", "0 min"]);
  assert.equal(formatMinutes(0.3, "m"), "<1m");
  assert.equal(formatMinutesSeconds(2.999), "3m");
  assert.deepEqual([2, 0.5, 2.25].map(formatAddedMinutes), ["+2m", "+0.5m", "+2.3m"]);
  assert.equal(formatMinutesSeconds(2.75), "2m 45s");
  assert.equal(formatMinutesSeconds(0.5), "30s");
  assert.equal(formatMinutesSeconds(0), "0s");
});
