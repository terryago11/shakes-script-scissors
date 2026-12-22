import assert from "node:assert/strict";
import test from "node:test";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { computeOnStageByScene, computeStageTime } from "@/lib/cuts/StageTimeEngine";
import { speakersOffStage } from "@/lib/cuts/onStage";
import { loadPlay, makeCut, makeDirection, makePlay, makeSpeech, skipWithoutTexts } from "./helpers";

// The rules these tests hold the engine to are in docs/architecture.md, "Stage Time Engine".
const settings = { wordsPerMinute: 100 };
const minutes = (play: Parameters<typeof computeStageTime>[0], cut = makeCut()) => {
  const result = computeStageTime(play, cut, settings);
  return { total: result.totalMinutes, ...Object.fromEntries(Object.values(result.byCharacter).map((c) => [c.characterId, c.minutes])) } as Record<string, number>;
};

test("only entrances and exits put people on stage", () => {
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
  assert.equal(time.C ?? 0, 0, "speaking alone does not put C on stage");
});

test("cutting an entrance takes the character off", () => {
  const play = makePlay([[[makeDirection("a", "entrance", ["A"]), makeDirection("b", "entrance", ["B"]), makeSpeech("s1", "A", 100)]]]);
  assert.equal(minutes(play).B, 1);
  assert.equal(minutes(play, makeCut({ cutMap: { b: "cut" } })).B ?? 0, 0);
});

test("song and dance minutes count towards the show, not the characters", () => {
  const play = makePlay([[[makeDirection("in", "entrance", ["A"]), makeSpeech("s1", "A", 100), { ...makeDirection("jig", "business"), isDance: true }]]]);
  const time = minutes(play, makeCut({ stageDurations: { jig: 3 } }));
  assert.equal(time.total, 4);
  assert.equal(time.A, 1);
});

test("the On Stage panel carries people across scenes within an act, not between acts", () => {
  const play = makePlay([
    [[makeDirection("in", "entrance", ["A"]), makeSpeech("s1", "A", 10)], [makeDirection("in2", "entrance", ["B"]), makeSpeech("s2", "B", 10)]],
    [[makeDirection("in3", "entrance", ["B"]), makeSpeech("s3", "B", 10)]],
  ]);
  const onStage = computeOnStageByScene(play, makeCut());
  assert.deepEqual([...onStage.get("1.2")!].sort(), ["A", "B"]);
  assert.deepEqual([...onStage.get("2.1")!], ["B"]);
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

test("speakers with no entrance in a scene are reported, until the director adds them", { skip: skipWithoutTexts }, async () => {
  const caesar = await loadPlay("JC");
  const scene = caesar.acts[3].scenes[2];
  const names = (cut = makeCut()) => [...speakersOffStage(caesar, cut).get(scene.id) ?? []].map((id) => caesar.castList.find((c) => c.id === id)!.name);
  assert.match(names().sort().join(), /Cassius,Marcus Brutus/);
  const entrance = scene.units.find((u) => u.type === "speech")!;
  const ids = [...speakersOffStage(caesar, makeCut()).get(scene.id)!];
  const added = makeCut({ insertedSDs: { on: { id: "on", afterUnitId: entrance.id, text: "They enter.", characters: ids, stageType: "entrance" } } });
  assert.ok(names(added).length <= 1, "at most whoever speaks before the added entrance");
});
