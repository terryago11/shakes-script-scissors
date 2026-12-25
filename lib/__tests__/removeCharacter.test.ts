import assert from "node:assert/strict";
import { test } from "node:test";
import { charactersToCast, fullyCutCharacters } from "@/lib/cuts/CastingUtils";
import { characterParts, NO_PART, whatBecameOf, whereStillFound } from "@/lib/cuts/characterPart";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { isSomeOf, StageTracker } from "@/lib/cuts/onStage";
import { applyCuts, insertItem, mergeSpeech, reassignSpeech, restoreUnits, setDirectionCharacters, splitSpeech } from "@/lib/cuts/editCut";
import { bringBackCharacter, isPartlyRemoved, removeCharacter } from "@/lib/cuts/removeCharacter";
import { isResolvedSpeech, resolveScene } from "@/lib/cuts/sceneUnits";
import { buildSceneView } from "@/lib/cuts/scriptView";
import type { Play, Speech, StageDirection } from "@/types/play";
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
  assert.deepEqual(whatBecameOf(partOf(small, cut, "V"), String), ["2 speeches cut", "1 speech left to those who share it"]);
  assert.equal(removeCharacter(small, cut, "V", null), cut, "there is nothing left to remove");
});

test("what became of someone's speeches is said for divided and shared ones too", () => {
  const became = (play: Play, cut: Cut) => whatBecameOf(partOf(play, cut, "V"), String);
  const long = makePlay([[[makeSpeech("s1", "V", "one|two|three|four"), makeSpeech("s2", "B", 5), makeSpeech("s3", "V", 5)]]]);
  const divided = makeCut({ speechSplits: { s1: { splitAtLineIndex: 2 } } });
  const [first, rest] = resolveScene(long.acts[0].scenes[0], divided, long.castList).map((r) => r.unit.id);
  assert.deepEqual(became(long, { ...divided, cutMap: { [first]: "cut" }, speechReassignments: { [rest]: ["B"], s3: ["B", "A"] } }),
    ["1 speech given to B, partly cut", "1 speech given to B & A"]);
  assert.deepEqual(became(long, makeCut({ cutMap: { s1: "cut", s3: "cut" } })), ["both speeches cut"]);
  // V says one half alone and one with B, so it is not only a shared speech
  assert.equal(partOf(long, { ...divided, speechReassignments: { [rest]: ["V", "B"] } }, "V").shared, 0);
});

test("a direction that the director left to nobody is cut with the rest", () => {
  const byHand = makeCut({ cutMap: { s2: "cut", s3: "cut", s5: "cut", sits: "cut" }, stageDirectionEdits: { in: ["A"], out: [], in2: [], out2: [] } });
  assert.ok(isGone(small, byHand, "V"));
  assert.equal(partOf(small, byHand, "V").directions.length, 3);
  const cut = removeCharacter(small, byHand, "V", null);
  assert.deepEqual(script(small, cut), ["in +A | s1 A | s4 A", "in3 +A,B | s6 B"]);
  assert.equal(partOf(small, cut, "V").directions.length, 0);
});

test("directions that still list or name someone who is gone are counted apart", () => {
  const cut = makeCut({ cutMap: { s2: "cut", s3: "cut", s5: "cut", out: "cut", in2: "cut", out2: "cut" }, stageDirectionEdits: { in: ["A"] } });
  assert.ok(isGone(small, cut, "V"));
  assert.deepEqual(whereStillFound(partOf(small, cut, "V")), ["still in 1 stage direction"]);
  const place = { id: "x", actTitle: "", sceneTitle: "", text: "" };
  assert.deepEqual(whereStillFound({ ...NO_PART, directions: [place, place], namedOnly: [place] }), ["still in 2 stage directions", "named in 1 more"]);
  assert.deepEqual(whereStillFound({ ...NO_PART, namedOnly: [place] }), ["still named in 1 stage direction"]);
});

test("the heir speaks for them, and comes on and leaves in their place unless on stage already", () => {
  const cut = removeCharacter(small, makeCut(), "V", "A");
  assert.deepEqual(script(small, cut), [
    "in +A | s1 A | s2 A | s3 A | sits *A | s4 A", // A does not leave with V: A speaks s4
    "in2 +A | s5 A | out2 -A | in3 +A,B | s6 B",
  ]);
  assert.ok(isGone(small, cut, "V"));
  assert.deepEqual(whatBecameOf(partOf(small, cut, "V"), String), ["2 speeches given to A", "1 speech left to those who share it"]);
});

test("someone who is in a scene without an entrance is stood in for from its start", () => {
  const play = makePlay([[[
    makeSpeech("s1", "V", 5), makeDirection("out", "exit", ["V"]), makeSpeech("s2", "A", 5),
  ], [
    makeDirection("in", "entrance", ["V"]), makeSpeech("s3", "V", 5), makeDirection("both", "entrance", ["B", "A"]), makeDirection("out2", "exit", ["V"]), makeSpeech("s4", "B", 5),
  ]]]);
  assert.deepEqual(script(play, removeCharacter(play, makeCut(), "V", "B")), [
    "s1 B | out -B | s2 A",
    "in +B | s3 B | both +A | s4 B", // B is on by then, and V's exit is no longer one
  ]);
});

test("whoever stands in stays on stage until both parts have left", () => {
  const play = makePlay([[[
    makeDirection("in", "entrance", ["V", "B", "A"]), makeSpeech("s1", "B", 5), makeDirection("bOut", "exit", ["B"]),
    makeSpeech("s2", "V", 5), makeDirection("vOut", "exit", ["V"]), makeSpeech("s3", "A", 5),
  ]]]);
  const cut = removeCharacter(play, makeCut(), "V", "B");
  assert.deepEqual(script(play, cut), ["in +B,A | s1 B | s2 B | vOut -B | s3 A"]);
  assert.deepEqual(saved(bringBackCharacter(play, cut, "V")), makeCut());
});

test("a group that is removed leaves its members on stage", () => {
  const play = makePlay([[[
    makeDirection("in", "entrance", ["#CITIZENS_T"]), makeSpeech("s1", "#CITIZENS.1_T", 5), makeDirection("out", "exit", ["#CITIZENS_T"]), makeSpeech("s2", "B", 5),
  ]]]);
  const cut = removeCharacter(play, makeCut(), "#CITIZENS_T", null);
  assert.deepEqual(script(play, cut), ["in +#CITIZENS.1_T | s1 #CITIZENS.1_T | out -#CITIZENS.1_T | s2 B"]);
  assert.deepEqual(saved(bringBackCharacter(play, cut, "#CITIZENS_T")), makeCut());
});

test("whoever is brought back is as they were, and nobody else changes", () => {
  const back = (cut: Cut, ...ids: string[]) => ids.reduce((c, id) => bringBackCharacter(small, c, id), cut);
  const remove = (cut: Cut, ...ids: string[]) => ids.reduce((c, id) => removeCharacter(small, c, id, null), cut);
  assert.deepEqual(script(small, back(remove(makeCut(), "V", "A"), "V")), [
    "in +V | s2 V | s3 V | sits *V | out -V", "in2 +V | s5 V | out2 -V | in3 +B | s6 B",
  ], "A stays gone");
  assert.ok(isGone(small, back(remove(makeCut(), "V", "A"), "V"), "A"));
  for (const order of [["V", "A"], ["A", "V"]]) assert.deepEqual(saved(back(remove(makeCut(), "V", "A"), ...order)), makeCut(), order.join());

  const trimmed = makeCut({ cutMap: { in2: "cut", s5: "cut", out2: "cut" }, stageDirectionEdits: { in: ["A", "V", "B"] }, speechReassignments: { s4: ["B"] } });
  assert.deepEqual(saved(back(remove(trimmed, "V"), "V")), trimmed, "earlier cuts, and people the director added, stay");

  const passedOn = removeCharacter(small, removeCharacter(small, makeCut(), "V", "B"), "B", null);
  assert.deepEqual(script(small, back(passedOn, "V")), script(small, remove(makeCut(), "B")), "the heir was removed too");
  assert.deepEqual(script(small, back(passedOn, "B")), script(small, removeCharacter(small, makeCut(), "V", "B")), "the heir is back in both parts");
  assert.deepEqual(saved(back(passedOn, "B", "V")), makeCut());
  assert.deepEqual(saved(back(passedOn, "V", "B")), makeCut());
});

test("removals that touch each other can be taken back in any order", () => {
  const play = makePlay([[[
    makeDirection("in", "entrance", ["V", "W", "A"]), makeSpeech("s1", "V", 5), makeSpeech("s2", "W", 5), makeDirection("vOut", "exit", ["V"]),
    makeSpeech("s3", "B", 5), makeSpeech("s4", ["V", "W"], 5), makeDirection("wOut", "exit", ["W"]), makeSpeech("s5", "A", 5),
  ]]]);
  const removals: Array<Array<[string, string | null]>> = [
    [["V", "B"], ["W", "B"]], // two with one stand-in
    [["V", "B"], ["B", "A"]], // the stand-in is removed too
    [["V", "W"], ["W", null]],
    [["B", null], ["V", "B"]], // the stand-in was gone already
    [["V", "A"], ["W", null], ["B", "A"]],
  ];
  const remove = (steps: typeof removals[number]) => steps.reduce((cut, [id, heirId]) => removeCharacter(play, cut, id, heirId), makeCut());
  for (const steps of removals) {
    for (const [i, [id]] of steps.entries()) {
      const others = steps.filter((_, j) => j !== i);
      assert.deepEqual(saved(bringBackCharacter(play, remove(steps), id)), saved(remove(others)), `${JSON.stringify(steps)}: ${id} back`);
    }
    for (const order of [steps, steps.toReversed()]) {
      assert.deepEqual(saved(order.reduce((cut, [id]) => bringBackCharacter(play, cut, id), remove(steps))), makeCut(), JSON.stringify(steps));
    }
  }
});

test("what the director changed after a removal stays when the character comes back", () => {
  const units = small.acts[0].scenes[0].units;
  const speech = (id: string) => units.find((u): u is Speech => u.id === id)!;
  const back = (cut: Cut) => script(small, bringBackCharacter(small, cut, "V"))[0];
  const given = removeCharacter(small, makeCut(), "V", "B");
  const cut = removeCharacter(small, makeCut(), "V", null);

  assert.match(back(reassignSpeech(given, units, "s2", ["C"])), /s2 C \| s3 A&V/, "somebody else says it now");
  assert.match(back(reassignSpeech(restoreUnits(cut, units, ["s2"]), units, "s2", ["C"])), /s2 C \| s3 A&V/, "the same, after it was cut");
  assert.match(back(reassignSpeech(given, units, "s2", ["B", "C"])), /s2 V&C/, "somebody joined in");
  assert.match(back(setDirectionCharacters(given, units[0] as StageDirection, ["A", "B", "C"])), /^in \+A,V,C/);
  assert.doesNotMatch(back(applyCuts(cut, units, units.map((u) => u.id))), /s2|s3|out/, "the whole scene was cut");
  assert.match(back(applyCuts(given, units, ["s2"])), /s1 A \| s3 A&V \| sits \*V/);
  const giveAndRemove = (before: Cut) => removeCharacter(small, reassignSpeech(before, units, "s2", ["C"]), "C", "A");
  assert.equal(back(giveAndRemove(given)), script(small, giveAndRemove(makeCut()))[0], "given to C, who was then removed too");

  const divided = splitSpeech(given, speech("s2"), "s2", 0, 6);
  assert.equal(script(small, divided)[0].match(/s2\S* B/g)?.length, 2);
  assert.equal(script(small, bringBackCharacter(small, divided, "V"))[0].match(/s2\S* V/g)?.length, 2, "both halves");
});

test("what somebody else was given after their own removal stays theirs", () => {
  const units = small.acts[0].scenes[0].units;
  const speech = { id: "new", afterUnitId: "s1", characterId: "B", lines: [{ id: "l", text: "God save the King" }] };
  for (const heirId of [null, "A"]) {
    const both = removeCharacter(small, removeCharacter(small, makeCut(), "V", null), "B", heirId);
    const back = (cut: Cut) => script(small, bringBackCharacter(small, cut, "V"))[0];
    assert.match(back(insertItem(both, units, { speech })), /s1 A \| new B \| s2 V/);
    assert.match(back(reassignSpeech(both, units, "s4", ["B"])), /s4 B/);
    assert.match(back(reassignSpeech(restoreUnits(both, units, ["s2"]), units, "s2", ["B"])), /s2 B/, "a speech of the one who comes back");
    assert.match(back(setDirectionCharacters(both, units[0] as StageDirection, ["A", "B"])), /^in \+A,V?,?B/);
  }
});

test("bringing somebody back leaves the entrances of a stand-in for somebody else alone", () => {
  const play = makePlay([[[
    makeSpeech("s1", "V", 5), makeDirection("pIn", "entrance", ["P"]), makeSpeech("s2", "P", 5), makeDirection("pOut", "exit", ["P"]),
    makeDirection("mIn", "entrance", ["M"]), makeSpeech("s3", "M", 5),
  ]]]);
  const removed = removeCharacter(play, removeCharacter(play, makeCut(), "V", null), "P", "M");
  const cut = applyCuts(removed, play.acts[0].scenes[0].units, ["mIn"]);
  assert.equal(script(play, cut)[0], "pIn +M | s2 M | pOut -M | s3 M");
  assert.equal(script(play, bringBackCharacter(play, cut, "V"))[0], "s1 V | pIn +M | s2 M | pOut -M | s3 M");
});

test("the names above a shared speech come back in their order", () => {
  const cut = reassignSpeech(makeCut(), small.acts[0].scenes[0].units, "s1", ["B", "A"]);
  assert.deepEqual(saved(bringBackCharacter(small, removeCharacter(small, cut, "B", null), "B")), saved(cut));
});

test("whoever stands in keeps their own place among the names above a speech", () => {
  const play = makePlay([[[makeSpeech("s1", ["B", "V", "A"], 5), makeSpeech("s2", "V", 5)]]]);
  assert.deepEqual(script(play, removeCharacter(play, makeCut(), "V", "B")), ["s1 B&A | s2 B"]);
  assert.deepEqual(script(play, removeCharacter(play, makeCut(), "V", "C")), ["s1 B&A&C | s2 C"]);
});

test("nobody stands in where the director had taken the other one out before", () => {
  const play = makePlay([[[
    makeDirection("in", "entrance", ["V", "W", "A"]), makeSpeech("s1", "V", 5), makeSpeech("s2", "W", 5), makeSpeech("s3", ["V", "W", "A"], 5),
    makeSpeech("s4", "B", 5), makeDirection("out", "exit", ["V", "W", "A"]),
  ]]]);
  const { units } = play.acts[0].scenes[0];
  const direction = (id: string) => units.find((u) => u.id === id) as StageDirection;
  let cut = removeCharacter(play, makeCut(), "V", null);
  for (const id of ["in", "out"]) cut = setDirectionCharacters(cut, direction(id), ["A"]);
  cut = removeCharacter(play, reassignSpeech(cut, units, "s3", ["A"]), "W", "B");
  assert.deepEqual(script(play, cut), ["in +A | s2 B | s3 A | s4 B | out -A"]);
  assert.deepEqual(script(play, bringBackCharacter(play, cut, "V")), ["in +V,A | s1 V | s2 B | s3 V&A | s4 B | out -V,A"]);
});

test("the members of a group that was removed stay in its directions when somebody else comes back", () => {
  const play = makePlay([[[
    makeDirection("in", "entrance", ["#CITIZENS_T"]), makeSpeech("s1", "#CITIZENS.1_T", 5), makeSpeech("s2", "V", 5),
    makeDirection("out", "exit", ["#CITIZENS_T"]), makeSpeech("s3", "B", 5),
  ]]]);
  const removed = removeCharacter(play, removeCharacter(play, makeCut(), "V", null), "#CITIZENS_T", null);
  const direction = { id: "new", afterUnitId: "s1", text: "Exit.", characters: ["#CITIZENS.1_T"], stageType: "exit" as const };
  const cut = insertItem(removed, play.acts[0].scenes[0].units, { direction });
  assert.deepEqual(script(play, cut), ["in +#CITIZENS.1_T | s1 #CITIZENS.1_T | new -#CITIZENS.1_T | out -#CITIZENS.1_T | s3 B"]);
  assert.deepEqual(script(play, bringBackCharacter(play, cut, "V")), ["in +#CITIZENS.1_T | s1 #CITIZENS.1_T | new -#CITIZENS.1_T | s2 V | out -#CITIZENS.1_T | s3 B"]);
});

test("joining a speech whose first half went with a character leaves it to who says the second", () => {
  const { units } = small.acts[0].scenes[0];
  const s2 = units.find((u): u is Speech => u.id === "s2")!;
  const divided = splitSpeech(makeCut(), s2, "s2", 0, 6);
  const later = resolveScene(small.acts[0].scenes[0], divided, small.castList).map((r) => r.unit).find((u) => u.id.startsWith("s2:"))!;
  const joined = mergeSpeech(removeCharacter(small, reassignSpeech(divided, [...units, later], later.id, ["B"]), "V", null), s2, later.id);
  assert.match(script(small, joined)[0], /s1 A \| s2 B \| s3 A/);
  assert.ok(isGone(small, joined, "V"));
});

test("someone who was removed and is back in part can get the rest back", () => {
  const units = small.acts[0].scenes[0].units;
  const cut = removeCharacter(small, makeCut(), "V", null);
  const inPart = restoreUnits(cut, units, ["s2"]);
  assert.ok(!isGone(small, inPart, "V") && isPartlyRemoved(small, inPart, "V"));
  assert.deepEqual(saved(bringBackCharacter(small, inPart, "V")), makeCut());
  assert.deepEqual(saved(bringBackCharacter(small, removeCharacter(small, inPart, "V", "A"), "V")), makeCut(), "removed twice");
  assert.ok(!isPartlyRemoved(small, bringBackCharacter(small, inPart, "V"), "V"));
  assert.ok(!isPartlyRemoved(small, makeCut(), "V"));
});

test("someone the director cut by hand is brought back as the play has them", () => {
  const byHand = makeCut({
    cutMap: { s2: "cut", s3: "cut", s5: "cut", out: "cut", in2: "cut", out2: "cut" }, stageDirectionEdits: { in: ["A"], sits: ["B"] },
  });
  assert.ok(isGone(small, byHand, "V"));
  assert.deepEqual(script(small, bringBackCharacter(small, byHand, "V")), [
    "in +A,V | s1 A | s2 V | s3 V | sits *B,V | out -V | s4 A", // s3 was cut for A as well
    "in2 +V | s5 V | out2 -V | in3 +A,B | s6 B",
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
  assert.equal(script(small, bringBackCharacter(small, removed, "V"))[0], "in +A,V | s1 A | s2 V | s3 A&V | sits *V | out -V | s4 V | waves *V");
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
      const without = (heir: string | null) => onStageAtSpeeches(play, makeCut(), (other) => (other === id ? heir : other), (speakers) => heir !== null || speakers.join() !== id);
      assert.deepEqual(onStageAtSpeeches(play, removed), without(null), where);
      assert.deepEqual(saved(bringBackCharacter(play, removed, id)), makeCut(), where);
      const isGroup = Object.values(removed.removals![0].changes).some(({ from, to }) => to.some((other) => !from.includes(other))); // members are listed by name now
      if (!isGroup) assert.deepEqual(notAsPrinted(play, bringBackCharacter(play, { ...removed, removals: undefined }, id)), [], `${where}, cut by hand`);

      // Groups are in capitals (#BOYS_Wiv), and their members move with them: as an heir, "The Boys" bring all boys on
      const heirs = speaking.filter((c) => c.id !== id && /^#[A-Z][a-z]/.test(c.id));
      const heir = heirs[(p + i) % heirs.length].id;
      const replaced = removeCharacter(play, makeCut(), id, heir);
      assert.ok(isGone(play, replaced, id), where);
      assert.equal(speechCount(play, replaced), speechCount(play, makeCut()), `${where}: every speech is still said`);
      assert.deepEqual(onStageAtSpeeches(play, replaced), without(heir), `${where} played by ${heir}`);
      assert.deepEqual(saved(bringBackCharacter(play, replaced, id)), makeCut(), `${where} after ${heir}`);
    }
  }
});

test("in every play, two removals in one scene can be taken back one by one", { skip: skipWithoutTexts }, async () => {
  for (const [p, { id: playId }] of PLAYS.entries()) {
    const play = await loadPlay(playId);
    const speakersOf = (scene: Play["acts"][number]["scenes"][number]) => [...new Set(scene.units.flatMap((u) => (u.type === "speech" ? [u.characterId] : [])))];
    const scenes = play.acts.flatMap((act) => act.scenes).map(speakersOf).filter((speakers) => speakers.length > 3);
    const [a, b, c] = scenes[(p * 7) % scenes.length];
    const steps = ([[[a, c], [b, c]], [[a, b], [b, c]], [[b, null], [a, b]]] as Array<Array<[string, string | null]>>)[p % 3];
    const remove = (some: typeof steps) => some.reduce((cut, [id, heirId]) => removeCharacter(play, cut, id, heirId), makeCut());
    for (const [i, [id]] of steps.entries()) {
      const one = bringBackCharacter(play, remove(steps), id);
      assert.deepEqual(saved(one), saved(remove([steps[1 - i]])), `${playId}: ${id} back, after ${JSON.stringify(steps)}`);
      assert.deepEqual(saved(bringBackCharacter(play, one, steps[1 - i][0])), makeCut(), `${playId}: both back, ${id} first`);
    }
  }
});

/** Without fields that are undefined */
const saved = (cut: Cut): Cut => JSON.parse(JSON.stringify(cut));

/** The speeches and directions of a cut that differ from the play. The order of the names in a list means nothing. */
function notAsPrinted(play: Play, cut: Cut): string[] {
  const units = (of: Cut) => script(play, of).join(" | ").split(" | ").map((unit) => unit.split(/([ ,&])/).sort().join(""));
  const printed = new Set(units(makeCut()));
  return units(cut).filter((unit) => !printed.delete(unit)).concat([...printed]);
}

const speechCount = (play: Play, cut: Cut) =>
  play.acts.flatMap((act) => act.scenes).flatMap((s) => resolveScene(s, cut, play.castList)).filter((r) => isResolvedSpeech(r) && r.status === "kept").length;

/** Who is on stage at each speech, by its id. `nameNow`: whom to count each one as. "Some of the Lords" are nobody in particular. */
function onStageAtSpeeches(play: Play, cut: Cut, nameNow: (id: string) => string | null = (id) => id, isAsked = (speakers: string[]) => speakers.length > 0) {
  return Object.fromEntries(play.acts.flatMap((act) => act.scenes).flatMap((scene) => {
    const resolved = resolveScene(scene, cut, play.castList);
    const stage = new StageTracker(resolved);
    return resolved.flatMap((r) => {
      stage.step(r);
      if (!isResolvedSpeech(r) || r.status === "cut" || !isAsked(r.speakers)) return [];
      return [[r.unit.id, [...new Set([...stage.onStage].filter((id) => !isSomeOf(id) || play.castList.some((c) => c.id === id)).map(nameNow))].filter(Boolean).sort().join()]];
    });
  }));
}
