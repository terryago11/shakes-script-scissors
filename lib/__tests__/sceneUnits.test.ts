import assert from "node:assert/strict";
import test from "node:test";
import { runCountIntegrityCheck } from "@/lib/cuts/countIntegrityCheck";
import { buildCueScript } from "@/lib/cuts/CueScriptBuilder";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { buildEditIndex } from "@/lib/cuts/scriptIndex";
import { expandScene } from "@/lib/cuts/expandUtils";
import { resolveScene, resolveUnits } from "@/lib/cuts/sceneUnits";
import { buildSceneView } from "@/lib/cuts/scriptView";
import type { Cut } from "@/types/project";
import { allSpeeches, castOfThree, countOnPage, loadPlay, makeCut, makeDirection, makePlay, makeSpeech, PLAYS, skipWithoutTexts } from "./helpers";

test("a scene is worked out once for each cut, and never shown as another cut has it", () => {
  const play = makePlay([[[makeSpeech("s1", "A", 5), makeSpeech("s2", "B", 5)], [makeSpeech("s3", "A", 5)]]]);
  const [first, second] = play.acts[0].scenes;
  const cuts = [makeCut(), makeCut({ cutMap: { s1: "cut", s3: "cut" } }), makeCut({ insertions: { x: { id: "x", afterUnitId: "s2", characterId: "B", lines: [{ id: "x1", text: "New" }] } } })];
  for (const cut of [...cuts, ...cuts.toReversed(), cuts[0]]) {
    for (const scene of [first, second, first]) {
      const resolved = resolveScene(scene, cut, play.castList);
      assert.deepEqual(resolved, resolveUnits(expandScene(scene.units, cut, play.castList), cut));
      assert.equal(resolveScene(scene, cut, play.castList), resolved);
    }
  }
  // Another cast list can name the speaker of an added speech differently
  const renamed = play.castList.map((c) => ({ ...c, name: `New ${c.name}` }));
  assert.notDeepEqual(resolveScene(first, cuts[2], renamed), resolveScene(first, cuts[2], play.castList));
});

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

test("the counts add up, and are those of the page, with cuts and other speakers in every scene", { skip: skipWithoutTexts }, async () => {
  const play = await loadPlay("Ham");
  const cut = { ...makeCut(), lineCutMap: {} as Cut["cutMap"], speechReassignments: {} as Record<string, string[]> };
  allSpeeches(play).forEach(({ id, lines }, i) => {
    const others = (from: number) => [from, from + 1].map((n) => play.castList[n % play.castList.length].id);
    if (i % 5 === 0) cut.speechReassignments[id] = others(i);
    // What follows a direction inside a line can have other speakers than what comes before it
    const divided = lines.findIndex((line) => line.stageNotePre && line.text);
    if (divided >= 0) cut.speechReassignments[`${id}:sn${divided}`] = others(i + 2);
    else if (i % 3 === 0) cut.cutMap[id] = "cut";
    else if (i % 4 === 0) cut.lineCutMap[lines[0].id] = "cut";
  });
  const { lineCounts } = computeCuts(play, cut, ...castOfThree(play));
  assert.deepEqual(runCountIntegrityCheck(lineCounts).discrepancies, []);
  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    const { lines, wordsLeft } = countOnPage(buildSceneView(scene, cut, play.castList));
    // The words of the full text are those left when nothing is cut
    const { wordsLeft: original } = countOnPage(buildSceneView(scene, makeCut(), play.castList));
    assert.deepEqual(lineCounts.byScene[scene.id], { lines, words: { original, afterCut: wordsLeft } }, scene.id);
  }
});

test("a heading such as \"Song.\" goes with the whole song, unless it was cut or restored alone", { skip: skipWithoutTexts }, async () => {
  const songs: Record<string, number> = {};
  for (const { id: playId } of PLAYS) {
    const { acts, castList } = await loadPlay(playId);
    for (const scene of acts.flatMap((act) => act.scenes)) {
      const isShown = (id: string, cutMap: Cut["cutMap"], cut: Partial<Cut> = {}) => (
        resolveScene(scene, makeCut({ cutMap, ...cut }), castList).find((r) => r.unit.id === id)!.status === "kept"
      );
      for (const unit of scene.units) {
        if (unit.type !== "stage" || !unit.heads) continue;
        const { id, heads } = unit;
        songs[playId] = Math.max(songs[playId] ?? 0, heads.length);
        const all = Object.fromEntries(heads.map((speechId) => [speechId, "cut" as const]));
        assert.equal(isShown(id, all), false, `${playId} ${id}`);
        assert.ok(isShown(id, { ...all, [heads.at(-1)!]: "kept" }), "one stanza is still sung");
        assert.ok(isShown(id, { ...all, [id]: "kept" }), "restored alone");
        assert.equal(isShown(id, { [id]: "cut" }), false, "cut alone");
        const speechSplits = { [heads[0]]: { splitAtLineIndex: 1 } };
        assert.ok(isShown(id, { ...all, [`${heads[0]}:s2`]: "kept" }, { speechSplits }), "the second part of a stanza is still sung");
      }
    }
  }
  assert.deepEqual([songs.AYL, songs.LLL, songs.Tmp], [2, 2, 1], "a song can go on in the next speech");
});

test("a heading inside a speech goes with the words below it, and not with those above it", { skip: skipWithoutTexts }, async () => {
  for (const { playId, sceneId, speechId, song, heading, second } of [
    { playId: "WT", sceneId: "WT-a4-s4", speechId: "sp-2196", song: "sp-2196:sn1", heading: "ftln-2197:sd", second: 4 },
    { playId: "Tim", sceneId: "Tim-a1-s2", speechId: "sp-0377-p0", song: "sp-0377-p0:sn7", heading: "ftln-0384:sd", second: 9 },
  ]) {
    const { acts, castList } = await loadPlay(playId);
    const scene = acts.flatMap((act) => act.scenes).find((s) => s.id === sceneId)!;
    const isShown = (cut: Partial<Cut>) => resolveScene(scene, makeCut(cut), castList).find((r) => r.unit.id === heading)!.status === "kept";
    assert.ok(isShown({}), playId);
    assert.equal(isShown({ cutMap: { [song]: "cut" } }), false, `${playId}: only the words above the heading are left`);
    assert.ok(isShown({ cutMap: { [speechId]: "cut", [song]: "kept" } }), `${playId}: only the song is left`);
    assert.ok(isShown({ cutMap: { [song]: "cut", [heading]: "kept" } }), `${playId}: restored alone`);
    const speechSplits = { [speechId]: { splitAtLineIndex: second } };
    const firstPart = { [speechId]: "cut", [song]: "cut" } as const;
    assert.ok(isShown({ speechSplits, cutMap: firstPart }), `${playId}: the second part of the song is still sung`);
    assert.equal(isShown({ speechSplits, cutMap: { ...firstPart, [`${speechId}:s2`]: "cut" } }), false, `${playId}: both parts are cut`);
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
