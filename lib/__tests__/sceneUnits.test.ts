import assert from "node:assert/strict";
import test from "node:test";
import { runCountIntegrityCheck } from "@/lib/cuts/countIntegrityCheck";
import { buildCueScript } from "@/lib/cuts/CueScriptBuilder";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { buildEditIndex } from "@/lib/cuts/scriptIndex";
import { buildSceneView } from "@/lib/cuts/scriptView";
import type { Cut } from "@/types/project";
import { loadPlay, makeCut, makeDirection, makePlay, makeSpeech, PLAYS, skipWithoutTexts } from "./helpers";

test("nothing is cut in an uncut play, a speech without words included", { skip: skipWithoutTexts }, async () => {
  for (const { id } of PLAYS) {
    const play = await loadPlay(id);
    for (const scene of play.acts.flatMap((act) => act.scenes)) {
      const view = buildSceneView(scene, makeCut(), play.castList);
      const cutItems = view.filter((item) => item.type !== "divider" && item.resolved.status === "cut");
      assert.deepEqual(cutItems.map((item) => item.id), [], `${id} ${scene.id}`);
      assert.deepEqual(buildEditIndex(view, makeCut(), "restore"), [], `${id} ${scene.id}`);
    }
  }
  // Marina sings, and the text has no words for it
  const pericles = await loadPlay("Per");
  const scene = pericles.acts.flatMap((act) => act.scenes).find((s) => s.units.some((u) => u.id === "sp-2154"))!;
  const song = (cut = makeCut()) => {
    const item = buildSceneView(scene, cut, pericles.castList).find((i) => i.id === "sp-2154");
    return item?.type === "speech" && [item.speaker, item.deliveryNote, item.resolved.status];
  };
  assert.deepEqual(song(), ["Marina", "[sings]", "kept"]);
  assert.deepEqual(song(makeCut({ cutMap: { "sp-2154": "cut" } })), ["Marina", "[sings]", "cut"]);
  const { entries } = buildCueScript(pericles, makeCut(), { id: "a", name: "Ann", color: "" }, [{ characterId: "#Marina_Per", actorId: "a" }]);
  assert.ok(entries.some((e) => e.characterName === "Marina [sings]"));
});

test("a play has as many lines as are printed, and the headings agree with the numbers beside the script", { skip: skipWithoutTexts }, async () => {
  for (const { id } of PLAYS) {
    const play = await loadPlay(id);
    const { lineCounts } = computeCuts(play, makeCut(), [], []);
    for (const scene of play.acts.flatMap((act) => act.scenes)) {
      const { lines } = lineCounts.byScene[scene.id];
      const printed = scene.units.reduce((sum, unit) => sum + (unit.type === "speech" ? unit.lines.length : 0), 0);
      const numbers = buildSceneView(scene, makeCut(), play.castList)
        .flatMap((item) => (item.type === "speech" ? item.lines : []))
        .map((line) => [line.originalNumber, line.keptNumber]);
      assert.deepEqual([lines.original, lines.afterCut], [printed, printed], `${id} ${scene.id}`);
      assert.deepEqual(numbers.at(-1) ?? [0, 0], [printed, printed], `${id} ${scene.id}`);
    }
    assert.ok(runCountIntegrityCheck(lineCounts).ok, id);
  }
});

test("a line that a direction or a split divides counts once, where it begins", () => {
  // A says "one two [direction] three four" and "five"; B says "six"
  const interrupted = makeSpeech("a", "A", "three four|five");
  Object.assign(interrupted.lines[0], { stageNotePre: "one two", stageNote: "Aside." });
  const play = makePlay([[[makeDirection("in", "entrance", ["A", "B"]), interrupted, makeSpeech("b", "B", "six")]]]);
  const cast = { actors: [{ id: "1", name: "Ann", color: "" }], assignments: [{ characterId: "A", actorId: "1" }] };
  const counted = (change: Partial<Cut> = {}) => {
    const { lineCounts } = computeCuts(play, makeCut(change), cast.assignments, cast.actors);
    assert.deepEqual(runCountIntegrityCheck(lineCounts).discrepancies, []);
    const pair = ({ original, afterCut }: { original: number; afterCut: number }) => `${original}/${afterCut}`;
    return {
      total: pair(lineCounts.total), a: pair(lineCounts.byCharacter.A), b: pair(lineCounts.byCharacter.B),
      units: Object.values(lineCounts.byUnit).map(({ lines }) => pair(lines)).join(" "), byScene: lineCounts.byScene,
    };
  };
  const { byScene, ...uncut } = counted();
  assert.deepEqual(uncut, { total: "3/3", a: "2/2", b: "1/1", units: "1/1 1/1 1/1" });
  assert.deepEqual(byScene["1.1"].lines, { original: 3, afterCut: 3 });

  const split = { speechSplits: { a: { splitAtLineIndex: 0, splitAtWordOffset: 6 } } };
  assert.equal(counted(split).units, "1/1 0/0 1/1 1/1", "one two | three | four, five | six");
  assert.equal(counted(split).total, "3/3");

  const beginsLater = counted({ cutMap: { a: "cut", "a:sn0": "kept" } });
  assert.deepEqual([beginsLater.total, beginsLater.units], ["3/3", "1/0 1/2 1/1"], "the words after the direction are left of that line");

  const shared = counted({ speechReassignments: { "a:sn0": ["B"] } });
  assert.deepEqual([shared.total, shared.a, shared.b], ["3/4", "2/1", "1/3"], "two speakers have a line each");
  const addedBetween = { id: "n", afterUnitId: "a", characterId: "B", lines: [{ id: "n1", text: "What?" }], directlyAfter: true };
  assert.equal(counted({ insertions: { n: addedBetween } }).total, "3/4", "only the added line is new");

  const parts = counted({ sceneSubdivisions: { "1.1": [{ id: "x", afterUnitId: "a" }] } }).byScene;
  assert.deepEqual([parts["1.1:p0"].lines.original, parts["1.1:p1"].lines.original, parts["1.1"].lines.original], [1, 2, 3]);
});
