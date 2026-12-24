import assert from "node:assert/strict";
import { test } from "node:test";
import { charactersToCast, fullyCutCharacters } from "@/lib/cuts/CastingUtils";
import { characterParts, NO_PART, whatBecameOf } from "@/lib/cuts/characterPart";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { StageTracker } from "@/lib/cuts/onStage";
import { bringBackCharacter, removeCharacter } from "@/lib/cuts/removeCharacter";
import { isResolvedSpeech, resolveScene } from "@/lib/cuts/sceneUnits";
import { buildSceneView } from "@/lib/cuts/scriptView";
import type { Play, Scene } from "@/types/play";
import type { Cut } from "@/types/project";
import { loadPlay, makeCut, makeDirection, makePlay, makeSpeech, PLAYS, skipWithoutTexts } from "./helpers";

const linesOf = (play: Play, cut: Cut) => computeCuts(play, cut, [], []).lineCounts.byCharacter;
const isGone = (play: Play, cut: Cut, id: string) => fullyCutCharacters(play, cut).has(id);
const partOf = (play: Play, cut: Cut, id: string) => characterParts(play, cut).get(id) ?? NO_PART;

/** What is left of each scene: "s1 A&B" for a speech, "in +A,B" for an entrance, "out -A" for an exit */
function script(play: Play, cut: Cut): string[] {
  return play.acts.flatMap((act) => act.scenes).map((scene) => resolveScene(scene, cut, play.castList)
    .filter((r) => r.status === "kept")
    .map((r) => {
      if (isResolvedSpeech(r)) return `${r.unit.id} ${r.speakers.join("&")}`;
      const sign = { entrance: "+", exit: "-" }[r.unit.stageType as string] ?? "*";
      return `${r.unit.id} ${sign}${r.characters.join(",")}`;
    }).join(" | "));
}

const small = makePlay([[[
  makeDirection("in", "entrance", ["A", "V"]),
  makeSpeech("s1", "A", 5),
  makeSpeech("s2", "V", 5),
  makeSpeech("s3", ["A", "V"], 5),
  makeDirection("sits", "business", ["V"]),
  makeDirection("out", "exit", ["V"]),
  makeSpeech("s4", "A", 5),
], [
  makeDirection("in2", "entrance", ["V"]),
  makeSpeech("s5", "V", 5),
  makeDirection("out2", "exit", ["V"]),
  makeDirection("in3", "entrance", ["A", "B"]),
  makeSpeech("s6", "B", 5),
]]]);

test("removing a character takes them out of every speech and direction, and cuts what only they do", () => {
  const cut = removeCharacter(small, makeCut(), "V", null);
  assert.deepEqual(script(small, cut), ["in +A | s1 A | s3 A | s4 A", "in3 +A,B | s6 B"]);
  assert.ok(isGone(small, cut, "V"));
  assert.ok(!charactersToCast(small, cut, linesOf(small, cut)).has("V"));
  assert.deepEqual(whatBecameOf(partOf(small, cut, "V"), String), ["2 speeches cut", "1 speech left to the others in it"]);
  assert.equal(removeCharacter(small, cut, "V", null), cut, "there is nothing left to remove");
});

test("the heir speaks for them, and comes on and leaves in their place unless on stage already", () => {
  const cut = removeCharacter(small, makeCut(), "V", "A");
  assert.deepEqual(script(small, cut), [
    "in +A | s1 A | s2 A | s3 A | sits *A | s4 A", // A does not leave with V: A speaks s4
    "in2 +A | s5 A | out2 -A | in3 +A,B | s6 B",
  ]);
  assert.ok(isGone(small, cut, "V"));
  assert.deepEqual(whatBecameOf(partOf(small, cut, "V"), String), ["2 speeches given to A", "1 speech left to the others in it"]);
});

test("someone who is in a scene without an entrance is stood in for from its start", () => {
  const play = makePlay([[[
    makeSpeech("s1", "V", 5), makeDirection("out", "exit", ["V"]), makeSpeech("s2", "A", 5),
  ], [
    makeDirection("in", "entrance", ["V"]), makeSpeech("s3", "V", 5), makeDirection("both", "entrance", ["B", "A"]), makeDirection("out2", "exit", ["V"]), makeSpeech("s4", "B", 5),
  ]]]);
  assert.deepEqual(script(play, removeCharacter(play, makeCut(), "V", "B")), [
    "s1 B | out -B | s2 A",
    "in +B | s3 B | both +B,A | s4 B", // B has an entrance of their own by then
  ]);
});

test("the heir comes on and leaves with the group that the character is one of", () => {
  const play = makePlay([[[
    makeDirection("in", "entrance", ["#CITIZENS_T"]), makeSpeech("s1", "#CITIZENS.1_T", 5), makeDirection("out", "exit", ["#CITIZENS_T"]), makeSpeech("s2", "B", 5),
  ]]]);
  assert.deepEqual(script(play, removeCharacter(play, makeCut(), "#CITIZENS.1_T", "C")), ["in +#CITIZENS_T,C | s1 C | out -#CITIZENS_T,C | s2 B"]);
  assert.deepEqual(script(play, removeCharacter(play, makeCut(), "#CITIZENS.1_T", null)), ["in +#CITIZENS_T | out -#CITIZENS_T | s2 B"]);
});

test("speeches and directions the director added go too, and speeches given to them", () => {
  const cut = makeCut({
    insertions: { mine: { id: "mine", afterUnitId: "s1", characterId: "V", lines: [{ id: "l", text: "Aye" }] } },
    insertedSDs: {
      waves: { id: "waves", afterUnitId: "s4", text: "V waves", characters: ["V"], stageType: "business" },
      dance: { id: "dance", afterUnitId: "s6", text: "All dance", characters: ["V", "B"], stageType: "business" },
    },
    speechReassignments: { s4: ["V"] },
  });
  assert.equal(partOf(small, cut, "V").added, 1);
  const removed = removeCharacter(small, cut, "V", null);
  assert.deepEqual(script(small, removed), ["in +A | s1 A | s3 A", "in3 +A,B | s6 B | dance *B"]);
  assert.equal(removed.insertions, undefined);
  assert.deepEqual(script(small, removeCharacter(small, cut, "V", "B"))[0],
    "in +A,B | s1 A | mine B | s2 B | s3 A&B | sits *B | out -B | s4 B | waves *B");
  assert.equal(script(small, bringBackCharacter(small, removed, "V"))[0], "in +A,V | s1 A | s2 V | s3 A&V | sits *V | out -V | s4 V");
});

test("a direction that names them only in its words is found, and not one that names somebody else", () => {
  const play = makePlay([[[
    { ...makeDirection("in", "entrance", ["Verges", "Dogberry"]), text: "Enter Dogberry and his partner Verges" },
    makeSpeech("s1", "Verges", 5), makeSpeech("s2", "Dogberry", 5),
    { ...makeDirection("out", "exit", ["Dogberry"]), text: "All but Verges exit." },
    { ...makeDirection("son", "entrance", ["Dogberry"]), text: "Enter Verges’s dog with Dogberry" },
    { ...makeSpeech("s3", "Dogberry", 5), deliveryNote: "[aside to Verges]" },
  ]]]);
  const cut = removeCharacter(play, makeCut(), "Verges", null);
  assert.deepEqual(partOf(play, cut, "Verges").namedOnly.map((d) => d.text), [
    "Enter Dogberry and his partner Verges", "All but Verges exit.", "Dogberry [aside to Verges]",
  ]);
  const reworded = { ...cut, sdTextEdits: { in: "Enter Dogberry", out: "Dogberry exits." }, deliveryNoteEdits: { s3: "[aside]" } };
  assert.deepEqual(partOf(play, reworded, "Verges").namedOnly, []);
});

test("a speech for ALL is still for ALL without them", { skip: skipWithoutTexts }, async () => {
  const play = await loadPlay("Mac");
  const cut = removeCharacter(play, makeCut(), "#Donalbain_Mac", null);
  const soAll = buildSceneView(play.acts[1].scenes[2], cut, play.castList).find((item) => item.id === "sp-0880");
  assert.ok(soAll?.type === "speech" && !soAll.resolved.speakers.includes("#Donalbain_Mac"));
  assert.deepEqual(soAll.marked, [{ type: "kept", text: "ALL" }]);
});

test("in every play, anyone can be removed or replaced, nobody else loses a line, and they can come back", { skip: skipWithoutTexts }, async () => {
  for (const [p, { id: playId }] of PLAYS.entries()) {
    const play = await loadPlay(playId);
    const before = linesOf(play, makeCut());
    const speaking = play.castList.filter((c) => before[c.id].original > 0);
    // Two of each play, others in each
    for (const [i, { id }] of [speaking[p % speaking.length], speaking[(p * 7 + 5) % speaking.length]].entries()) {
      const where = `${playId} ${id}`;
      const removed = removeCharacter(play, makeCut(), id, null);
      assert.ok(isGone(play, removed, id), where);
      const part = partOf(play, removed, id);
      assert.deepEqual([part.speeches, part.directions.length], [0, 0], where);
      for (const [other, { afterCut }] of Object.entries(linesOf(play, removed))) {
        assert.equal(afterCut, other === id ? 0 : before[other].original, `${where}: lines of ${other}`);
      }
      assert.deepEqual(notAsPrinted(play, bringBackCharacter(play, removed, id)), [], where);

      const heir = speaking.filter((c) => c.id !== id)[(p + i) % (speaking.length - 1)].id;
      const replaced = removeCharacter(play, makeCut(), id, heir);
      assert.ok(isGone(play, replaced, id), where);
      assert.equal(speechCount(play, replaced), speechCount(play, makeCut()), `${where}: every speech is still said`);
      // Where the heir has a part already, only the director can say how the two go together
      const isFree = (scene: Scene) => !scene.units.some((u) => (u.type === "speech" ? u.characterIds ?? [u.characterId] : u.characters).includes(heir));
      assert.equal(offStage(play, replaced, heir, isFree), offStage(play, makeCut(), id, isFree), `${where}: what ${heir} says while off stage`);
      assert.deepEqual(notAsPrinted(play, bringBackCharacter(play, replaced, id)), [], `${where} after ${heir}`);
    }
  }
});

/** The speeches and directions of a cut that differ from the play. The order of the names in a list means nothing. */
function notAsPrinted(play: Play, cut: Cut): string[] {
  const units = (of: Cut) => script(play, of).join(" | ").split(" | ").map((unit) => unit.split(/([ ,&])/).sort().join(""));
  const printed = new Set(units(makeCut()));
  return units(cut).filter((unit) => !printed.delete(unit)).concat([...printed]);
}

const speechCount = (play: Play, cut: Cut) =>
  play.acts.flatMap((act) => act.scenes).flatMap((s) => resolveScene(s, cut, play.castList)).filter((r) => isResolvedSpeech(r) && r.status === "kept").length;

/** How many speeches they say in some scenes while the directions have them off stage */
function offStage(play: Play, cut: Cut, id: string, isAsked: (scene: Scene) => boolean): number {
  let count = 0;
  for (const scene of play.acts.flatMap((act) => act.scenes).filter(isAsked)) {
    const resolved = resolveScene(scene, cut, play.castList);
    const stage = new StageTracker(resolved);
    for (const r of resolved) {
      if (isResolvedSpeech(r)) {
        if (r.status === "kept" && stage.unannounced(r).includes(id)) count++;
      } else stage.step(r);
    }
  }
  return count;
}
