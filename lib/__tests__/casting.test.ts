import assert from "node:assert/strict";
import test from "node:test";
import { computeDoublingLimits, fullyCutCharacters, suggestMinimumCast, type SuggestOptions } from "@/lib/cuts/CastingUtils";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { computeQuickChanges } from "@/lib/cuts/QuickChangeEngine";
import { computePairwiseSharedMinutes, getSharedMinutes } from "@/lib/cuts/StageTimeEngine";
import { newActors } from "@/lib/project/castOptions";
import { importProjectFromJson } from "@/lib/project/projectIO";
import { reducer } from "@/lib/project/ProjectStore";
import { PROJECT_VERSION } from "@/lib/project/upgradeProject";
import type { Actor, ActorAssignment, CastOption, Cut, Project } from "@/types/project";
import type { Play } from "@/types/play";
import { loadPlay, makeCut, makeDirection, makePlay, makeSpeech, PLAYS, skipWithoutTexts } from "./helpers";

const settings = { wordsPerMinute: 100 };
const enter = (id: string, ...chars: string[]) => makeDirection(id, "entrance", chars);
const exit = (id: string, ...chars: string[]) => makeDirection(id, "exit", chars);

// ─── Suggest ────────────────────────────────────────────────────────────────

function suggestFor(play: Play, desiredActorCount?: number, cut = makeCut(), options: SuggestOptions = {}) {
  const { lineCounts } = computeCuts(play, cut, [], []);
  const chars = play.castList.filter((c) => lineCounts.byCharacter[c.id].afterCut > 0);
  const limits = computeDoublingLimits(play, cut);
  const result = suggestMinimumCast(chars, limits, {
    lineCounts: Object.fromEntries(chars.map((c) => [c.id, lineCounts.byCharacter[c.id].afterCut])),
    desiredActorCount,
    ...options,
  });
  const assignments = result.groups.flatMap((group, i) => group.map((characterId) => ({ characterId, actorId: `${i}` })));
  return { ...result, chars, limits, quickChanges: computeQuickChanges(play, cut, assignments).warnings };
}

test("Suggest casts everyone once, with the number of actors asked for", { skip: skipWithoutTexts }, async () => {
  for (const { id } of PLAYS.slice(0, 12)) {
    const play = await loadPlay(id);
    const { naturalMinimum, conflicts, quickChanges } = suggestFor(play);
    assert.deepEqual([...conflicts, ...quickChanges], [], `${id}: no clashes at the minimum`);
    for (const wanted of [naturalMinimum - 3, naturalMinimum - 1, naturalMinimum + 3]) {
      const { groups, chars } = suggestFor(play, wanted);
      assert.equal(groups.length, wanted, `${id}: ${wanted} actors`);
      assert.deepEqual(groups.flat().sort(), chars.map((c) => c.id).sort());
    }
  }
});

test("below the minimum, every pair that meets on stage is listed", { skip: skipWithoutTexts }, async () => {
  const play = await loadPlay("AWW");
  const { naturalMinimum } = suggestFor(play);
  const { groups, conflicts, limits } = suggestFor(play, naturalMinimum - 3);
  const clashes = groups.flatMap((group) => group.flatMap((a, i) => group.slice(i + 1)
    .filter((b) => ["together", "unplaced"].includes(limits.get(a)?.get(b)?.reason ?? ""))
    .map((b) => [a, b].sort().join())));
  assert.ok(clashes.length > 0);
  assert.deepEqual(conflicts.map((c) => [c.charA, c.charB].sort().join()).sort(), clashes.sort());
});

test("the minimum is as many actors as there are parts that all clash with one another", { skip: skipWithoutTexts }, async () => {
  for (const [id, minimum] of Object.entries({ Ham: 12, Mac: 13, H5: 15, R3: 14, Per: 12, Tro: 17, WT: 12 })) {
    const { naturalMinimum, groups, limits } = suggestFor(await loadPlay(id));
    const clash = (a: string, b: string) => limits.get(a)?.has(b) ?? false;
    // Any cast needs at least this many: the largest set of characters no two of whom can double
    const largest = (size: number, from: string[]): number =>
      from.reduce((most, a, i) => (size + from.length - i <= most ? most
        : Math.max(most, largest(size + 1, from.slice(i + 1).filter((b) => clash(a, b))))), size);
    assert.deepEqual([naturalMinimum, largest(0, groups.flat())], [minimum, minimum], id);
  }
});

test("one actor fewer than the minimum always shows what it costs", { skip: skipWithoutTexts }, async () => {
  for (const id of ["R3", "Mac", "Ham", "TN"]) {
    const play = await loadPlay(id);
    const { conflicts, quickChanges } = suggestFor(play, suggestFor(play).naturalMinimum - 1);
    assert.ok(conflicts.length + quickChanges.length > 0, id);
  }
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
  const twins = [{ id: "A1", name: "A" }, { id: "A2", name: "A" }];
  const meet = { reason: "together" as const, sceneIds: [], minutes: 1 };
  const limits = new Map([["A2", new Map([["X", meet]])], ["X", new Map([["A2", meet]])]]);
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
  const { groups, joins } = suggestMinimumCast(["B", "C"].map((id) => ({ id, name: id })), new Map(), {
    links: [["A", "B"]],
    alreadyCast: { A: "ann" },
  });
  assert.deepEqual(joins, [{ charId: "B", actorId: "ann" }]);
  assert.deepEqual(groups, [["C"]]);
});

test("new actors never get a name that is taken", () => {
  const pool = ["Actor 01", "Actor 02", "Actor 04"].map((name, i): Actor => ({ id: `${i}`, name, color: "#000000" }));
  assert.deepEqual(newActors(2, pool).map((a) => a.name), ["Actor 05", "Actor 06"]);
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
    return [...fullyCutCharacters(play, cut, computeCuts(play, cut, [], []).lineCounts.byCharacter)];
  };
  const withoutB = { cutMap: { s2: "cut" as const }, stageDirectionEdits: { in: ["A"] } };
  assert.deepEqual(removed(withoutB), ["B"]);
  assert.deepEqual(removed({ ...withoutB, speechReassignments: { s1: ["B"] } }), []);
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

test("removing an actor removes them from every option", () => {
  const project = run(makeProject(), enterAuditions, saveLean, { type: "DELETE_ACTOR", actorId: "bob" });
  assert.deepEqual(optionParts(project), { Default: { Romeo: "ann" }, Lean: {} });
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

test("a character renamed to the name they have adds no undo step", () => {
  const rename = (alias: string | null): Action => ({ type: "SET_CHARACTER_ALIAS", characterId: "A", alias });
  const start = reducer({ project: null, activeCutId: null, undoStack: [], redoStack: [] }, { type: "LOAD", project: makeProject() });
  const steps = (...actions: Action[]) => actions.reduce(reducer, start).undoStack.length;
  assert.deepEqual([steps(rename(null)), steps(rename("X"), rename("X")), steps(rename("X"), rename(null))], [0, 1, 2]);
});

test("a project saved with 0 as the desired number of actors still opens", () => {
  const option = { id: "o", name: "Default", order: 1, assignments: [], desiredActorCount: 0, createdAt: "x" };
  const project = importProjectFromJson(JSON.stringify(makeProject({ castOptions: [option] })));
  assert.equal(project.castOptions![0].desiredActorCount, undefined);
  const ahead = makeProject({ castOptions: [{ ...option, desiredActorCount: 9, aheadOfCast: true }], activeCastOptionId: "o" });
  assert.deepEqual(importProjectFromJson(JSON.stringify(ahead)), ahead);
});
