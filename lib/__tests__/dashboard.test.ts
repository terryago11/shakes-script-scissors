import assert from "node:assert/strict";
import test from "node:test";
import type { Play, StageDirection } from "@/types/play";
import type { Cut, Project } from "@/types/project";
import { Children, cloneElement, createElement, isValidElement, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import DashboardMatrix from "@/components/Dashboard/DashboardMatrix";
import IntegrityChecks from "@/components/Dashboard/IntegrityChecks";
import NameDiagnostics from "@/components/Dashboard/NameDiagnostics";
import PauseRow from "@/components/Dashboard/PauseRow";
import PresenceChart from "@/components/Dashboard/PresenceChart";
import PropsTab from "@/components/Dashboard/PropsTab";
import RehearsalGroupings from "@/components/Dashboard/RehearsalGroupings";
import { buildActorSceneMatrix } from "@/components/Dashboard/SceneDashboard";
import SplitDialog from "@/components/Dashboard/SplitDialog";
import LineCountPanel from "@/components/LineCounts/LineCountPanel";
import MissingDirections from "@/components/MissingDirections";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { charactersToCast } from "@/lib/cuts/CastingUtils";
import { characterParts, whatBecameOf } from "@/lib/cuts/characterPart";
import { expandScene } from "@/lib/cuts/expandUtils";
import { nameReferences } from "@/lib/cuts/nameReferences";
import { scanProps } from "@/lib/cuts/PropsEngine";
import { buildRehearsalBlocks, buildSubScenes, peopleNeeded, type SubScene } from "@/lib/cuts/rehearsalBlocks";
import { addSceneSplit, buildSceneEntries, findUnitAtLine, removeSceneSplit } from "@/lib/cuts/SceneSubdivisionUtils";
import { buildSceneView, type ScriptSpeech } from "@/lib/cuts/scriptView";
import { computeOnStageByScene, computeStageTime, findMissingDirections } from "@/lib/cuts/StageTimeEngine";
import { ProjectProvider } from "@/lib/project/ProjectStore";
import { MetricProvider, type Metric } from "@/lib/ui/MetricContext";
import { loadPlay, makeCut, makeDirection, makePlay, makeSpeech, skipWithoutTexts } from "./helpers";

const settings = { wordsPerMinute: 100 };
const isClose = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ${expected}`);

/** One scene: A and B come on, speak in turn; B sleeps through what C says. */
const play = makePlay([[[
  makeDirection("in", "entrance", ["A", "B"]),
  makeSpeech("s1", "A", 100),
  makeSpeech("s2", "B", 100),
  makeDirection("out", "exit", ["A"]),
  makeDirection("in2", "entrance", ["C", "D"]),
  makeSpeech("s3", "C", 100),
  makeSpeech("s4", "D", 100),
]], [[makeDirection("in3", "entrance", ["A"]), makeSpeech("s5", "A", 100)]]]);
const scene = play.acts[0].scenes[0];
const units = (cut: Cut) => expandScene(scene.units, cut, play.castList);
const divide = (cut: Cut, id: string, afterUnitId: string) => addSceneSplit(cut, "1.1", units(cut), { id, afterUnitId });
const partUnits = (cut: Cut) => buildSceneEntries(scene, cut, play).map((part) => part.units.filter((u) => u.type === "speech").map((u) => u.id));

test("a scene divided at a later place first reads the same as one divided in order", () => {
  const cut = divide(divide(makeCut(), "late", "s3"), "early", "s1");
  assert.deepEqual(partUnits(cut), [["s1"], ["s2", "s3"], ["s4"]]);
  assert.deepEqual(buildSceneEntries(scene, cut, play).map((p) => p.splitId), [undefined, "early", "late"]);
  assert.equal(divide(cut, "again", "s1"), cut, "dividing twice in one place changes nothing");
});

const interval = { name: "Interval", minutes: 15 };
/** The last speech before each pause inside the scene. */
const pausesBySpeech = (cut: Cut) => buildSceneEntries(scene, cut, play)
  .filter((part) => part.pause)
  .map((part) => part.units.filter((u) => u.type === "speech").at(-1)!.id);

test("a pause stays where it is when a scene is divided further or joined up", () => {
  const once = divide(makeCut({ pauses: { "after:1.1": interval, "after:2.1": interval } }), "late", "s3");
  const paused = { ...once, pauses: { ...once.pauses, "after:1.1:p0": interval } };
  isClose(computeStageTime(play, paused, settings).pauseMinutes, 45);

  const twice = divide(paused, "early", "s1");
  assert.deepEqual(pausesBySpeech(twice), ["s3"]);
  isClose(computeStageTime(play, twice, settings).pauseMinutes, 45);

  assert.deepEqual(removeSceneSplit(twice, "1.1", units(twice), "early"), paused);
  const joined = removeSceneSplit(removeSceneSplit(twice, "1.1", units(twice), "late"), "1.1", units(twice), "early");
  assert.deepEqual(joined.pauses, { "after:1.1": interval, "after:2.1": interval }, "only the pause at a removed division goes");
  assert.equal(joined.sceneSubdivisions, undefined);
});

test("a pause belongs to its division, also where an older project saved the divisions in another order", () => {
  const saved = makeCut({
    sceneSubdivisions: { "1.1": [{ id: "late", afterUnitId: "s3" }, { id: "early", afterUnitId: "s1" }] },
    pauses: { "after:1.1:p0": interval },
  });
  assert.deepEqual(pausesBySpeech(saved), ["s3"]);
  assert.deepEqual(buildSceneEntries(scene, saved, play).map((part) => part.pauseAfter), ["1.1:p1", "1.1:p0", "1.1"]);
  assert.deepEqual(pausesBySpeech(divide(saved, "middle", "s2")), ["s3"]);
  assert.deepEqual(pausesBySpeech(removeSceneSplit(saved, "1.1", units(saved), "early")), ["s3"]);
  assert.deepEqual(pausesBySpeech(removeSceneSplit(saved, "1.1", units(saved), "late")), []);
});

test("an actor is listed for the scenes they are in after the cuts, also without a line", () => {
  const actors = ["Ann", "Bob"].map((name) => ({ id: name, name, color: "#3b82f6" }));
  const assignments = [{ characterId: "A", actorId: "Ann" }, { characterId: "B", actorId: "Bob" }];
  const scenesOf = (cut: Cut) => {
    const parts = play.acts.flatMap((act) => act.scenes.flatMap((s) => buildSceneEntries(s, cut, play)));
    const { lineCounts } = computeCuts(play, cut, assignments, actors);
    const matrix = buildActorSceneMatrix(lineCounts.byUnit, parts, computeStageTime(play, cut, settings), findMissingDirections(play, cut), actors, assignments,
      new Map(play.acts.flatMap((act) => act.scenes.map((s) => [s.id, buildSubScenes(s, cut, 100, play.castList, "none")[0]?.charSet ?? new Set()]))));
    return Object.fromEntries([...matrix].map(([actorId, scenes]) => [actorId, [...scenes].map(([id, { lines, minutes }]) => [id, lines, minutes])]));
  };
  assert.deepEqual(scenesOf(makeCut()), { Ann: [["1.1", 1, 2], ["2.1", 1, 1]], Bob: [["1.1", 1, 4]] });
  assert.deepEqual(scenesOf(divide(makeCut({ cutMap: { s2: "cut", s5: "cut" } }), "split", "s3")), { Ann: [["1.1", 1, 1]], Bob: [["1.1", 0, 3]] });
  assert.deepEqual(scenesOf(makeCut({ cutMap: { s2: "cut" }, stageDirectionEdits: { in: ["A"] } })).Bob, [], "out of the directions and without a line");
  assert.deepEqual(scenesOf(makeCut({ cutMap: { s1: "cut", s2: "cut", s5: "cut" } })).Ann, [["1.1", 0, 0]], "comes on, but nobody speaks before the exit");
});

test("scene times add up to the running time, with dances and divided scenes", () => {
  const jig: StageDirection = { ...makeDirection("jig", "business"), isDance: true };
  const cut = divide(makeCut({
    cutMap: { s2: "cut" }, stageDurations: { jig: 10 }, pauses: { "after:1.1": { name: "Interval", minutes: 20 } },
    insertedSDs: { jig: { ...jig, afterUnitId: "s4", stageType: "business" } },
  }), "split", "s2");
  const time = computeStageTime(play, cut, settings);
  isClose(time.byScene["1.1"].minutes, 13);
  isClose(time.byScene["1.1"].originalMinutes, 4);
  isClose(time.byScene["1.1:p0"].minutes, 1);
  isClose(time.byScene["1.1:p1"].minutes, 12);
  isClose(time.byScene["1.1"].minutes + time.byScene["2.1"].minutes + time.pauseMinutes, time.totalMinutes);
  assert.equal(computeOnStageByScene(play, cut).get("1.1")!.size, 4, "the panel still knows the scene when it is divided");
});

test("missing entrances and exits are reported for each scene, although the time is assumed", () => {
  const forgotten = makePlay([[
    [makeDirection("in", "entrance", ["A", "B"]), makeSpeech("s1", "A", 5), makeDirection("out", "exit", ["A", "B"])],
    [makeSpeech("s2", "A", 5), makeSpeech("s3", "B", 5), makeDirection("in2", "entrance", ["B"]), makeSpeech("s4", "B", 5), makeDirection("out2", "exit", ["A"])],
  ]]);
  const missing = (cut = {}) => [...findMissingDirections(forgotten, makeCut(cut))].map(([id, kinds]) => `${id} ${Object.entries(kinds).map(([kind, ids]) => ids.length > 0 ? `${kind} ${ids}` : []).flat().join(", ")}`);
  assert.deepEqual(missing(), ["1.2 entrance A, exit B, offStage B"], "B speaks before coming on, and leaves the first scene but not the second");
  assert.deepEqual(missing({ sceneSubdivisions: { "1.2": [{ id: "x", afterUnitId: "s2" }] } }), ["1.2 entrance A, exit B, offStage B"]);
  const settled = { stageDirectionEdits: { in2: ["A", "B"], out2: ["A", "B"] }, deliveryNoteEdits: { s2: "[within]", s3: "[Within, calling]" } };
  assert.deepEqual(missing(settled), [], "the director has added them");
  assert.deepEqual(missing({ cutMap: { out: "cut" } }), ["1.1 exit A,B", "1.2 entrance A, exit B, offStage B"], "a cut exit is a missing one");
  assert.deepEqual(missing({ cutMap: { s2: "cut", s3: "cut", in2: "cut", s4: "cut", out2: "cut" } }), []);
});

test("rehearsal parts call everyone on stage or speaking, and nobody who was cut", () => {
  const called = (cut: Cut, divideAt?: "splits" | "none") => buildSubScenes(scene, cut, 100, play.castList, divideAt).map((s) => [...s.charSet].sort().join(""));
  assert.deepEqual(called(makeCut()), ["AB", "BCD"]);
  assert.deepEqual(called(divide(makeCut(), "x", "s2"), "splits"), ["AB", "BCD"], "B stays on, asleep");
  assert.deepEqual(called(divide(makeCut(), "x", "s3"), "none"), ["ABCD"]);
  assert.deepEqual(called(makeCut({ cutMap: { s4: "cut" }, stageDirectionEdits: { in2: ["C"] } })), ["ABC"], "D has nothing left");
  assert.deepEqual(called(makeCut({ insertions: { n: { id: "n", afterUnitId: "s4", characterId: "E", lines: [{ id: "l", text: "hey" }] } } })), ["ABE", "BCDE"], "E has no entrance");
  const half = makeCut({ speechSplits: { s1: { splitAtLineIndex: 0, splitAtWordOffset: 50, newCharacterId: "F" } } });
  assert.deepEqual(called(half), ["ABF", "BCDF"]);
});

test("suggested divisions never fall inside a speech", { skip: skipWithoutTexts }, async () => {
  const pericles = await loadPlay("Per");
  let suggested = 0;
  for (const s of pericles.acts.flatMap((a) => a.scenes)) {
    const all = expandScene(s.units, makeCut(), pericles.castList);
    for (const { splitAfterUnitId } of buildSubScenes(s, makeCut(), 135, pericles.castList)) {
      if (!splitAfterUnitId) continue;
      suggested++;
      const at = all.findIndex((u) => u.id === splitAfterUnitId);
      const next = all.slice(at + 1).find((u) => u.type === "speech")!;
      assert.doesNotMatch(next.id, /:sn\d+$/, `${s.id} after ${splitAfterUnitId}`);
    }
  }
  assert.ok(suggested > 0);
});

test("a block of several scenes stays within the longest rehearsal", () => {
  const sub = (sceneId: string, minutes: number): SubScene =>
    ({ id: sceneId, sceneId, partIdx: 0, totalParts: 1, charSet: new Set(["A"]), minutes });
  const lengths = (minutes: number[]) => buildRehearsalBlocks(minutes.map((m, i) => sub(`${i}`, m)), { minMinutes: 5, maxMinutes: 30 })
    .map((b) => b.subScenes.map((s) => s.minutes));
  assert.deepEqual(lengths([15, 22]), []);
  assert.deepEqual(lengths([25, 10, 15, 4, 40, 3, 3]), [[10, 15, 4], [3, 3]]);
});

test("a line number means the line the script shows it beside", () => {
  const cut = makeCut({
    speechSplits: { s1: { splitAtLineIndex: 0, splitAtWordOffset: 20 } },
    insertions: { n: { id: "n", afterUnitId: "s1:s2", characterId: "B", lines: [{ id: "l", text: "new" }] } },
  });
  const view = buildSceneView(scene, cut, play.castList);
  const numberOf = (id: string) => view.find((i): i is ScriptSpeech => i.id === id)!.lines[0].originalNumber!;
  assert.equal(findUnitAtLine(view, 1), "s1:s2", "both halves of a printed line are line 1");
  for (const id of ["s2", "s3", "s4"]) assert.equal(findUnitAtLine(view, numberOf(id)), id);
  assert.equal(findUnitAtLine(view, 5), null);
});

test("a character's remaining speeches follow reassignment and line-by-line cuts", () => {
  const cut = makeCut({
    cutMap: { in2: "cut", s4: "cut" }, speechReassignments: { s3: ["D"], s1: ["B"] }, lineCutMap: { "s2-l1": "cut" },
    stageDirectionEdits: { in: ["B"] },
  });
  const parts = characterParts(play, cut);
  assert.equal(parts.get("C")!.speeches, 0, "C gave the speech away");
  assert.equal(parts.get("C")!.directions.length, 0);
  assert.equal(parts.get("D")!.speeches, 1, "D lost one and was given another");
  assert.equal(parts.get("B")!.speeches, 1);
  assert.equal(parts.get("B")!.directions.length, 1);
  assert.equal(parts.get("A")!.speeches, 1);
  const lost = (id: string) => whatBecameOf(parts.get(id)!, (other) => other).join(", ");
  assert.equal(lost("C"), "1 speech given to D");
  assert.equal(lost("D"), "1 speech cut");
});

test("the props list follows the cut, added directions and the script's line numbers", () => {
  const armed = makePlay([[[
    { ...makeDirection("in", "entrance", ["A"]), text: "Enter A with a torch" },
    makeSpeech("s1", "A", "Good evening|Take this sword and go|Or bring the dagger"),
  ]]]);
  const found = (cut: Cut) => scanProps(armed, cut).map((r) => `${r.prop} ${r.approxLine}`).sort();
  assert.deepEqual(found(makeCut()), ["dagger 3", "sword 2", "torch 0"]);
  assert.deepEqual(found(makeCut({
    speechEdits: { s1: { unitId: "s1", ops: [{ type: "cut", lineId: "s1-l2", start: 0, end: 15 }] } },
    lineCutMap: { "s1-l3": "cut" }, sdTextEdits: { in: "Enter A with a lantern" },
    insertedSDs: { cup: { id: "cup", afterUnitId: "s1", text: "She lifts a goblet", characters: [], stageType: "business" } },
  })), ["goblet 3", "lantern 0"]);
});

test("a mark on the Props tab has the words around the one in the text, and the name of the place", () => {
  const props = makePlay([
    [[makeSpeech("i1", "A", "Good evening"), makeSpeech("i2", "A", "Will it please your honour drink this cup, sweet lord")]],
    [
      [{ ...makeDirection("in", "entrance", ["A"]), text: "Hautboys and torches. Enter A" }, makeSpeech("s1", "A", "I hold a scepter, and my scepter holds")],
      [makeSpeech("c1", "A", "Take staves")],
    ],
  ]);
  const [induction, second] = props.acts;
  induction.divType = "induction";
  second.scenes[1].sceneType = "chorus";
  assert.deepEqual(scanProps(props, makeCut()).map((r) => `${r.prop}: ${r.before}[${r.word}]${r.after}`), [
    "cup: …please your honour drink this [cup], sweet lord",
    "torch: Hautboys and [torches]. Enter A",
    "sceptre: I hold a [scepter], and my scepter holds",
    "staff: Take [staves]",
  ]);
  const cutAround = makeCut({ speechEdits: { i2: { unitId: "i2", ops: [
    { type: "cut", lineId: "i2-l1", start: 0, end: 26 }, { type: "cut", lineId: "i2-l1", start: 43, end: 53 },
  ] } } });
  const cup = scanProps(props, cutAround).find((r) => r.prop === "cup")!;
  assert.equal(`${cup.before}[${cup.word}]${cup.after}`, "drink this [cup],", "no … where the rest is cut");
  const marks = [...renderToStaticMarkup(createElement(PropsTab, { play: props, activeCut: makeCut() })).matchAll(/cursor-default [^>]*>([^<]*)</g)];
  assert.deepEqual(marks.map(([, label]) => label), ["Induction: ~l.2", "Act 2, scene 1: ~l.1", "Act 2, Chorus: ~l.1", "Act 2, scene 1: at the start"]);
});

test("Titania is called for the part she sleeps through", { skip: skipWithoutTexts }, async () => {
  const dream = await loadPlay("MND");
  const s = dream.acts[1].scenes[1];
  const all = expandScene(s.units, makeCut(), dream.castList);
  const lovers = all.findIndex((u) => u.type === "stage" && u.stageType === "entrance" && /Lysander/.test(u.text));
  const cut = addSceneSplit(makeCut(), s.id, all, { id: "x", afterUnitId: all[lovers - 1].id });
  const [, second] = buildSubScenes(s, cut, 135, dream.castList, "splits");
  assert.ok([...second.charSet].some((id) => /Titania/.test(id)));
});

/** The Rehearsal tab: the scenes of each actor, and the suggested blocks. `cast`: character → actor. */
function rehearsalTab(play: Play, cast: Record<string, string>, cut: Cut, props: Partial<ComponentProps<typeof RehearsalGroupings>> = {}): string[] {
  const scenes = play.acts.flatMap((act) => act.scenes);
  return renderToStaticMarkup(createElement(RehearsalGroupings, {
    play, activeCut: cut, wpm: 100, metric: "lines", minBlockMinutes: 1, maxBlockMinutes: 60,
    effectiveSceneOrder: scenes.map((s) => s.id),
    sceneEntries: scenes.flatMap((s) => buildSceneEntries(s, cut, play)),
    sceneById: new Map(scenes.map((s) => [s.id, s])),
    sceneActMap: new Map(play.acts.flatMap((act) => act.scenes.map((s) => [s.id, act]))),
    actors: [...new Set(Object.values(cast))].map((id) => ({ id, name: `Actor ${id}`, color: "#3b82f6" })),
    assignments: Object.entries(cast).map(([characterId, actorId]) => ({ characterId, actorId })),
    actorSceneMatrix: new Map(),
    lineCounts: computeCuts(play, cut, [], []).lineCounts,
    choices: { groupBy: "character", divideAt: "entrances" }, onChoose: () => {},
    ...props,
  })).split("Suggested Rehearsal Blocks");
}

/** Each block, and what is in none, as plain text */
const cardsOf = (blocks: string) => blocks.split(/<div class="[^"]*rounded-lg p-4[^"]*">/).slice(1)
  .map((card) => card.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());

test("a rehearsal block shows whose part is not cast, and is not the full company then", () => {
  // Attendants come on and never speak, so the Casting page has no card for them
  const small = makePlay([[[makeDirection("in", "entrance", ["A", "B", "Attendants"]), makeSpeech("s1", "A", 100), makeSpeech("s2", "B", 100)]],
    [[makeDirection("in2", "entrance", ["A"]), makeSpeech("s3", "A", 100)]]]);
  const blocksWith = (cast: Record<string, string>, cut = makeCut()) => rehearsalTab(small, cast, cut)[1];
  assert.match(blocksWith({ A: "1", B: "2" }), /★<\/span> Full company/);
  assert.doesNotMatch(blocksWith({ A: "1", B: "2" }), /Not cast/);
  const half = blocksWith({ A: "1" });
  assert.match(half, /<span>Not cast<\/span><span[^>]*>B<\/span>/);
  assert.match(half, /Block 1/);
  assert.doesNotMatch(half, /Full company/);
  assert.match(blocksWith({}), /Not cast<\/span><span[^>]*>A \/ B</);
  assert.match(blocksWith({ A: "1" }, makeCut({ markedForRemoval: ["B"] })), /★<\/span> Full company/);
});

test("the full company is everyone who still has something to play", () => {
  const enter = makeDirection("in", "entrance", ["A", "B"]);
  const trio = makePlay([[[enter, makeSpeech("s1", "A", 100), makeSpeech("s2", "B", 100)]],
    [[{ ...enter, id: "in2" }, makeSpeech("s3", "A", 100)]], [[makeSpeech("s4", "C", 100)]]]);
  const first = (cast: Record<string, string>, cut: Cut) => cardsOf(rehearsalTab(trio, cast, cut, { actors })[1])[0];
  const actors = ["1", "2", "3"].map((id) => ({ id, name: `Actor ${id}`, color: "#3b82f6" }));
  assert.match(first({ A: "1", B: "2", C: "3" }, makeCut()), /^Block 1 3 min/);
  assert.match(first({ A: "1", B: "2", C: "3" }, makeCut({ cutMap: { s4: "cut" } })), /^★ Full company 3 min/);
  assert.match(first({ A: "1", B: "2" }, makeCut()), /^Block 1 3 min/, "C may still go to Actor 3");
});

test("the Rehearsal tab says when nobody has a part yet", () => {
  const actors = [{ id: "1", name: "Ann", color: "#3b82f6" }];
  assert.match(rehearsalTab(play, {}, makeCut(), { actors })[0], /Nobody has a part yet/);
});

test("what is in no block is listed below them, with whoever it needs", () => {
  const cards = cardsOf(rehearsalTab(play, { A: "1" }, makeCut(), { minBlockMinutes: 30 })[1]);
  assert.equal(cards.length, 1);
  assert.match(cards[0], /^In no block .* 5 min 2 scenes · 3 parts Act 1 Scene 1 \(Part A\) 2 min Actor 1 A Not cast B Act 1 Scene 1 \(Part B\) 2 min After line 2: in2 entrance Not cast C \/ D \/ B Act 2 Scene 1 1 min Actor 1 A$/);
});

test("no scene of a play is missing on the Rehearsal tab", { skip: skipWithoutTexts }, async () => {
  for (const id of ["MND", "Mac", "JC"]) {
    const real = await loadPlay(id);
    const rows = (divideAt: "entrances" | "splits") => cardsOf(rehearsalTab(real, {}, makeCut(), { wpm: 135, choices: { groupBy: "character", divideAt } })[1])
      .flatMap((card) => real.acts.flatMap((act) => act.scenes.flatMap((s) => card.split(`${act.title} ${s.title} `).slice(1).map(() => s.id))));
    const scenes = real.acts.flatMap((act) => act.scenes.map((s) => s.id));
    assert.deepEqual(rows("splits").sort(), [...scenes].sort());
    assert.deepEqual([...new Set(rows("entrances"))].sort(), [...scenes].sort());
  }
});

test("a big scene is a block of its own, or one for each part that the director made", () => {
  const big = makePlay([[[makeDirection("in", "entrance", ["A", "B"]), makeSpeech("s1", "A", 700), makeSpeech("s2", "B", 100),
    makeDirection("in2", "entrance", ["C", "D"]), makeSpeech("s3", "C", 400), makeSpeech("s4", "D", 100)]], [[makeSpeech("s5", "A", 100)]]]);
  const cards = (cut: Cut, divideAt: "entrances" | "splits") =>
    cardsOf(rehearsalTab(big, {}, cut, { maxBlockMinutes: 10, choices: { groupBy: "character", divideAt } })[1]);
  const divided = addSceneSplit(makeCut(), "1.1", big.acts[0].scenes[0].units, { id: "x", afterUnitId: "s2" });
  for (const [cut, divideAt] of [[makeCut(), "splits"], [divided, "entrances"]] as const) {
    const [whole, ...rest] = cards(cut, divideAt);
    assert.match(whole, /^Block 1 Longer than your longest block\. .* 13 min 1 scene .* Act 1 Scene 1 13 min$/);
    assert.equal(rest.length, 1);
    assert.match(rest[0], /^In no block .* 1 min 1 scene Act 2/);
  }
  const [partA, partB] = cards(divided, "splits");
  assert.match(partA, /^Block 1 8 min 1 scene Not cast A \/ B Act 1 Scene 1 \(Part A\) 8 min$/);
  assert.match(partB, /^Block 2 5 min 1 scene .* Act 1 Scene 1 \(Part B\) 5 min After line 2: in2 entrance$/);
  const advice = (parts: number) => {
    const long = makePlay([[["s1", "s2", "s3"].map((id) => makeSpeech(id, "A", 1500))]]);
    const cut = makeCut({ sceneSubdivisions: { "1.1": ["s1", "s2"].slice(0, parts - 1).map((afterUnitId) => ({ id: afterUnitId, afterUnitId })) } });
    return cardsOf(rehearsalTab(long, {}, cut, { maxBlockMinutes: 10, choices: { groupBy: "character", divideAt: "splits" } })[1])
      .filter((card) => card.includes("You can divide a scene")).length;
  };
  assert.deepEqual([advice(2), advice(3)], [2, 0], "three parts are the most");
});

test("the choice between the app's division and whole scenes is always there, and becomes the director's parts", () => {
  const choicesWith = (cut: Cut) => rehearsalTab(play, {}, cut)[1].replace(/<[^>]*>/g, "|").match(/Divided at entrances\|+([^|]+)/)?.[1];
  assert.equal(choicesWith(makeCut()), "Whole scenes");
  assert.equal(choicesWith(divide(makeCut(), "x", "s2")), "Your parts");
});

test("a part of a scene is no shorter than a minute, and says where it begins", () => {
  const busy = makePlay([[[
    makeDirection("in", "entrance", ["A", "B"]), makeSpeech("s1", "A", 50),
    makeDirection("in2", "entrance", ["C", "D"]), makeSpeech("s2", "C", "One line|Another"), makeSpeech("s3", "D", 100),
    makeDirection("in3", "entrance", ["E", "F"]), makeSpeech("s4", "E", 100),
    makeDirection("in4", "entrance", ["G", "H"]), makeSpeech("s5", "G", 50),
  ]]]);
  const parts = (cut: Cut, divideAt?: "splits") =>
    buildSubScenes(busy.acts[0].scenes[0], cut, 100, busy.castList, divideAt).map(({ minutes, begins }) => [minutes.toFixed(2), begins]);
  assert.deepEqual(parts(makeCut()), [["1.53", undefined], ["1.50", "After line 4: in3 entrance"]]);
  const added = { x: { id: "x", afterUnitId: "s1", characterId: "A", lines: [{ id: "x1", text: "New" }] } };
  assert.equal(parts(makeCut({ insertions: added }))[1][1], "After line 4: in3 entrance", "the number that the script shows");
  assert.deepEqual(parts(makeCut({ cutMap: { s2: "cut" }, sdTextEdits: { in3: "Enter Eve." } })), [["1.50", undefined], ["1.50", "After line 4: Enter Eve."]]);
  const divided = makeCut({ cutMap: { in2: "cut" }, sceneSubdivisions: { "1.1": [{ id: "x", afterUnitId: "s1" }] } });
  assert.deepEqual(parts(divided, "splits")[1], ["2.53", "After line 1: “One line”"]);
});

test("a part that is not cast counts as one more person, and a silent group as nobody", () => {
  const needed = (cast: Record<string, string>) =>
    [...peopleNeeded(new Set(["A", "B", "C", "Attendants"]), new Map(Object.entries(cast)), new Set(["A", "B", "C"]))].sort();
  assert.deepEqual(needed({ A: "1", B: "1", C: "2" }), ["1", "2"]);
  assert.deepEqual(needed({ A: "1", B: "1" }), ["1", "C"]);
  assert.deepEqual(needed({}), ["A", "B", "C"]);
});

test("whoever has something to say needs an actor, unless they are cut or marked", () => {
  const toCast = (cut: Cut) => [...charactersToCast(play, cut, computeCuts(play, cut, [], []).lineCounts.byCharacter)].sort().join("");
  assert.equal(toCast(makeCut()), "ABCD");
  assert.equal(toCast(makeCut({ markedForRemoval: ["B"] })), "ACD");
  assert.equal(toCast(makeCut({ markedForRemoval: ["__nobody__"] })), "ABCD");
  assert.equal(toCast(makeCut({ cutMap: { s3: "cut" } })), "ABCD", "C still comes on");
  assert.equal(toCast(makeCut({ cutMap: { s3: "cut" }, stageDirectionEdits: { in2: ["D"] } })), "ABD");
  const silent = makePlay([[[makeDirection("in", "entrance", ["A", "Lord"]), makeSpeech("s1", "A", 10), makeSpeech("s2", "A", 10)]]]);
  const inSilent = (cut: Cut) => [...charactersToCast(silent, cut, computeCuts(silent, cut, [], []).lineCounts.byCharacter)];
  assert.deepEqual(inSilent(makeCut()), ["A"]);
  assert.deepEqual(inSilent(makeCut({ speechReassignments: { s2: ["Lord"] } })), ["A", "Lord"], "who is given a speech needs an actor too");
});

test("Integrity counts every direction that names a flagged character, and opens at the one the link is about", () => {
  const cut = makeCut({
    cutMap: { s1: "cut", s5: "cut" }, markedForRemoval: ["A"],
    insertedSDs: { sits: { id: "sits", afterUnitId: "s2", text: "A sits.", characters: ["A"], stageType: "business" } },
  });
  const render = (openCharacter?: string, gone: string[] = [], activeCut = cut) => renderToStaticMarkup(createElement(IntegrityChecks, {
    play, activeCut, openCharacter, projectId: "p", gone: new Set(gone), missingDirections: new Map(), lines: computeCuts(play, cut, [], []).lineCounts.byCharacter,
    stageTime: computeStageTime(play, cut, settings), onToggleMarkedForRemoval: () => {},
  }));
  assert.doesNotMatch(render(), /remaining/);
  const open = render("A");
  assert.match(open, /0 speeches remaining/);
  assert.match(open, /4 stage directions remaining/); // on, off, on again in Act 2, and sits
  assert.match(open, /“A sits\.”/);
  assert.match(open, /href="\/projects\/p\?character=A"[^>]*>Show in script/);
  assert.doesNotMatch(open, /Fully cut/);
  // "A sits." is no entrance and no exit, so the card says "fully cut", and so does Integrity
  assert.match(render("A", ["A"]), /Fully cut.*4 stage directions remaining/);
  // A speech without words, such as Marina's song, is still in the script when all her words are cut
  const offStage = makeCut({ markedForRemoval: ["A"], stageDirectionEdits: { in: ["B"], out: [], in3: [] } });
  assert.match(render("A", ["A"], offStage), /Fully cut.*2 speeches remaining/);
});

test("Integrity says where small parts are, and first which of them the director has cut down", () => {
  const long = makeSpeech("s1", "A", Array(12).fill("one two").join("|"));
  const small = makePlay([
    [[makeDirection("in", "entrance", ["B", "C"]), makeSpeech("s0", "B", 5)]],
    [[makeDirection("in2", "entrance", ["A", "B", "C"]), long, makeSpeech("s2", "B", 5)]],
  ]);
  const read = (cut: Cut) => {
    // The page with its first section open
    function Open() {
      const page = IntegrityChecks({
        play: small, activeCut: cut, projectId: "p", gone: new Set(), missingDirections: new Map(), onToggleMarkedForRemoval: () => {},
        stageTime: computeStageTime(small, cut, settings), lines: computeCuts(small, cut, [], []).lineCounts.byCharacter,
      }) as ReactElement<{ children: ReactNode }>;
      return cloneElement(Children.toArray(page.props.children)[0] as ReactElement<{ startOpen: boolean }>, { startOpen: true });
    }
    const text = renderToStaticMarkup(createElement(Open)).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
    return text.split("⚠ ").slice(1).map((entry) => entry.split(" Small parts")[0].trim());
  };
  assert.deepEqual(read(makeCut()), ["C · Act 1, scene 1; Act 2, scene 1", "B · Act 1, scene 1; Act 2, scene 1 2 lines"]);
  const lineCutMap = Object.fromEntries(long.lines.slice(3).map((line) => [line.id, "cut" as const]));
  assert.deepEqual(read(makeCut({ lineCutMap })).slice(1), ["A · Act 2, scene 1 3 of 12 lines", "B · Act 1, scene 1; Act 2, scene 1 2 lines"]);
});

test("names with a comma can be told apart in the list of missing directions", () => {
  const missing = new Map([["1.1", { entrance: ["A", "B"], exit: [], offStage: [] }]]);
  const html = renderToStaticMarkup(createElement(MissingDirections, { play, missing, characterAliases: { A: "Thomas, Duke of Exeter" } }));
  assert.match(html, /Thomas, Duke of Exeter; B</);
});

test("Name Diagnostics gives nobody the name of another, and finds directions inside a line", { skip: skipWithoutTexts }, async () => {
  /** The words by which directions mean a character, and where they are */
  const wordsFor = async (playId: string, characterId: string) => {
    const [table] = Children.toArray(NameDiagnostics({ play: await loadPlay(playId) }).props.children);
    const row = renderToStaticMarkup(table as ReactElement).split("<tr").find((html) => html.includes(`>${characterId}<`))!;
    return { words: /<summary[^>]*>(.*?)<\/summary>/.exec(row)?.[1], text: row.replace(/<[^>]*>/g, " ") };
  };
  const cornelius = await wordsFor("Ham", "#Cornelius_Ham");
  assert.equal(cornelius.words, "Cornelius, Others, Them");
  assert.match(cornelius.text, /VOLTEMAND/, "the only heading over his speech is still in its own column");
  assert.equal((await wordsFor("Ham", "#Horatio_Ham")).words, "Horatio, All, He, Others, They");
  assert.equal((await wordsFor("Ado", "#LeonatosBrother_Ado")).words, "Brother, All, They");
  assert.equal((await wordsFor("Mac", "#SERVANTS.X.1_Mac")).words, "Servant");
  assert.equal((await wordsFor("Wiv", "#BOYS.0.1_Wiv")).words, undefined, "a dash, and not the first word of a direction");
  assert.match((await wordsFor("1H4", "#Vintner_1H4")).text, /Vintner: +ACT 2, Scene 4 ~l\.82 · ACT 2, Scene 4 ~l\.8\d/);
});

test("a pronoun in a direction is said of a character only where it can be nobody else", () => {
  const place = { actTitle: "ACT 1", sceneTitle: "Scene 1", approxLine: 0 };
  const said = (...directions: Array<[text: string, named: number]>) =>
    nameReferences("#Pandarus_Tro", "Pandarus", undefined, directions.map(([text, named]) => ({ ...place, text, named }))).map((r) => r.token);
  assert.deepEqual(said(["Pandarus and Cressida enter, he leading her", 2]), ["Pandarus"]);
  assert.deepEqual(said(["He exits.", 1]), ["He"]);
  assert.deepEqual(said(["They exit.", 2]), ["They"]);
  assert.deepEqual(said(["They exit.", 1]), ["They"], "a group is one character");
  // Nobody in the cast list, and "his" may be said of Iden: a dash, not Iden's name
  assert.deepEqual(nameReferences("#SERVANTS.SUFFOLK_2H6", "Suffolk's Servants", undefined, [{ ...place, text: "Enter Servant.", named: 1 }]).map((r) => r.token), ["Servant"]);
  assert.deepEqual(nameReferences("#SERVANTS.IDEN_2H6", "Iden's Servants", undefined, [{ ...place, text: "Enter Iden and his men.", named: 2 }]), []);
});

/** The counts panel with Time chosen */
function timePanel(play: Play, cut: Cut, props: Partial<ComponentProps<typeof LineCountPanel>> = {}): string {
  function InTime({ children }: { children?: ReactNode }) {
    const provider = MetricProvider({ children }) as ReactElement<{ value: object }>;
    return cloneElement(provider, { value: { ...provider.props.value, metric: "time" } });
  }
  const { actors = [], assignments = [] } = props;
  const panel = createElement(LineCountPanel, {
    play, lineCounts: computeCuts(play, cut, assignments, actors).lineCounts, stageTime: computeStageTime(play, cut, settings), settings,
    actors, assignments, gone: new Set<string>(), filter: null, onFilterCharacter: () => {}, onFilterActor: () => {}, isFocused: false, ...props,
  });
  return renderToStaticMarkup(createElement(InTime, null, panel));
}

test("everyone in the counts panel can be clicked, and who is no longer in the draft is crossed out", () => {
  const actors = [{ id: "a", name: "Ann", color: "" }];
  const html = timePanel(play, makeCut(), { actors, assignments: [{ characterId: "A", actorId: "a" }, { characterId: "B", actorId: "a" }], gone: new Set(["B"]) });
  const rows = html.split("-mx-1 ").slice(1);
  assert.equal(rows.length, 5);
  assert.ok(rows.every((row) => row.includes("cursor-pointer")));
  assert.deepEqual([...html.matchAll(/<s [^>]*>([^<]*)</g)].map(([, name]) => name), ["B"]);
  assert.match(rows[0], /truncate">A<\/div>/, "nor is it a part of the actor");
});

test("a pause does not hide what was cut in the Time panel", () => {
  const total = (cut: Cut) => {
    const text = timePanel(play, cut).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
    return text.slice(text.indexOf("Running Time") + 13, text.indexOf("Click an actor")).trim();
  };
  // Five speeches of a minute each
  const pauses = (minutes: number) => ({ pauses: { "after:1.1": { name: "Interval", minutes } } });
  assert.equal(total(makeCut({ cutMap: { s4: "cut" } })), "4 min / 5 min −20% cut at 100 wpm");
  assert.equal(total(makeCut({ cutMap: { s4: "cut" }, ...pauses(10) })), "14 min / 5 min −20% cut incl. 10 min pauses at 100 wpm");
  assert.equal(total(makeCut(pauses(10))), "15 min incl. 10 min pauses at 100 wpm");
});

type Handled = ReactElement<Record<string, unknown> & { children?: ReactNode }>;

/** The first element that has this handler and these props */
function findElement(node: ReactNode, handler: string, props: object): Handled | undefined {
  for (const child of Children.toArray(node).filter((c) => isValidElement(c)) as Handled[]) {
    if (child.props[handler] && Object.entries(props).every(([name, value]) => child.props[name] === value)) return child;
    const inside = findElement(child.props.children, handler, props);
    if (inside) return inside;
  }
}

/** The HTML of a component with state of its own, after events: the handler, some props of its element, and the event */
function htmlAfter(render: () => ReactNode, ...events: Array<[handler: string, props: object, event?: object]>): string {
  function Page() {
    const page = render();
    const next = events.shift();
    if (next) (findElement(page, next[0], next[1])!.props[next[0]] as (event?: object) => void)(next[2]);
    return page;
  }
  return renderToStaticMarkup(createElement(ProjectProvider, null, createElement(Page)));
}

const entriesOf = (cut: Cut) => play.acts.flatMap((act) => act.scenes.flatMap((s) => buildSceneEntries(s, cut, play)));

test("the Matrix says so when a chosen character has nothing in the draft", () => {
  const cut = makeCut({ cutMap: { s2: "cut" } });
  const matrixOf = (name: string, metric: Metric) => {
    const html = htmlAfter(() => DashboardMatrix({
      project: {} as Project, activeCut: cut, actorGroups: [{ actor: null, charIds: ["A", "B"] }], nameOf: (id) => id,
      sceneEntries: entriesOf(cut), sceneActMap: new Map(play.acts.flatMap((act) => act.scenes.map((s) => [s.id, act]))),
      lineCounts: computeCuts(play, cut, [], []).lineCounts, stageTime: computeStageTime(play, cut, settings), missingDirections: new Map(), metric,
    }), ["onClick", { title: `Click to filter to scenes with ${name}` }]);
    return [html.match(/title="Click to filter columns/g)?.length ?? 0, html.match(/No [^<]* in this draft[^<]*/)?.[0]];
  };
  assert.deepEqual(matrixOf("A", "lines"), [2, undefined]);
  assert.deepEqual(matrixOf("B", "words"), [0, "No words for B in this draft. Choose Time to see the scenes where someone is on stage without speaking."]);
  assert.deepEqual(matrixOf("B", "time"), [1, undefined], "B still comes on");
});

test("the Presence chart has no row for whoever is no longer in the draft", () => {
  const rows = (gone: string[]) => [...renderToStaticMarkup(createElement(PresenceChart, {
    play, byUnit: computeCuts(play, makeCut(), [], []).lineCounts.byUnit, sceneEntries: entriesOf(makeCut()),
    actors: [], assignments: [], gone: new Set(gone), nameOf: (id) => id,
  })).matchAll(/title="Filter to (\w)"/g)].map(([, name]) => name).join("");
  assert.equal(rows([]), "ABCD");
  assert.equal(rows(["B"]), "ACD");
});

test("a click on a speech of two people in the Presence chart keeps the one already picked", () => {
  const cut = makeCut({ speechReassignments: { s2: ["A", "B"] } });
  const pickedAfter = (...titles: string[]) => {
    const html = htmlAfter(() => PresenceChart({
      play, byUnit: computeCuts(play, cut, [], []).lineCounts.byUnit, sceneEntries: entriesOf(cut), actors: [], assignments: [], gone: new Set(), nameOf: (id) => id,
    }), ...titles.map((title): [string, object] => ["onClick", { title }]));
    return [...html.matchAll(/font-weight:700" title="Filter to (\w)"/g)].map(([, name]) => name).join("");
  };
  const shared = "A & B · Act 1 · Scene 1 · 1 line";
  assert.equal(pickedAfter("Filter to A"), "A");
  assert.equal(pickedAfter("Filter to A", shared), "AB");
  assert.equal(pickedAfter("Filter to C", shared, shared), "C");
});

test("Enter divides the scene, but not after a line that it does not have", () => {
  const done: string[] = [];
  const dialog = () => SplitDialog({ play, scene, cut: makeCut(), onSplit: (id) => done.push(id), onClose: () => done.push("closed") });
  const type = (value: string): [string, object, object] => ["onChange", { id: "split-line" }, { target: { value } }];
  htmlAfter(dialog, type("2"), ["onSubmit", {}, { preventDefault() {} }]);
  assert.deepEqual(done, ["s2", "closed"]);
  // A form does not go by Enter while its button is disabled
  assert.match(htmlAfter(dialog, type("9")), /<button type="submit" disabled=""/);
});

test("the name suggested for a pause is marked, so that typing replaces it", () => {
  let marked = 0;
  htmlAfter(() => PauseRow({ afterSceneId: "1.1" }),
    ["onClick", { title: "Add intermission / pause after this scene" }], ["onFocus", { placeholder: "Pause name" }, { target: { select: () => marked++ } }]);
  assert.equal(marked, 1);
});
