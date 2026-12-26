import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CompareCastOptions from "@/components/CastingManager/CompareCastOptions";
import { firstScenes, namesakeScenes } from "@/lib/cuts/namesakes";
import { computeDoublingLimits, fullyCutCharacters, suggestMinimumCast, type DoublingLimit, type DoublingLimits, type SuggestOptions } from "@/lib/cuts/CastingUtils";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { computeQuickChanges } from "@/lib/cuts/QuickChangeEngine";
import { computePairwiseSharedMinutes, computeStageTime, getSharedMinutes } from "@/lib/cuts/StageTimeEngine";
import { followingOption, newActors, nextOrder, partsOf as partsOfThose, recast, sameOption } from "@/lib/project/castOptions";
import { importProjectFromJson } from "@/lib/project/projectIO";
import { reducer } from "@/lib/project/ProjectStore";
import { removeCharacter } from "@/lib/cuts/removeCharacter";
import { defaultColors } from "@/lib/project/projectUtils";
import { PROJECT_VERSION } from "@/lib/project/upgradeProject";
import type { Actor, ActorAssignment, CastOption, Cut, Project } from "@/types/project";
import type { Play } from "@/types/play";
import { allSpeeches, loadPlay, makeCut, makeDirection, makePlay, makeSpeech, PLAYS, skipWithoutTexts } from "./helpers";

const settings = { wordsPerMinute: 100 };
const enter = (id: string, ...chars: string[]) => makeDirection(id, "entrance", chars);
const exit = (id: string, ...chars: string[]) => makeDirection(id, "exit", chars);

// ─── Suggest ────────────────────────────────────────────────────────────────

function suggestFor(play: Play, desiredActorCount?: number, cut = makeCut(), options: SuggestOptions = {}) {
  const { lineCounts } = computeCuts(play, cut, [], []);
  const gone = fullyCutCharacters(play, cut);
  const chars = play.castList.filter((c) => lineCounts.byCharacter[c.id].original > 0 && !gone.has(c.id));
  const limits = computeDoublingLimits(play, cut);
  const { alreadyCast = {} } = options;
  const result = suggestMinimumCast(chars, limits, {
    lineCounts: Object.fromEntries(chars.map((c) => [c.id, lineCounts.byCharacter[c.id].afterCut])),
    desiredActorCount,
    ...options,
  });
  const assignments = [
    ...cast(alreadyCast),
    ...result.joins.map(({ charId, actorId }) => ({ characterId: charId, actorId })),
    ...result.groups.flatMap((group, i) => group.map((characterId) => ({ characterId, actorId: `new ${i}` }))),
  ];
  return { ...result, chars, limits, assignments, quickChanges: computeQuickChanges(play, cut, assignments).warnings };
}

const named = (...ids: string[]) => ids.map((id) => ({ id, name: id }));
const meet: DoublingLimit = { reason: "together", sceneIds: [], minutes: 1 };
/** Limits between characters with names of one letter, such as "AC" for A and C */
const meetings = (...pairs: string[]): DoublingLimits => {
  const limits: DoublingLimits = new Map();
  for (const [a, b] of pairs.flatMap((pair) => [[pair[0], pair[1]], [pair[1], pair[0]]])) {
    limits.set(a, new Map(limits.get(a)).set(b, meet));
  }
  return limits;
};

test("Suggest casts everyone once, with the number of actors asked for", { skip: skipWithoutTexts }, async () => {
  for (const { id } of PLAYS.slice(0, 12)) {
    const play = await loadPlay(id);
    const { fewestActors, conflicts, quickChanges } = suggestFor(play);
    assert.deepEqual([...conflicts, ...quickChanges], [], `${id}: no clashes at the minimum`);
    for (const wanted of [fewestActors - 3, fewestActors - 1, fewestActors + 3]) {
      const { groups, chars } = suggestFor(play, wanted);
      assert.equal(groups.length, wanted, `${id}: ${wanted} actors`);
      assert.deepEqual(groups.flat().sort(), chars.map((c) => c.id).sort());
    }
  }
});

test("below the minimum, every pair that meets on stage is listed", { skip: skipWithoutTexts }, async () => {
  const play = await loadPlay("AWW");
  const { fewestActors } = suggestFor(play);
  const { groups, conflicts, limits } = suggestFor(play, fewestActors - 3);
  const clashes = groups.flatMap((group) => group.flatMap((a, i) => group.slice(i + 1)
    .filter((b) => ["together", "unplaced"].includes(limits.get(a)?.get(b)?.reason ?? ""))
    .map((b) => [a, b].sort().join())));
  assert.ok(clashes.length > 0);
  assert.deepEqual(conflicts.map((c) => [c.charA, c.charB].sort().join()).sort(), clashes.sort());
});

/** Any cast needs at least this many actors: the largest set of characters no two of whom can double. */
function largestClash({ chars, limits }: { chars: Array<{ id: string }>; limits: DoublingLimits }): number {
  const largest = (size: number, from: string[]): number =>
    from.reduce((most, a, i) => (size + from.length - i <= most ? most
      : Math.max(most, largest(size + 1, from.slice(i + 1).filter((b) => limits.get(a)?.has(b))))), size);
  return largest(0, chars.map((c) => c.id));
}

test("the smallest cast has as many actors as there are parts that all clash with one another", { skip: skipWithoutTexts }, async () => {
  for (const [id, minimum] of Object.entries({ Ham: 12, Mac: 13, H5: 15, R3: 14, Per: 12, Tro: 17, WT: 12 })) {
    const suggestion = suggestFor(await loadPlay(id));
    assert.deepEqual([suggestion.fewestActors, largestClash(suggestion)], [minimum, minimum], id);
  }
});

test("the smallest cast is found for a script with scenes cut", { skip: skipWithoutTexts }, async () => {
  const play = await loadPlay("Mac");
  const gone = ["1.6", "2.1", "2.3", "2.4", "3.1", "3.3", "3.5", "4.3", "5.3", "5.8"];
  const units = play.acts.flatMap((act) => act.scenes.flatMap((s) => (gone.includes(`${act.number}.${s.number}`) ? s.units : [])));
  const macbeth = suggestFor(play, undefined, makeCut({ cutMap: Object.fromEntries(units.map((u) => [u.id, "cut"])) }));
  assert.equal(macbeth.fewestActors, largestClash(macbeth));
  assert.deepEqual([...macbeth.conflicts, ...macbeth.quickChanges], []);
});

test("Extend keeps every part where it is, and adds actors only for what nobody in the cast can play", { skip: skipWithoutTexts }, async () => {
  for (const id of ["Mac", "Ham", "R3"]) {
    const play = await loadPlay(id);
    const all = suggestFor(play);
    const leads = Object.fromEntries(all.groups.map((group, i) => [group[0], `actor ${i}`]));
    const extended = suggestFor(play, undefined, makeCut(), { alreadyCast: leads });
    assert.equal(extended.fewestActors, all.fewestActors, `${id}: the actors of the leads can play the rest too`);
    assert.deepEqual([extended.groups, extended.conflicts, extended.quickChanges], [[], [], []]);
    assert.deepEqual(extended.assignments.map((a) => a.characterId).sort(), extended.chars.map((c) => c.id).sort());
    const more = suggestFor(play, all.fewestActors + 2, makeCut(), { alreadyCast: leads });
    assert.equal(more.groups.length, 2);
    assert.deepEqual([more.conflicts, more.quickChanges], [[], []]);
  }
  const { groups, joins, fewestActors, conflicts } = suggestMinimumCast(named("A", "B", "C", "D"), meetings("AC", "BC", "CD"), { alreadyCast: { A: "ann", B: "bob" } });
  assert.deepEqual([groups, joins.map((j) => j.charId), fewestActors, conflicts], [[["C"]], ["D"], 3, []]);
  // No new actor allowed: whoever meets the others least plays C too, and that is listed
  const crowded = suggestMinimumCast(named("A", "B", "C", "D"), meetings("AC", "BC", "CD"), { alreadyCast: { A: "ann", B: "bob" }, desiredActorCount: 1 });
  assert.deepEqual([crowded.groups, crowded.joins.length, crowded.conflicts.length], [[], 2, 1]);
});

test("with an actor for everyone, characters with one name go to different actors", { skip: skipWithoutTexts }, async () => {
  const macbeth = await loadPlay("Mac");
  const { chars } = suggestFor(macbeth);
  assert.equal(new Set(chars.map((c) => c.name)).size, chars.length - 1);
  assert.equal(suggestFor(macbeth, chars.length).groups.length, chars.length);
  const links: Array<[string, string]> = [["#Macbeth_Mac", "#Porter_Mac"]];
  assert.equal(suggestFor(macbeth, chars.length, makeCut(), { links }).groups.length, chars.length - 1, "must-double pairs stay together");
});

test("one actor fewer than the minimum always shows what it costs", { skip: skipWithoutTexts }, async () => {
  for (const id of ["R3", "Mac", "Ham", "TN"]) {
    const play = await loadPlay(id);
    const { conflicts, quickChanges } = suggestFor(play, suggestFor(play).fewestActors - 1);
    assert.ok(conflicts.length + quickChanges.length > 0, id);
  }
});

test("with fewer actors than the minimum, no part could go to another actor and meet the others less", { skip: skipWithoutTexts }, async () => {
  for (const [id, wanted, unavoidable] of [["WT", 10, 0], ["MV", 9, 0], ["1H6", 16, 0], ["Ham", 9, 13], ["R3", 11, 1]] as const) {
    const play = await loadPlay(id);
    const { fewestActors, groups, conflicts, limits } = suggestFor(play, wanted);
    assert.ok(wanted < fewestActors, id);
    const minutesWith = (charId: string, group: string[]) =>
      group.reduce((sum, other) => sum + (limits.get(charId)?.get(other)?.minutes ?? 0), 0);
    for (const group of groups.filter((g) => g.length > 1)) {
      for (const charId of group) {
        const least = Math.min(...groups.filter((other) => other !== group).map((other) => minutesWith(charId, other)));
        assert.ok(minutesWith(charId, group) <= least + 0.01, `${id}: ${charId}`);
      }
    }
    assert.ok(conflicts.reduce((sum, { limit }) => sum + limit.minutes, 0) <= unavoidable, id);
  }

  // Whoever must double with someone, or is cast already, stays with them although it costs more
  const play = await loadPlay("WT");
  const [leontes, polixenes, hermione, camillo] = ["Leontes", "Polixenes", "Hermione", "Camillo"].map((n) => play.castList.find((c) => c.name === n)!.id);
  const { groups, joins, conflicts } = suggestFor(play, 10, makeCut(), { links: [[leontes, hermione]], alreadyCast: { [polixenes]: "ann", [camillo]: "ann" } });
  assert.equal(groups.length, 9);
  assert.ok(groups.some((group) => group.includes(leontes) && group.includes(hermione)));
  assert.ok(![...groups.flat(), ...joins.map((j) => j.charId)].some((id) => id === polixenes || id === camillo));
  assert.ok(conflicts.some((c) => [c.charA, c.charB].sort().join() === [leontes, hermione].sort().join()), "what the pair costs is listed");
});

test("characters with one name share an actor only where nobody then clashes", { skip: skipWithoutTexts }, async () => {
  // The First Murderer of 3.3 kills Banquo; another First Murderer comes on in 4.2
  const [inBanquosScene, later] = ["#MURDERERS.1_Mac", "#MURDERERS.0.1_Mac"];
  const macbeth = await loadPlay("Mac");
  const actorOf = (groups: string[][], charId: string) => groups.findIndex((group) => group.includes(charId));
  const free = suggestFor(macbeth);
  assert.equal(actorOf(free.groups, later), actorOf(free.groups, inBanquosScene));

  const linked = suggestFor(macbeth, undefined, makeCut(), { links: [["#Banquo_Mac", later]] });
  assert.equal(actorOf(linked.groups, later), actorOf(linked.groups, "#Banquo_Mac"));
  assert.notEqual(actorOf(linked.groups, later), actorOf(linked.groups, inBanquosScene));
  assert.deepEqual(linked.conflicts, []);

  // The same when Banquo's actor is already cast, also through another of that actor's parts
  const twins = [{ id: "A1", name: "A" }, { id: "A2", name: "A" }, ...named("X", "Y")];
  const limits: DoublingLimits = new Map([["A2", new Map([["X", meet]])], ["X", new Map([["A2", meet]])]]);
  const { joins, groups } = suggestMinimumCast(twins, limits, { links: [["A1", "Y"]], alreadyCast: { X: "ann", Y: "ann" } });
  assert.deepEqual([joins, groups], [[{ charId: "A1", actorId: "ann" }], [["A2"]]]);
});

test("people who answer each other are not doubled, though the text only names their group", { skip: skipWithoutTexts }, async () => {
  const { groups, chars, limits } = suggestFor(await loadPlay("JC"));
  const [first, second] = ["First Plebeian", "Second Plebeian"].map((name) => chars.find((c) => c.name === name)!.id);
  assert.equal(limits.get(first)!.get(second)!.reason, "together");
  assert.notEqual(groups.findIndex((g) => g.includes(first)), groups.findIndex((g) => g.includes(second)));
});

test("whoever has no entrance meets everyone in the scene, until the director adds them to one", () => {
  const play = makePlay([[[enter("in", "A"), makeSpeech("s1", "A", 300), exit("out", "A"), enter("in2", "C"), makeSpeech("s2", "B", 300)]]]);
  const limitWith = (stageDirectionEdits: Record<string, string[]>) =>
    computeDoublingLimits(play, makeCut({ stageDirectionEdits }), { ...settings, quickChangeThresholdMinutes: 0 }).get("A")?.get("B")?.reason;
  assert.equal(limitWith({}), "together");
  assert.equal(limitWith({ in: ["A", "B"] }), "together");
  assert.equal(limitWith({ in2: ["C", "B"] }), undefined);
});

test("someone who calls from off stage may meet the others who speak in the scene", () => {
  const play = makePlay([[[enter("in", "A"), makeSpeech("s1", "B", 10), makeSpeech("s2", "A", 300), exit("out", "A"), enter("in2", "B"), makeSpeech("s3", "B", 10)]]]);
  assert.equal(computeDoublingLimits(play, makeCut(), { ...settings, quickChangeThresholdMinutes: 0 }).get("A")!.get("B")!.reason, "unplaced");
});

test("scenes that are cut do not stop anyone from doubling", () => {
  const play = makePlay([[
    [enter("in", "A", "B"), makeSpeech("s1", "A", 10), makeSpeech("s2", "B", 10)],
    [enter("in2", "A"), makeSpeech("s3", "A", 500), exit("out2", "A"), makeSpeech("s4", "C", 500), enter("in3", "B"), makeSpeech("s5", "B", 10)],
  ]]);
  const cut = makeCut({ cutMap: { in: "cut", s1: "cut", s2: "cut" } });
  assert.ok(computeDoublingLimits(play, makeCut()).get("A")!.get("B"));
  assert.equal(computeDoublingLimits(play, cut, settings).get("A")?.get("B"), undefined);
  assert.equal(getSharedMinutes(computePairwiseSharedMinutes(play, cut), "A", "B"), 0);
  assert.deepEqual(computeQuickChanges(play, cut, cast({ A: "ann", B: "ann" }), settings).warnings, []);
});

test("someone who must double with a character already cast goes to that actor", () => {
  const suggest = (links: Array<[string, string]>, alreadyCast: Record<string, string>) =>
    suggestMinimumCast(named("A", "B", "C"), meetings("AB", "AC"), { links, alreadyCast });
  const { groups, joins, conflicts } = suggest([["A", "B"]], { A: "ann" });
  assert.deepEqual([joins, groups], [[{ charId: "B", actorId: "ann" }], [["C"]]]);
  assert.deepEqual(conflicts.map(({ charA, charB }) => charA + charB), ["AB"]);
  // A and B are cast apart, which Extend does not change
  assert.deepEqual(suggest([["A", "B"], ["B", "C"]], { A: "ann", B: "bob" }).joins, [{ charId: "C", actorId: "bob" }]);
});

test("new actors never get a name that is taken", () => {
  const pool = ["Actor 01", "Actor 02", "Actor 04"].map((name, i): Actor => ({ id: `${i}`, name, color: "#000000" }));
  assert.deepEqual(newActors(2, pool).map((a) => a.name), ["Actor 05", "Actor 06"]);
});

test("actors added one by one go round the colours, as suggested ones do", () => {
  const added = Array.from({ length: 17 }, (_, i): Action => ({ type: "ADD_ACTOR", name: `Actor ${i}` }));
  const { actors } = run(makeProject({ actors: [] }), ...added);
  assert.deepEqual(actors.map((a) => a.color), newActors(17, []).map((a) => a.color));
  assert.deepEqual(new Set(actors.slice(8, 16).map((a) => a.color)), new Set(defaultColors));
});

// ─── Quick changes and cut characters ───────────────────────────────────────

test("quick changes name the scene as the text does", { skip: skipWithoutTexts }, async () => {
  const play = await loadPlay("Rom");
  const [romeo, capulet] = ["Romeo", "Capulet"].map((name) => play.castList.find((c) => c.name === name)!.id);
  const { warnings } = computeQuickChanges(play, makeCut(), cast({ [romeo]: "ann", [capulet]: "ann" }));
  assert.ok(warnings.some((w) => w.exitLocation.startsWith("Act 1, scene 1: ") && w.enterLocation === "Act 1, scene 2: at the start"));
});

test("a quick change is one the actor makes: from the last character they left", () => {
  const play = makePlay([[[
    enter("in", "A"), makeSpeech("s1", "A", 10), exit("out", "A"),
    enter("in2", "B"), makeSpeech("s2", "B", 10), enter("in3", "C"), makeSpeech("s3", "C", 10), exit("out2", "B"),
    enter("in4", "D"), makeSpeech("s4", "D", 10), exit("out3", "C", "D"), enter("in5", "A"), makeSpeech("s5", "A", 10),
  ]]]);
  const changes = (...parts: string[]) =>
    computeQuickChanges(play, makeCut(), cast(Object.fromEntries(parts.map((id) => [id, "ann"]))), settings)
      .warnings.map((w) => `${w.exitCharacterId}-${w.enterCharacterId}`);
  assert.deepEqual(changes("A", "B"), ["A-B", "B-A"]);
  assert.deepEqual(changes("A", "B", "D"), ["A-B", "B-D", "D-A"], "D comes between B and A");
  assert.deepEqual(changes("B", "C", "D"), [], "the actor is on stage as C when D enters");
});

test("an interval between two parts of a scene leaves time to change", () => {
  const play = makePlay([[[enter("in", "A"), makeSpeech("s1", "A", 10), exit("out", "A"), enter("in2", "B"), makeSpeech("s2", "B", 10)]]]);
  const split = { sceneSubdivisions: { "1.1": [{ id: "x", afterUnitId: "out" }] } };
  const warnings = (cut: Cut) => computeQuickChanges(play, cut, cast({ A: "ann", B: "ann" }), settings).warnings.length;
  assert.equal(warnings(makeCut(split)), 1);
  assert.equal(warnings(makeCut({ ...split, pauses: { "after:1.1:p0": { name: "Interval", minutes: 15 } } })), 0);
});

test("a character with lines given to them is not fully cut", () => {
  const play = makePlay([[[enter("in", "A", "B"), makeSpeech("s1", "A", 10), makeSpeech("s2", "B", 10)]]]);
  const removed = (over: Partial<Cut>) => {
    const cut = makeCut(over);
    return [...fullyCutCharacters(play, cut)];
  };
  const withoutB = { cutMap: { s2: "cut" as const }, stageDirectionEdits: { in: ["A"] } };
  assert.deepEqual(removed(withoutB), ["B"]);
  assert.deepEqual(removed({ ...withoutB, speechReassignments: { s1: ["B"] } }), []);
});

test("characters of one name are told apart by where they first speak in the cut", { skip: skipWithoutTexts }, async () => {
  const play = await loadPlay("Mac");
  const murderers = play.castList.filter((c) => c.name.endsWith("Murderer"));
  const scenes = (cut: Partial<Cut> = {}) => [...namesakeScenes(play, makeCut(cut), murderers).values()].sort();
  assert.deepEqual(scenes(), ["Act 3, scene 1", "Act 4, scene 2"]);
  const order = play.acts.flatMap((act) => act.scenes.map((scene) => scene.id));
  assert.deepEqual(scenes({ sceneOrder: ["Mac-a3-s4", ...order.filter((id) => id !== "Mac-a3-s4")] }), ["Act 3, scene 4", "Act 4, scene 2"]);
  const allCut = Object.fromEntries(allSpeeches(play).map((speech) => [speech.id, "cut" as const]));
  assert.deepEqual(scenes({ cutMap: allCut }), ["Act 3, scene 1 in the play", "Act 4, scene 2 in the play"], "someone who is gone: where they spoke in the play");
  const twice = makePlay([[[makeSpeech("s1", "A", 5)], [makeSpeech("s2", "B", 5), makeSpeech("s3", "A", 5)]]]);
  assert.deepEqual([...firstScenes(twice, makeCut({ cutMap: { s1: "cut" } }))], [["B", "1.2"], ["A", "1.2"]]);
});

test("two characters of one name still look different after one gets the speeches of the other", { skip: skipWithoutTexts }, async () => {
  let pairs = 0;
  for (const { id: playId } of PLAYS) {
    const play = await loadPlay(playId);
    const printed = namesakeScenes(play, makeCut(), play.castList);
    for (const gone of play.castList) for (const heir of play.castList) {
      if (gone.id === heir.id || gone.name !== heir.name || !printed.has(gone.id) || !printed.has(heir.id)) continue;
      const labels = namesakeScenes(play, removeCharacter(play, makeCut(), gone.id, heir.id), [gone, heir]);
      assert.notEqual(labels.get(gone.id), labels.get(heir.id), `${playId} ${gone.id}`);
      pairs++;
    }
  }
  assert.ok(pairs > 40, `${pairs} pairs`);
});

test("an actor who plays two speakers of one line says it once", () => {
  const play = makePlay([[[makeSpeech("s1", ["A", "B"], 5)]]]);
  const { lineCounts } = computeCuts(play, makeCut(), cast({ A: "ann", B: "ann" }), [{ id: "ann", name: "Ann", color: "#000000" }]);
  assert.equal(lineCounts.byActor.ann.afterCut, 1);
});

// ─── The cast and the saved options ─────────────────────────────────────────

function cast(parts: Record<string, string>): ActorAssignment[] {
  return Object.entries(parts).map(([characterId, actorId]) => ({ characterId, actorId }));
}
const partsOf = (assignments: ActorAssignment[]) => Object.fromEntries(assignments.map((a) => [a.characterId, a.actorId]));

type Action = Parameters<typeof reducer>[1];

function makeProject(over: Partial<Project> = {}): Project {
  return {
    version: PROJECT_VERSION, id: "p", playId: "Rom", playTitle: "Test",
    actors: ["ann", "bob", "cal"].map((id) => ({ id, name: id, color: "#000000" })), assignments: cast({ Romeo: "ann" }),
    cuts: [makeCut()], activeCutId: "cut", createdAt: "x", updatedAt: "x", ...over,
  };
}
function run(project: Project, ...actions: Action[]): Project {
  const start = reducer({ project: null, activeCutId: null, undoStack: [], redoStack: [] }, { type: "LOAD", project });
  return actions.reduce(reducer, start).project!;
}
const optionParts = (project: Project) => Object.fromEntries(project.castOptions!.map((o) => [o.name, partsOf(o.assignments)]));
const assign = (characterId: string, actorId: string): Action => ({ type: "ASSIGN_CHARACTER", characterId, actorId });
const enterAuditions: Action = { type: "ENSURE_CHOSEN_OPTION", newOptionId: "default" };
const saveLean: Action = { type: "SAVE_CAST_OPTION", option: { id: "lean", name: "Lean", assignments: cast({ Romeo: "bob" }) } };

test("casting on the Casting page is kept in the chosen option", () => {
  const project = run(makeProject(), enterAuditions, saveLean, assign("Juliet", "bob"), assign("Nurse", "cal"),
    { type: "APPLY_CAST_OPTION", optionId: "lean" });
  assert.deepEqual(partsOf(project.assignments), { Romeo: "bob" });
  const back = run(project, { type: "APPLY_CAST_OPTION", optionId: "default" });
  assert.deepEqual(partsOf(back.assignments), { Romeo: "ann", Juliet: "bob", Nurse: "cal" });
});

test("updating the chosen option leaves the cast alone, and neither is lost", () => {
  const updated = run(makeProject(), enterAuditions,
    { type: "UPDATE_CAST_OPTION", optionId: "default", changes: { assignments: cast({ Romeo: "ann", Juliet: "cal" }) } });
  assert.deepEqual(partsOf(updated.assignments), { Romeo: "ann" });
  assert.equal(updated.castOptions![0].aheadOfCast, true);
  // Auditions open on the option as it was saved
  assert.equal(run(updated, { ...enterAuditions, newOptionId: "other" }), updated);

  const both = run(updated, assign("Nurse", "bob"), { ...enterAuditions, newOptionId: "other" });
  assert.deepEqual(optionParts(both), { Default: { Romeo: "ann", Juliet: "cal" }, "Working cast": { Romeo: "ann", Nurse: "bob" } });
  assert.equal(both.activeCastOptionId, "other");
});

test("a cast that an older version left out of its option is saved before Auditions start", () => {
  const stale = { id: "old", name: "Default", order: 1, assignments: cast({ Romeo: "ann" }), createdAt: "x" };
  const project = run(makeProject({ castOptions: [stale], activeCastOptionId: "old", assignments: cast({ Romeo: "ann", Juliet: "bob" }) }), enterAuditions);
  assert.deepEqual(optionParts(project), { Default: { Romeo: "ann" }, "Working cast": { Romeo: "ann", Juliet: "bob" } });
});

test("Suggest > Replace keeps the cast there was, and the actors other options use", () => {
  const project = run(makeProject(), enterAuditions, saveLean, {
    type: "REPLACE_CAST", name: "Suggested", assignments: cast({ Romeo: "cal" }), actors: makeProject().actors,
  });
  assert.deepEqual(partsOf(project.assignments), { Romeo: "cal" });
  assert.deepEqual(optionParts(project), { Default: { Romeo: "ann" }, Lean: { Romeo: "bob" }, Suggested: { Romeo: "cal" } });
  assert.equal(project.castOptions!.find((o) => o.id === project.activeCastOptionId)!.name, "Suggested");
});

test("Suggest > Replace adds no option when the cast stays the same", () => {
  const { actors, assignments } = makeProject();
  const replace = (parts: ActorAssignment[]): Action => ({ type: "REPLACE_CAST", name: "Suggested", actors, assignments: parts });
  const once = run(makeProject(), replace(cast({ Romeo: "cal", Juliet: "ann" })));
  assert.deepEqual(optionParts(run(once, replace(cast({ Juliet: "ann", Romeo: "cal" })))), optionParts(once));
  assert.equal(run(makeProject(), replace(assignments)).castOptions, undefined);
});

test("a suggestion leaves the parts alone that it is not about, because another draft may have them", () => {
  const paired = recast(cast({ Romeo: "ann", Hecate: "ann", Ghost: "ann", Nurse: "eve" }), cast({ Romeo: "cal" }),
    [["Hecate", "Romeo"], ["Ghost", "Hecate"], ["Romeo", "Nurse"]], new Set(["Romeo", "Nurse"]));
  assert.deepEqual(partsOf(paired), partsOf(cast({ Romeo: "cal", Hecate: "cal", Ghost: "cal", Nurse: "eve" })), "pairs stay together in the other drafts");
  assert.deepEqual(partsOf(recast(cast({ Romeo: "ann", Hecate: "bob" }), cast({ Romeo: "cal", Juliet: "bob" }))),
    { Romeo: "cal", Juliet: "bob", Hecate: "bob" });
});

test("the option that a change to the cast goes to as well is known beforehand", () => {
  const unassign: Action = { type: "BULK_SET_CAST", actors: makeProject().actors, assignments: [] };
  const lean = run(makeProject(), enterAuditions, saveLean, { type: "APPLY_CAST_OPTION", optionId: "lean" });
  assert.equal(followingOption(lean)!.name, "Lean");
  assert.deepEqual(optionParts(run(lean, unassign)), { Default: { Romeo: "ann" }, Lean: {} });
  const ahead = run(lean, { type: "UPDATE_CAST_OPTION", optionId: "lean", changes: { assignments: cast({ Romeo: "cal" }) } });
  assert.equal(followingOption(ahead), null);
  assert.deepEqual(optionParts(run(ahead, unassign)), { Default: { Romeo: "ann" }, Lean: { Romeo: "cal" } });
});

test("a new option gets the number after the highest one", () => {
  const project = run(makeProject(), enterAuditions, saveLean, { type: "DELETE_CAST_OPTION", optionId: "default" });
  assert.equal(nextOrder(project.castOptions!), 3);
  assert.equal(run(project, { ...saveLean, option: { ...saveLean.option, id: "new" } }).castOptions![1].order, 3);
});

test("a draft differs from its option only while the parts, the pairs or the number of actors do", () => {
  const saved: CastOption = { id: "o", name: "Default", order: 1, createdAt: "x", assignments: cast({ Romeo: "ann", Juliet: "bob" }) };
  const isSame = (changes: Partial<CastOption>, cutLinks?: Array<[string, string]>) => sameOption({ ...saved, ...changes }, saved, cutLinks);
  assert.ok(isSame({ assignments: cast({ Juliet: "bob", Romeo: "ann" }), characterLinks: [], desiredActorCount: undefined }));
  assert.ok(isSame({ characterLinks: [["A", "B"]] }, [["A", "B"]]));
  assert.ok(!isSame({ assignments: cast({ Romeo: "ann", Juliet: "cal" }) }));
  assert.ok(!isSame({ characterLinks: [] }, [["A", "B"]]));
  assert.ok(!isSame({ desiredActorCount: 9 }));
});

test("Compare leaves out whoever needs no actor in the draft, and says when changes are not saved", () => {
  const play = makePlay([[[makeSpeech("s1", "Romeo", 7), makeSpeech("s2", "Juliet", 11), makeSpeech("s3", "Nurse", 13)]]]);
  const cut = makeCut({ cutMap: { s2: "cut" }, markedForRemoval: ["Nurse"] });
  const project = run(makeProject({ cuts: [cut], assignments: cast({ Romeo: "ann", Juliet: "bob", Nurse: "ann" }) }), enterAuditions);
  const html = (unsavedName?: string) => renderToStaticMarkup(createElement(CompareCastOptions, {
    project, play, activeCut: cut, stageTime: computeStageTime(play, cut), unsavedName, onClose: () => {},
  }));
  assert.match(html(), />Romeo<.*>7</);
  assert.doesNotMatch(html(), /Juliet|Nurse|>20<|unsaved/);
  assert.match(html("Lean"), /unsaved changes to “Lean”/);
});

test("removing an actor removes them from every option", () => {
  const project = run(makeProject(), enterAuditions, saveLean, { type: "DELETE_ACTOR", actorId: "bob" });
  assert.deepEqual(optionParts(project), { Default: { Romeo: "ann" }, Lean: {} });
});

test("a draft that still uses an actor another tab removed is saved without those parts", () => {
  const assignments = cast({ Romeo: "ann", Juliet: "gone" });
  const project = run(makeProject(), enterAuditions, { type: "SAVE_CAST_OPTION", option: { id: "new", name: "New", assignments } },
    { type: "UPDATE_CAST_OPTION", optionId: "default", changes: { assignments } }, { type: "APPLY_CAST_OPTION", optionId: "default" });
  assert.deepEqual(partsOf(project.assignments), { Romeo: "ann" });
  assert.deepEqual(optionParts(project), { Default: { Romeo: "ann" }, New: { Romeo: "ann" } });
});

test("while no actor is gone, a draft keeps the very list of parts it has, so that an open suggestion still fits it", () => {
  const { actors, assignments } = makeProject();
  assert.equal(partsOfThose(actors, assignments), assignments);
});

test("a change to the pairs, the name or the removal flags in another tab leaves Undo alone", () => {
  const cuts = [makeCut({ id: "one" }), makeCut({ id: "two" })];
  const project = makeProject({ cuts, activeCutId: "one" });
  const start = { project, activeCutId: "one", undoStack: [cuts[0]], redoStack: [] };
  const undoSteps = (change: Partial<Cut>) =>
    reducer(start, { type: "SYNC", project: { ...project, cuts: [{ ...cuts[0], ...change }, cuts[1]] } }).undoStack.length;
  assert.equal(undoSteps({ characterLinks: [["A", "B"]], name: "New name", markedForRemoval: ["A"] }), 1);
  assert.equal(undoSteps({ cutMap: { u1: "cut" } }), 0, "undo would take back what the other tab did");
});

test("choosing the option of the cast again keeps the pairs that version 1 did not copy to it", () => {
  const open = (saved: Array<[string, string]>, pairs: Array<[string, string]>) => {
    const option = { id: "old", name: "Default", order: 1, assignments: cast({ Romeo: "ann" }), createdAt: "x", characterLinks: saved };
    return importProjectFromJson(JSON.stringify(makeProject({
      version: 1, cuts: [makeCut({ characterLinks: pairs })], castOptions: [option], activeCastOptionId: "old",
    })));
  };
  const choose = (project: Project) => run(project, { type: "APPLY_CAST_OPTION", optionId: "old" }).cuts[0].characterLinks;
  assert.deepEqual(choose(open([], [["A", "B"]])), [["A", "B"]]);
  assert.equal(open([["A", "B"]], [["A", "B"], ["C", "D"]]).castOptions![0].characterLinks, undefined);
  assert.deepEqual(choose(open([["E", "F"]], [["A", "B"]])), [["E", "F"], ["A", "B"]], "pairs made in Auditions stay too");
});

test("the chosen option is ahead of the cast only while the two differ", () => {
  const link: Action = { type: "TOGGLE_CHARACTER_LINK", charIdA: "A", charIdB: "B" };
  const update = (changes: Partial<CastOption>): Action => ({ type: "UPDATE_CAST_OPTION", optionId: "default", changes });
  const option = (...actions: Action[]) => {
    const { aheadOfCast, characterLinks } = run(makeProject(), enterAuditions, ...actions).castOptions![0];
    return [aheadOfCast ?? false, characterLinks];
  };
  assert.deepEqual(option(update({ characterLinks: [] })), [false, undefined], "a pair added and taken away again");
  assert.deepEqual(option(link, update({ characterLinks: [["A", "B"]] })), [false, undefined], "the pair the cut has");
  assert.deepEqual(option(update({ characterLinks: [["A", "B"]] })), [true, [["A", "B"]]]);
  assert.deepEqual(option(update({ characterLinks: [["A", "B"]] }), link), [false, undefined], "added on the Casting page too");
  const withCal = update({ assignments: cast({ Romeo: "ann", Juliet: "cal" }) });
  assert.deepEqual(option(withCal), [true, undefined]);
  assert.deepEqual(option(withCal, { type: "DELETE_ACTOR", actorId: "cal" }), [false, undefined]);
});

test("must-double pairs come with the option that is chosen, and go back with the one before", () => {
  const links = (project: Project) => project.cuts[0].characterLinks ?? [];
  const project = run(makeProject({ cuts: [makeCut({ characterLinks: [["A", "B"]] })] }), enterAuditions, saveLean,
    { type: "UPDATE_CAST_OPTION", optionId: "lean", changes: { characterLinks: [["C", "D"]] } },
    { type: "APPLY_CAST_OPTION", optionId: "lean" });
  assert.deepEqual(links(project), [["C", "D"]]);
  assert.deepEqual(links(run(project, { type: "APPLY_CAST_OPTION", optionId: "default" })), [["A", "B"]]);
});

test("a pair changed on the Casting page goes to the option of the cast, and to no other", () => {
  const link: Action = { type: "TOGGLE_CHARACTER_LINK", charIdA: "A", charIdB: "B" };
  const choose = (optionId: string): Action => ({ type: "APPLY_CAST_OPTION", optionId });
  const links = (project: Project) => project.cuts[0].characterLinks?.join(" ") ?? "";
  for (const [start, changed] of [["A,B", ""], ["", "A,B"]]) {
    const cut = makeCut({ characterLinks: start ? [["A", "B"]] : undefined });
    const project = run(makeProject({ cuts: [cut] }), enterAuditions, saveLean, link);
    assert.deepEqual([links(project), links(run(project, choose("lean"))), links(run(project, choose("lean"), choose("default")))], [changed, start, changed]);
  }
});

test("must-double pairs are the same in every draft of the script", () => {
  const links = (project: Project) => project.cuts.map((c) => c.characterLinks?.join(" ") ?? "");
  const link = (charIdA: string, charIdB: string): Action => ({ type: "TOGGLE_CHARACTER_LINK", charIdA, charIdB });
  const withDrafts = makeProject({ cuts: [makeCut({ id: "one" }), makeCut({ id: "two" })], activeCutId: "one" });
  const chosen = run(withDrafts, enterAuditions, saveLean, { type: "UPDATE_CAST_OPTION", optionId: "lean", changes: { characterLinks: [["C", "D"]] } },
    { type: "APPLY_CAST_OPTION", optionId: "lean" });
  assert.deepEqual(links(chosen), ["C,D", "C,D"]);
  assert.deepEqual(links(run(chosen, link("B", "A"), { type: "DELETE_CUT", cutId: "one" })), ["C,D A,B"]);
  assert.deepEqual(links(run(chosen, { type: "ADD_CUT", name: "New" }, { type: "ADD_IMPORTED_CUT", name: "From Word", cutData: { cutMap: {} } })),
    ["C,D", "C,D", "C,D", "C,D"]);
  // Version 1 saved other pairs for each draft. Those stay until they are changed.
  const older = makeProject({ cuts: [makeCut({ id: "one", characterLinks: [["A", "B"]] }), makeCut({ id: "two", characterLinks: [["E", "F"]] })], activeCutId: "one" });
  assert.deepEqual(links(run(older, link("C", "D"))), ["A,B C,D", "E,F C,D"]);
  assert.deepEqual(links(run(older, link("A", "B"))), ["", "E,F"]);
});

test("Undo and Redo take back script edits and leave casting alone", () => {
  const edit = (name: string): Action => ({ type: "SET_PAUSE", afterSceneId: "1.1", name, minutes: 10 });
  const link = (charIdB: string): Action => ({ type: "TOGGLE_CHARACTER_LINK", charIdA: "A", charIdB });
  const start = reducer({ project: null, activeCutId: null, undoStack: [], redoStack: [] }, { type: "LOAD", project: makeProject() });
  const after = (...actions: Action[]) => {
    const state = actions.reduce(reducer, start);
    const { pauses, characterLinks, markedForRemoval } = state.project!.cuts[0];
    return {
      pause: pauses?.["after:1.1"]?.name, links: characterLinks?.join(" "), marked: markedForRemoval?.join(" "),
      undo: state.undoStack.length, redo: state.redoStack.length,
    };
  };
  const choose: Action[] = [enterAuditions, saveLean,
    { type: "UPDATE_CAST_OPTION", optionId: "lean", changes: { characterLinks: [["C", "D"]] } },
    { type: "APPLY_CAST_OPTION", optionId: "lean" }];

  assert.deepEqual(after(link("B"), ...choose, { type: "TOGGLE_MARK_FOR_REMOVAL", characterId: "E" }, { type: "UNDO" }),
    { pause: undefined, links: "C,D", marked: "E", undo: 0, redo: 0 });
  const steps = [link("B"), edit("one"), ...choose, edit("two"), link("E")];
  const casting = { links: "C,D A,E", marked: undefined };
  assert.deepEqual(after(...steps), { pause: "two", ...casting, undo: 2, redo: 0 });
  assert.deepEqual(after(...steps, { type: "UNDO" }), { pause: "one", ...casting, undo: 1, redo: 1 });
  assert.deepEqual(after(...steps, { type: "UNDO" }, { type: "UNDO" }), { pause: undefined, ...casting, undo: 0, redo: 2 });
  assert.deepEqual(after(...steps, { type: "UNDO" }, link("E"), { type: "REDO" }),
    { pause: "two", links: "C,D", marked: undefined, undo: 2, redo: 0 });
});

test("a pause saved as it was adds no undo step and leaves Redo alone", () => {
  const pause = (minutes: number): Action => ({ type: "SET_PAUSE", afterSceneId: "1.1", name: "Interval", minutes });
  const start = reducer({ project: null, activeCutId: null, undoStack: [], redoStack: [] }, { type: "LOAD", project: makeProject() });
  const steps = (...actions: Action[]) => {
    const { undoStack, redoStack } = actions.reduce(reducer, start);
    return [undoStack.length, redoStack.length];
  };
  assert.deepEqual(steps(pause(15), pause(20), { type: "UNDO" }, pause(15)), [1, 1]);
  assert.deepEqual(steps(pause(15), pause(20), { type: "UNDO" }, pause(10)), [2, 0]);
  assert.deepEqual(steps(pause(15), { type: "UNDO" }, { type: "REMOVE_PAUSE", afterSceneId: "1.1" }), [0, 1], "there is none to remove");
});

test("a character renamed to the name they have adds no undo step, and an empty name takes the alias away", () => {
  const rename = (alias: string | null): Action => ({ type: "SET_CHARACTER_ALIAS", characterId: "A", alias });
  const start = reducer({ project: null, activeCutId: null, undoStack: [], redoStack: [] }, { type: "LOAD", project: makeProject() });
  const after = (...actions: Action[]) => {
    const { undoStack, project } = actions.reduce(reducer, start);
    return [undoStack.length, project!.cuts[0].characterAliases?.A];
  };
  assert.deepEqual([after(rename(null)), after(rename(""))], [[0, undefined], [0, undefined]]);
  assert.deepEqual([after(rename("X"), rename("X")), after(rename("X"), rename(null)), after(rename("X"), rename(""))], [[1, "X"], [2, undefined], [2, undefined]]);
});

test("a project saved with 0 as the desired number of actors still opens", () => {
  const option = { id: "o", name: "Default", order: 1, assignments: [], desiredActorCount: 0, createdAt: "x" };
  const project = importProjectFromJson(JSON.stringify(makeProject({ castOptions: [option] })));
  assert.equal(project.castOptions![0].desiredActorCount, undefined);
  const ahead = makeProject({ castOptions: [{ ...option, desiredActorCount: 9, aheadOfCast: true }], activeCastOptionId: "o" });
  assert.deepEqual(importProjectFromJson(JSON.stringify(ahead)), ahead);
});
