import assert from "node:assert/strict";
import test from "node:test";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { computeDoublingLimits } from "@/lib/cuts/CastingUtils";
import { sceneTop } from "@/lib/cuts/expandUtils";
import { splitSpeech } from "@/lib/cuts/editCut";
import { stageMovements } from "@/lib/cuts/onStage";
import { buildSceneView } from "@/lib/cuts/scriptView";
import { computeActorTime, computeOnStageByScene, computeStageTime, findMissingDirections } from "@/lib/cuts/StageTimeEngine";
import type { Speech } from "@/types/play";
import type { Cut } from "@/types/project";
import { findSongsAndDances } from "@/components/Dashboard/SceneDashboard";
import { loadPlay, makeCut, makeDirection, makePlay, makeSpeech, skipWithoutTexts } from "./helpers";

// The rules these tests hold the engine to are in docs/architecture.md, "Stage Time Engine".
const settings = { wordsPerMinute: 100 };
const minutes = (play: Parameters<typeof computeStageTime>[0], cut = makeCut()) => {
  const result = computeStageTime(play, cut, settings);
  return { total: result.totalMinutes, ...Object.fromEntries(Object.values(result.byCharacter).map((c) => [c.characterId, c.minutes])) } as Record<string, number>;
};

test("entrances and exits decide who is on stage; without them people are there for the whole scene", () => {
  const play = makePlay([[[
    makeDirection("in", "entrance", ["A", "B"]),
    makeSpeech("s1", "A", 100),
    makeDirection("out", "exit", ["B"]),
    makeSpeech("s2", "A", 200),
    makeSpeech("s3", "C", 100),
  ]]]);
  const time = minutes(play);
  assert.equal(time.total, 4);
  assert.equal(time.A, 4);
  assert.equal(time.B, 1);
  assert.equal(time.C, 4, "C has no entrance, so C is there from the start");
});

test("who is on stage at the start of a scene", () => {
  const scene = (...units: Parameters<typeof makePlay>[0][0][0]) => [...computeOnStageByScene(makePlay([[units]]), makeCut()).get("1.1")!].sort().join("");
  const timeOf = (id: string, ...units: Parameters<typeof makePlay>[0][0][0]) => minutes(makePlay([[units]]))[id] ?? 0;
  const [s1, s2] = [makeSpeech("s1", "A", 100), makeSpeech("s2", "B", 100)];

  assert.equal(timeOf("B", s1, makeDirection("in", "entrance", ["B"]), s2), 1, "an entrance counts from where it stands");
  assert.equal(timeOf("B", s2, makeDirection("in", "entrance", ["B"]), s1), 1, "also for whoever calls out before it");
  assert.equal(timeOf("B", s1, makeDirection("out", "exit", ["B"]), s1), 1, "whoever leaves was there, speaking or not");
  assert.equal(timeOf("B", s2, makeDirection("out", "exit", ["B"]), s1, makeDirection("in", "entrance", ["B"])), 1, "also when they come back later");
  assert.equal(scene(s1, { ...s2, deliveryNote: "[within]" }), "A", "a voice from within is off stage");
  assert.equal(scene(s1, makeDirection("x", "business", ["C"])), "A", "being named in another direction is not enough");
});

test("people move with their group unless a direction names them", () => {
  const [first, group, some] = ["#WATCH.0.1_X", "#WATCH_X", "#WATCH.0_X"];
  const time = (...units: Parameters<typeof makePlay>[0][0][0]) => minutes(makePlay([[units]]))[first] ?? 0;
  const [other, speaks] = [makeSpeech("s1", "A", 100), makeSpeech("s2", first, 100)];
  const on = (...ids: string[]) => makeDirection(`in-${ids}`, "entrance", ids), off = (...ids: string[]) => makeDirection(`out-${ids}`, "exit", ids);

  assert.equal(time(other, on(group), speaks, off(group), other), 1);
  assert.equal(time(other, on(some), speaks, other), 2);
  assert.equal(time(on(group), other, off(first), other), 1, "sent off alone");
  assert.equal(time(on(group), other, on(first), speaks), 1, "comes on alone");
  assert.equal(time(other, speaks, off(group), other), 2, "nobody is brought on, so they were there");
});

test("whoever is taken out of an entrance or exit does not move with their group in it", () => {
  const [first, group] = ["#WATCH.0.1_X", "#WATCH_X"];
  const play = makePlay([[[
    makeDirection("in", "entrance", ["A", first, group]), makeSpeech("s1", "A", 100), makeSpeech("s2", first, 100),
    makeDirection("out", "exit", [first, group]), makeSpeech("s3", "A", 100), makeDirection("end", "exit", ["A"]),
  ]]]);
  const read = (cut: Partial<Cut>) => {
    const { entrance = [], exit = [] } = findMissingDirections(play, makeCut(cut)).get("1.1") ?? {};
    return [minutes(play, makeCut(cut))[first] ?? 0, entrance.join(), exit.join()];
  };
  const [notIn, notOut] = [{ in: ["A", group] }, { out: [group] }];
  assert.deepEqual(read({}), [2, "", ""]);
  assert.deepEqual(read({ stageDirectionEdits: notIn }), [2, first, ""], "there from the start, and the entrance is missing");
  assert.deepEqual(read({ stageDirectionEdits: notIn, cutMap: { s2: "cut" } }), [1, first, ""], "whoever leaves was there");
  assert.deepEqual(read({ stageDirectionEdits: { ...notIn, ...notOut }, cutMap: { s2: "cut" } }), [0, "", ""], "nothing is left of them");
  assert.deepEqual(read({ stageDirectionEdits: notOut }), [3, "", first], "there until the end, and the exit is missing");

  // King Lear 5.3: the group leaves before the entrance that he is taken out of
  const later = makePlay([[[
    makeDirection("in", "entrance", ["A", group]), makeSpeech("s1", "A", 100), makeDirection("out", "exit", [group]),
    makeDirection("in2", "entrance", [first]), makeSpeech("s2", first, 100), makeDirection("end", "exit", ["A", first]),
  ]]]);
  const inLater = (cut: Partial<Cut>) => [minutes(later, makeCut(cut))[first], findMissingDirections(later, makeCut(cut)).get("1.1")?.entrance?.join()];
  assert.deepEqual(inLater({}), [1, undefined]);
  assert.deepEqual(inLater({ stageDirectionEdits: { in2: [] } }), [2, first], "there all the time, and the entrance is missing");

  // Hamlet 3.2: the Player Queen has come on with the Players before the entrance that she is taken out of, so she leaves with them too
  const before = makePlay([[[
    makeDirection("in", "entrance", ["A", group]), makeSpeech("s1", "A", 100), makeDirection("out", "exit", [group]), makeSpeech("s2", "A", 100),
    makeDirection("out2", "exit", [first]), makeDirection("in2", "entrance", ["B", first]), makeSpeech("s3", "B", 100),
  ]]]);
  assert.equal(minutes(before)[first], 2);
  assert.equal(minutes(before, makeCut({ stageDirectionEdits: { in2: ["B"] } }))[first], 1);
});

test("when a group is sent off, whoever still has something to do stays", () => {
  const [first, group, some] = ["#WATCH.0.1_X", "#WATCH_X", "#WATCH.0_X"];
  type Units = Parameters<typeof makePlay>[0][0][0];
  const missing = (...units: Units) => findMissingDirections(makePlay([[units]]), makeCut()).get("1.1");
  const time = (...units: Units) => minutes(makePlay([[units]]))[first] ?? 0;
  const [other, speaks, again] = [makeSpeech("s1", "A", 100), makeSpeech("s2", first, 100), makeSpeech("s3", first, 100)];
  const on = (...ids: string[]) => makeDirection(`in-${ids}`, "entrance", ids), off = (...ids: string[]) => makeDirection(`out-${ids}`, "exit", ids);

  const someLeave = [on("A", group), speaks, off(some), other, again, off("A", group)];
  assert.equal(time(...someLeave), 3, "some of the Watch leave, and the First Watchman goes on speaking");
  assert.equal(missing(...someLeave), undefined);
  assert.equal(time(on(group), speaks, off(some), other), 1, "nothing more to do, so gone with them");
  assert.equal(time(on(group), speaks, off(some), other, off(group)), 2, "the rest leave later, and nobody says who they are");
  assert.equal(time(on(group), on(first), off(some), other), 1, "those who came on by name are not just some of them");
  assert.equal(time(on(group), on(first), speaks, off(group), other), 1, "the whole Watch leaves");
  assert.equal(time(on(group), on(first), off(group), speaks), 1, "but he came on by name and still speaks");
  assert.deepEqual(missing(on("A"), on(some), other, off("A", group)), undefined, "a part of the group leaves with it");
});

test("a direction missing in the middle of a scene is listed", () => {
  type Units = Parameters<typeof makePlay>[0][0][0];
  const missing = (...units: Units) => findMissingDirections(makePlay([[[makeDirection("in", "entrance", ["A"]), ...units, makeDirection("end", "exit", ["A"])]]]), makeCut()).get("1.1");
  const [s1, s2] = [makeSpeech("s1", "A", 100), makeSpeech("s2", "A", 100)];
  const on = (id: string, text?: string) => ({ ...makeDirection(id, "entrance", ["B"]), ...(text && { text }) }), off = (id: string) => makeDirection(id, "exit", ["B"]);

  assert.deepEqual(missing(on("1"), s1, on("2"), s2, off("3")), { entrance: [], exit: ["B"], offStage: [] }, "comes on twice");
  assert.deepEqual(missing(on("1"), off("2"), s1, off("3"), s2), { entrance: ["B"], exit: [], offStage: [] }, "leaves twice");
  assert.equal(missing(on("1"), on("2"), s1, off("3"), off("4"), s2), undefined, "nothing is spoken between the two");
  assert.equal(missing(on("1"), s1, on("2", "Enter more Mariners"), s2, off("3")), undefined);

  const calls = (id: string) => makeSpeech(id, "B", 10);
  assert.deepEqual(missing(calls("c"), on("1"), s1, on("2"), off("3")), { entrance: [], exit: ["B"], offStage: ["B"] }, "speaking before the entrance does not settle the exit");
  assert.deepEqual(missing(on("1"), off("2"), calls("c"), off("3")), { entrance: [], exit: [], offStage: ["B"] }, "one entrance is missing, not two");
  assert.deepEqual(missing(on("1"), off("2"), calls("c"), off("3"), s1, off("4")), { entrance: ["B"], exit: [], offStage: ["B"] }, "and now another");
});

test("the rule starts again in every scene, also for quick changes and doubling", () => {
  const play = makePlay([[
    [makeDirection("in", "entrance", ["A", "B"]), makeSpeech("s1", "A", 100), makeSpeech("s2", "B", 100)],
    [makeSpeech("s3", "A", 100), makeSpeech("s4", "C", 100)],
  ]]);
  assert.deepEqual([...computeOnStageByScene(play, makeCut()).get("1.2")!].sort(), ["A", "C"], "B left when the first scene ended");
  const limits = computeDoublingLimits(play, makeCut());
  assert.equal(limits.get("A")?.get("C")?.reason, "together");
  assert.equal(limits.get("B")?.get("C")?.reason, "quickChange");
});

test("cutting an entrance takes a silent character off, and leaves a speaker on from the start", () => {
  const play = makePlay([[[makeDirection("a", "entrance", ["A"]), makeSpeech("s1", "A", 100), makeDirection("b", "entrance", ["B", "C"]), makeSpeech("s2", "B", 100)]]]);
  assert.deepEqual([minutes(play).B, minutes(play).C], [1, 1]);
  const time = minutes(play, makeCut({ cutMap: { b: "cut" } }));
  assert.deepEqual([time.B, time.C ?? 0], [2, 0]);
});

test("song and dance minutes count towards the show, not the characters", () => {
  const play = makePlay([[[makeDirection("in", "entrance", ["A"]), makeSpeech("s1", "A", 100), { ...makeDirection("jig", "business"), isDance: true }]]]);
  const time = minutes(play, makeCut({ stageDurations: { jig: 3 } }));
  assert.equal(time.total, 4);
  assert.equal(time.A, 1);
});

test("an actor's time counts each moment once, whoever they are playing", () => {
  const play = makePlay([[
    [makeDirection("in", "entrance", ["A", "B"]), makeSpeech("s1", ["A", "B"], 100), makeDirection("out", "exit", ["A"]), makeSpeech("s2", "B", 200)],
    [makeDirection("in2", "entrance", ["A", "C"]), makeSpeech("s3", "C", 400)],
  ]]);
  const assignments = [{ characterId: "A", actorId: "ann" }, { characterId: "B", actorId: "ann" }, { characterId: "C", actorId: "ben" }];
  const time = (cut = {}) => computeActorTime(computeStageTime(play, makeCut(cut), settings), assignments);
  assert.deepEqual(time(), {
    ann: { minutes: 7, originalMinutes: 7, scenes: [{ sceneId: "1.1", minutes: 3, originalMinutes: 3 }, { sceneId: "1.2", minutes: 4, originalMinutes: 4 }] },
    ben: { minutes: 4, originalMinutes: 4, scenes: [{ sceneId: "1.2", minutes: 4, originalMinutes: 4 }] },
  });
  // Without A's exit the time stays the same
  assert.equal(time({ cutMap: { out: "cut" } }).ann.minutes, 7);
  const { minutes: left, originalMinutes } = time({ cutMap: { s2: "cut" } }).ann;
  assert.deepEqual([left, originalMinutes], [5, 7]);
});

test("an entrance the director adds counts like one in the text", () => {
  const play = makePlay([[[makeSpeech("s1", "A", 100), makeSpeech("s2", "A", 200)]]]);
  const cut = makeCut({ insertedSDs: { on: { id: "on", afterUnitId: "s1", text: "Enter A", characters: ["A"], stageType: "entrance" } } });
  assert.equal(minutes(play).A, 3, "from the start of the scene");
  assert.equal(minutes(play, cut).A, 2, "from the entrance");
  assert.deepEqual([...computeOnStageByScene(play, cut).get("1.1")!], ["A"]);
});

test("cutting a song takes its minutes off the show and leaves the original time alone", () => {
  const song = makeSpeech("song", "A", "la la la la la|la la la la la");
  for (const line of song.lines) line.isSong = true;
  const play = makePlay([[[makeDirection("in", "entrance", ["A"]), song, makeSpeech("s1", "A", 100)]]]);
  const time = (cut = {}) => computeStageTime(play, makeCut({ stageDurations: { song: 5 }, ...cut }), settings);
  const { totalMinutes, originalTotalMinutes } = time();
  for (const cut of [{ cutMap: { song: "cut" } }, { lineCutMap: { "song-l1": "cut", "song-l2": "cut" } }] as const) {
    assert.equal(time(cut).originalTotalMinutes, originalTotalMinutes);
    assert.equal(time(cut).totalMinutes, 1);
  }
  assert.ok(totalMinutes > 6);
});

test("a sung line that a direction divides is one song, and its minutes count while any of it is sung", () => {
  const speech = makeSpeech("s1", "A", "with a hey ho");
  Object.assign(speech.lines[0], { stageNote: "He dances.", stageNotePre: "When that I was" });
  const play = makePlay([[[speech]]]);
  const scene = play.acts[0].scenes[0];
  const read = (cutMap: Cut["cutMap"]) => {
    const cut = makeCut({ cutMap, lineSongOverrides: { "s1-l1": true }, stageDurations: { "s1-l1": 5 } });
    const time = computeStageTime(play, cut, settings);
    const shown = buildSceneView(scene, cut, play.castList).flatMap((i) => (i.type === "speech" ? i.lines.map((l) => l.songMinutes) : []));
    return {
      minutes: [time.totalMinutes, time.originalTotalMinutes].map((m) => Math.round(m * 100)), shown,
      listed: findSongsAndDances(scene, cut, play).map((song) => `${song.id} ${song.label}`),
    };
  };
  assert.deepEqual(read({}), { minutes: [508, 508], shown: [5, 0], listed: ['s1-l1 A: "When that I was with a hey ho"'] });
  assert.deepEqual(read({ s1: "cut", "s1:sn0": "kept" }), { minutes: [504, 508], shown: [0, 5], listed: ['s1-l1 A: "with a hey ho"'] });
  assert.deepEqual(read({ "s1:sn0": "cut" }), { minutes: [504, 508], shown: [5, 0], listed: ['s1-l1 A: "When that I was"'] });
  assert.deepEqual(read({ s1: "cut" }), { minutes: [0, 508], shown: [0, 0], listed: [] });
});

test("an entrance or exit has the line number that the script shows beside it", { skip: skipWithoutTexts }, async () => {
  const play = await loadPlay("WT");
  const scene = play.acts[3].scenes[3];
  const speech = scene.units.find((u): u is Speech => u.type === "speech" && u.lines.length > 3)!;
  for (const cut of [makeCut(), splitSpeech(makeCut(), speech, speech.id, 1, speech.lines[1].text.indexOf(" "))]) {
    let line = 0;
    const shown = new Set<string>();
    for (const item of buildSceneView(scene, cut, play.castList)) {
      if (item.type === "speech") line = item.lines.at(-1)!.originalNumber!;
      if (item.type === "stage") item.resolved.characters.forEach((id) => shown.add(`${id} ${line}`));
    }
    // Whoever is still there at the end of the scene leaves without a direction
    const moves = stageMovements(play, cut).filter((m) => m.sceneId === scene.id && m.approxLine < line);
    assert.ok(moves.length > 10);
    for (const { charId, approxLine } of moves) assert.ok(shown.has(`${charId} ${approxLine}`), `${charId} at line ${approxLine}`);
  }
});

test("a scene divided at an inline direction shares its stage time between the parts", () => {
  const speech = makeSpeech("s1", "A", [Array(100).fill("one").join(" "), Array(200).fill("two").join(" ")].join("|"));
  speech.lines[1].stageNote = "To B";
  const play = makePlay([[[makeDirection("in", "entrance", ["A", "B"]), speech]]]);
  const cut = makeCut({ sceneSubdivisions: { "1.1": [{ id: "x", afterUnitId: "s1" }] } });
  const { byCharacter } = computeStageTime(play, cut, settings);
  assert.deepEqual(byCharacter.B.scenes.map((s) => s.minutes), [1, 2]);
});

test("counts use the words that are left, and credit every speaker of a shared speech", () => {
  const play = makePlay([[[makeSpeech("s1", ["A", "B"], "one two three|four five"), makeSpeech("s2", "A", "six")]]]);
  const cut = makeCut({ speechEdits: { s1: { unitId: "s1", ops: [{ type: "cut", lineId: "s1-l1", start: 0, end: 13 }] } } });
  const { lineCounts } = computeCuts(play, cut, [], []);
  assert.deepEqual(lineCounts.total, { original: 3, afterCut: 2 });
  assert.deepEqual(lineCounts.words.total, { original: 6, afterCut: 3 });
  assert.equal(lineCounts.byCharacter.B.afterCut, 1);
  assert.equal(lineCounts.byCharacter.A.afterCut, 2);
});

test("Brutus and Cassius are on stage for all of Julius Caesar 4.3, until the director says otherwise", { skip: skipWithoutTexts }, async () => {
  const caesar = await loadPlay("JC");
  const scene = caesar.acts[3].scenes[2];
  const assumed = (cut = makeCut()) => [...findMissingDirections(caesar, cut).get(scene.id)?.entrance ?? []].sort();
  assert.deepEqual(assumed(), ["#Brutus_JC", "#Cassius_JC"]);
  const { byCharacter, byScene } = computeStageTime(caesar, makeCut());
  const brutus = byCharacter["#Brutus_JC"].scenes.find((s) => s.sceneId === scene.id)!;
  assert.ok(Math.abs(brutus.minutes - byScene[scene.id].minutes) < 1e-9);

  // Cassius has the first speech, so the entrance has to go above it
  const cut = makeCut({ insertedSDs: { on: { id: "on", afterUnitId: sceneTop(scene.units), text: "They enter.", characters: assumed(), stageType: "entrance" } } });
  assert.equal(findMissingDirections(caesar, cut).get(scene.id), undefined);
});

test("names that the source has wrong are corrected", { skip: skipWithoutTexts }, async () => {
  const listed = async (play: string, scene: string) => findMissingDirections(await loadPlay(play), makeCut()).get(scene);
  assert.equal((await listed("Rom", "Rom-a3-s5")), undefined, "it is Juliet who leaves last");
  assert.deepEqual((await listed("Cor", "Cor-a3-s1"))?.offStage, [], "Coriolanus is still there after the mutiny");
  assert.deepEqual([...findMissingDirections(await loadPlay("TNK"), makeCut()).keys()], ["TNK-a2-s1", "TNK-a2-s2"], "Palamon and Arcite, who stay above");
  assert.equal(await listed("Cym", "Cym-a5-s2"), undefined);
  assert.equal(await listed("1H6", "1H6-a3-s1"), undefined);
  assert.equal(await listed("Ant", "Ant-a4-s2"), undefined);
  assert.equal((await listed("Oth", "Oth-a5-s2"))?.offStage.length, 0);
  assert.equal(await listed("Ant", "Ant-a4-s15"), undefined, "Cleopatra and her maids");
  assert.ok((await listed("Rom", "Rom-a5-s3"))?.exit.includes("#SERVANTS.MONTAGUE.Balthasar_Rom"), "Balthasar comes on twice");
});

test("whoever speaks after leaving is listed, unless a note says that they are heard from off stage", () => {
  const speech = makeSpeech("s3", "A", "one two|three four");
  const play = makePlay([[[
    makeDirection("in", "entrance", ["A", "B"]), makeSpeech("s1", "B", 10), makeDirection("out", "exit", ["A"]), speech, makeDirection("end", "exit", ["B"]),
  ]]]);
  const offStage = (cut: Partial<Cut> = {}) => findMissingDirections(play, makeCut(cut)).get("1.1")?.offStage ?? [];
  assert.deepEqual(offStage(), ["A"]);
  assert.deepEqual(offStage({ cutMap: { s3: "cut" } }), []);

  const deliveryNoteEdits = { s3: "[within]" };
  assert.deepEqual(offStage({ deliveryNoteEdits }), []);
  const divided = { ...splitSpeech(makeCut({ deliveryNoteEdits }), speech, "s3", 1) };
  assert.deepEqual(offStage(divided), [], "the second part has no note of its own");
  assert.deepEqual(offStage({ ...divided, speechReassignments: { "s3:s2": ["A", "B"] } }), ["A"], "it is another speech now");
});

test("a speech that begins with the direction \"A noise within\" is heard from off stage", () => {
  const noted = (note: string) => {
    const speech = makeSpeech("s3", "A", "one two|three four");
    speech.lines[0].stageNote = note;
    const units = [makeDirection("in", "entrance", ["A", "B"]), makeSpeech("s1", "B", 10), makeDirection("out", "exit", ["A"]), speech, makeDirection("end", "exit", ["B"])];
    return (cut: Partial<Cut> = {}) => findMissingDirections(makePlay([[units]]), makeCut(cut)).get("1.1")?.offStage ?? [];
  };
  assert.deepEqual(noted("A noise within:")(), []);
  assert.deepEqual(noted("A noise within:")({ cutMap: { "s3-l1:sd": "cut" } }), ["A"]);
  assert.deepEqual(noted("Aside.")(), ["A"]);
  const bell = { id: "bell", afterUnitId: "s3-l1:sd", text: "Bell.", characters: [], stageType: "business" as const };
  assert.deepEqual(noted("A noise within:")({ insertedSDs: { bell } }), [], "also when something was added after it");
});
