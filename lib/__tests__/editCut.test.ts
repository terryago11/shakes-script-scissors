import assert from "node:assert/strict";
import test from "node:test";
import type { Speech } from "@/types/play";
import type { Cut } from "@/types/project";
import { applyCuts, insertItem, mergeSpeech, removeInserted, restoreUnits, splitSpeech } from "@/lib/cuts/editCut";
import { expandScene } from "@/lib/cuts/expandUtils";
import { stageMovements } from "@/lib/cuts/onStage";
import { addSceneSplit, buildSceneEntries, getSplitUnitIds } from "@/lib/cuts/SceneSubdivisionUtils";
import { isResolvedSpeech, resolveUnits } from "@/lib/cuts/sceneUnits";
import { buildSceneView } from "@/lib/cuts/scriptView";
import { computeStageTime } from "@/lib/cuts/StageTimeEngine";
import { allSpeeches, allUnits, loadPlay, makeCut, makeDirection, makePlay, makeSpeech, PLAYS, randomFrom, skipWithoutTexts } from "./helpers";

const opts = { skip: skipWithoutTexts };

const units = (speech: Speech, cut: Cut) => expandScene([speech], cut, []);

/** Every spoken letter and number with its speaker: what the audience hears, however it is divided. */
function heard(speech: Speech, cut: Cut): string {
  return resolveUnits(units(speech, cut), cut)
    .flatMap((r) => (isResolvedSpeech(r) ? r.keptLines.map((l) => `${r.speakers}|${l.text.replace(/[^\p{L}\p{N}]+/gu, "")}`) : []))
    .reduce<string[]>((out, item) => {
      const [who, text] = item.split("|");
      if (out.at(-2) === who) out[out.length - 1] += text;
      else out.push(who, text);
      return out;
    }, []).join("\n");
}

test("splitting and merging never change what is spoken, by whom, or what is cut", opts, async () => {
  let checked = 0;
  for (const { id } of PLAYS) {
    const speeches = allSpeeches(await loadPlay(id)).filter((s) => s.lines.length > 2);
    // Speeches with inline directions are the hard case, so take all of them
    const sample = speeches.filter((s, i) => s.lines.some((l) => l.stageNote) || i % 25 === 0);
    for (const [index, speech] of sample.entries()) {
      const random = randomFrom(index + 1);
      let cut = makeCut();
      const pickLine = () => {
        const parts = units(speech, cut).filter((u): u is Speech => u.type === "speech");
        const unit = parts[random(parts.length)];
        const lineIndex = random(unit.lines.length);
        return { unit, lineIndex, line: unit.lines[lineIndex] };
      };
      for (let step = 0; step < 14; step++) {
        const { unit, lineIndex, line } = pickLine();
        const start = random(line.text.length);
        const end = start + 1 + random(line.text.length - start);
        switch (random(4)) {
          case 0: // cut some words, a line, or a whole part
            if (random(4) === 0) cut = applyCuts(cut, units(speech, cut), [unit.id]);
            else if (random(3) === 0) cut = { ...cut, lineCutMap: { ...cut.lineCutMap, [line.id]: "cut" } };
            else cut = applyCuts(cut, units(speech, cut), [], [{ unitId: unit.id, op: { type: "cut", lineId: line.id, start, end } }]);
            break;
          case 1: // add a word
            cut = applyCuts(cut, units(speech, cut), [], [{ unitId: unit.id, op: { type: "insert", lineId: line.id, offset: start, text: `<${step}>` } }]);
            break;
          case 2: {
            const before = heard(speech, cut);
            const wordStart = line.text.lastIndexOf(" ", start) + 1;
            const next = random(2) ? splitSpeech(cut, speech, unit.id, lineIndex) : splitSpeech(cut, speech, unit.id, lineIndex, wordStart);
            assert.equal(heard(speech, next), before, `${id} ${speech.id} seed ${index + 1} step ${step}: split of ${unit.id}`);
            cut = next;
            checked++;
            break;
          }
          case 3: {
            if (!cut.speechSplits) break;
            const before = heard(speech, cut);
            const later = `${speech.id}${":s2".repeat(1 + random(Object.keys(cut.speechSplits).length))}`;
            const next = mergeSpeech(cut, speech, later);
            assert.equal(heard(speech, next), before, `${id} ${speech.id} seed ${index + 1} step ${step}: merge of ${later}`);
            cut = next;
            checked++;
          }
        }
      }
    }
  }
  assert.ok(checked > 3000, `only ${checked} splits and merges checked`);
});

test("a line with two directions can be split at any word, and each direction stays before its own words", opts, async () => {
  const { castList, ...play } = await loadPlay("AYL");
  const speech = allUnits({ castList, ...play }).find((unit) => unit.id === "sp-1160")!;
  const lineOf = (splitAtWordOffset?: number) => (
    expandScene([speech], makeCut({ speechSplits: { "sp-1160": { splitAtLineIndex: 8, splitAtWordOffset } } }), castList).slice(1)
      .map((unit) => (unit.type === "stage" ? `${unit.id} ${unit.text}` : `${unit.id} ${unit.lines[0].partIndentChars} ${unit.lines[0].text}`))
  );
  const [toLords, toOrlando] = ["To Lords.", "To Orlando."];
  assert.deepEqual(lineOf(), [
    `ftln-1168:sd ${toLords}`, "sp-1160:s2:sn0 6 Support him by the arm.", `ftln-1168:sd2 ${toOrlando}`, "sp-1160:s2:sn0:sn0 29 Give me your hand,",
  ]);
  assert.deepEqual(lineOf(11), [
    `ftln-1168:a:sd ${toLords}`, "sp-1160:sn8 6 Support him", "sp-1160:s2 11 by the arm.",
    `ftln-1168:b:sd2 ${toOrlando}`, "sp-1160:s2:sn0 22 Give me your hand,",
  ]);
  for (const offset of [23, 24]) {
    assert.deepEqual(lineOf(offset), [
      `ftln-1168:a:sd ${toLords}`, "sp-1160:sn8 6 Support him by the arm.", `ftln-1168:a:sd2 ${toOrlando}`, `sp-1160:s2 ${offset} Give me your hand,`,
    ]);
  }
  assert.deepEqual(lineOf(31), [
    `ftln-1168:a:sd ${toLords}`, "sp-1160:sn8 6 Support him by the arm.", `ftln-1168:a:sd2 ${toOrlando}`, "sp-1160:sn8:sn0 29 Give me",
    "sp-1160:s2 31 your hand,",
  ]);
});

test("what was added at the top of a scene stays there when the scene has a heading now", opts, async () => {
  const { acts, castList } = await loadPlay("Tmp");
  const bell = { id: "bell", afterUnitId: "before:sp-2344", text: "Bell.", characters: [], stageType: "business" as const };
  const units = expandScene(acts.at(-1)!.scenes.at(-1)!.units, makeCut({ insertedSDs: { bell } }), castList);
  assert.deepEqual(units.slice(0, 3).map((unit) => unit.id), ["bell", "stg-2343.2", "sp-2344"]);
});

test("a speech can be split three ways, and each part keeps its own speaker", opts, async () => {
  const speech = allSpeeches(await loadPlay("Ham")).find((s) => s.lines.length > 30 && !s.lines.some((l) => l.stageNote))!;
  let cut = splitSpeech(makeCut(), speech, speech.id, 20);
  cut = { ...cut, speechReassignments: { [`${speech.id}:s2`]: ["#Horatio_Ham"] } };
  cut = splitSpeech(cut, speech, speech.id, 5);
  const parts = resolveUnits(units(speech, cut), cut).filter(isResolvedSpeech);
  assert.deepEqual(parts.map((p) => p.keptLines.length), [5, 15, speech.lines.length - 20]);
  assert.deepEqual(parts.map((p) => p.speakers[0]), [speech.characterId, speech.characterId, "#Horatio_Ham"]);

  const second = splitSpeech(cut, speech, `${speech.id}:s2`, 3);
  assert.deepEqual(units(speech, second).map((u) => (u as Speech).lines.length), [5, 3, 12, speech.lines.length - 20]);
});

test("what was inserted after a speech stays after it through a split and a merge", opts, async () => {
  const speech = allSpeeches(await loadPlay("Ham")).find((s) => s.lines.length > 10)!;
  const line = { id: "i1", afterUnitId: speech.id, characterId: "#Horatio_Ham", lines: [{ id: "i1_0", text: "My lord!" }] };
  let cut = insertItem(makeCut(), [speech], { speech: line });
  cut = splitSpeech(cut, speech, speech.id, 4);
  assert.deepEqual(units(speech, cut).map((u) => u.id), [speech.id, `${speech.id}:s2`, "i1"]);
  cut = mergeSpeech(cut, speech, `${speech.id}:s2`);
  assert.deepEqual(units(speech, cut).map((u) => u.id), [speech.id, "i1"]);
});

test("inserted items stack up where they were added, and survive removal of the one before", opts, async () => {
  const speech = allSpeeches(await loadPlay("Ham"))[0];
  const sd = (id: string, afterUnitId: string) => ({ direction: { id, afterUnitId, text: id, characters: [] } });
  const say = (id: string, afterUnitId: string) => ({ speech: { id, afterUnitId, characterId: "#Horatio_Ham", lines: [{ id: `${id}_0`, text: "Ay." }] } });
  const order = (cut: Cut) => units(speech, cut).map((u) => u.id).slice(1);

  let cut = insertItem(makeCut(), units(speech, makeCut()), sd("drum", speech.id));
  cut = insertItem(cut, units(speech, cut), sd("trumpet", "drum"));
  cut = insertItem(cut, units(speech, cut), say("line", "drum"));
  assert.deepEqual(order(cut), ["drum", "line", "trumpet"]);
  cut = removeInserted(cut, units(speech, cut), "drum");
  assert.deepEqual(order(cut), ["line", "trumpet"]);
});

/** A scene of two speeches, the first long enough to split, and what stands on screen after its entrance */
const long = makeSpeech("s1", "A", "one|two|three|four");
const small = makePlay([[[makeDirection("in", "entrance", ["A"]), long, makeSpeech("s2", "B", "five")]]]);
const smallScene = small.acts[0].scenes[0];
const smallUnits = (cut: Cut) => expandScene(smallScene.units, cut, []);
const say = (cut: Cut, id: string, afterUnitId: string) => insertItem(cut, smallUnits(cut), { speech: { id, afterUnitId, characterId: "B", lines: [{ id: `${id}_0`, text: "Ay." }] } });
const direct = (cut: Cut, id: string, afterUnitId: string) => insertItem(cut, smallUnits(cut), { direction: { id, afterUnitId, text: id, characters: [] } });
const divide = (cut: Cut, afterUnitId: string, minutes = 0) => {
  const divided = addSceneSplit(cut, "1.1", smallUnits(cut), { id: afterUnitId, afterUnitId });
  const part = getSplitUnitIds(smallScene, divided, []).indexOf(afterUnitId);
  return minutes ? { ...divided, pauses: { ...divided.pauses, [`after:1.1:p${part}`]: { name: "Interval", minutes } } } : divided;
};
const onScreen = (cut: Cut) => buildSceneView(smallScene, cut, []).map((i) => (i.type === "divider" ? `| ${i.pause?.minutes ?? ""}`.trim() : i.id)).slice(1);

test("what is inserted at the end of a part stays in that part", () => {
  const cut = divide(makeCut(), "s1", 15);
  assert.deepEqual(onScreen(say(cut, "new", "s1")), ["s1", "new", "| 15", "s2"]);
  const both = direct(direct(cut, "bell", "s1"), "drum", "s1");
  assert.deepEqual(onScreen(both), ["s1", "drum", "bell", "| 15", "s2"]);
  assert.deepEqual(onScreen(removeInserted(both, smallUnits(both), "bell")), ["s1", "drum", "| 15", "s2"]);
});

test("a merge keeps the order of everything that followed the parts", () => {
  const split = splitSpeech(makeCut(), long, "s1", 2);
  const merge = (cut: Cut) => onScreen(mergeSpeech(cut, long, "s1:s2"));
  assert.deepEqual(merge(direct(say(split, "between", "s1"), "exit", "s1:s2")), ["s1", "between", "exit", "s2"]);
  assert.deepEqual(merge(say(say(split, "last", "s1:s2"), "between", "s1")), ["s1", "between", "last", "s2"]);
  assert.deepEqual(merge(divide(say(split, "between", "s1"), "s1:s2")), ["s1", "between", "|", "s2"]);
  assert.deepEqual(merge(say(divide(split, "s1"), "last", "s1:s2")), ["s1", "|", "last", "s2"]);
});

test("removing an item keeps the order of what followed it, in projects of any age", () => {
  const old = (id: string, afterUnitId: string) => ({ id, afterUnitId, characterId: "B", lines: [{ id: `${id}_0`, text: "Ay." }] });
  const saved = makeCut({ insertions: { first: old("first", "s1"), second: old("second", "s1") } });
  const cut = direct(saved, "exit", "second");
  assert.deepEqual(onScreen(cut), ["s1", "first", "second", "exit", "s2"]);
  assert.deepEqual(onScreen(removeInserted(cut, smallUnits(cut), "second")), ["s1", "first", "exit", "s2"]);
});

test("two divisions that come together become one, and the pauses shown are the pauses counted", () => {
  const shownAndCounted = (cut: Cut) => {
    const shown = buildSceneView(smallScene, cut, []).reduce((sum, i) => sum + ((i.type === "divider" && i.pause?.minutes) || 0), 0);
    assert.equal(computeStageTime(small, cut).pauseMinutes, shown);
    assert.equal(cut.sceneSubdivisions?.["1.1"].length, buildSceneEntries(smallScene, cut, small).length - 1);
    return onScreen(cut);
  };
  const split = divide(divide(splitSpeech(makeCut(), long, "s1", 2), "s1", 3), "s1:s2", 20);
  assert.deepEqual(shownAndCounted(split), ["s1", "| 3", "s1:s2", "| 20", "s2"]);
  assert.deepEqual(shownAndCounted(mergeSpeech(split, long, "s1:s2")), ["s1", "| 20", "s2"]);

  const added = divide(divide(say(makeCut(), "new", "s1"), "s1", 3), "new", 20);
  assert.deepEqual(shownAndCounted(added), ["s1", "| 3", "new", "| 20", "s2"]);
  assert.deepEqual(shownAndCounted(removeInserted(added, smallUnits(added), "new")), ["s1", "| 20", "s2"]);
});

test("a scene is not divided after its last unit, nor is a pause there counted", () => {
  const cut = divide(say(makeCut(), "last", "s2"), "s2", 20);
  assert.deepEqual(onScreen(cut), ["s1", "s2", "| 20", "last"]);
  const removed = removeInserted(cut, smallUnits(cut), "last");
  assert.deepEqual(onScreen(removed), ["s1", "s2"]);
  assert.equal(computeStageTime(small, removed).pauseMinutes, 0);
  assert.equal(stageMovements(small, removed).at(-1)!.at, computeStageTime(small, removed).totalMinutes);
});

test("an insertion from an older version stays after the whole speech", opts, async () => {
  const speech = allSpeeches(await loadPlay("Ham")).find((s) => s.lines.some((l) => l.stageNotePre))!;
  const saved = { id: "i1", afterUnitId: speech.id, characterId: "#Horatio_Ham", lines: [{ id: "i1_0", text: "Ay." }] };
  assert.equal(units(speech, makeCut({ insertions: { i1: saved } })).at(-1)!.id, "i1");
  const ids = units(speech, insertItem(makeCut(), units(speech, makeCut()), { speech: saved })).map((u) => u.id);
  assert.equal(ids[ids.indexOf(speech.id) + 1], "i1");
});

test("what version 1 saved without showing it does not come back when a speech is joined or divided again", () => {
  const speech = makeSpeech("s", "#A", "one two three|four five six|seven eight nine");
  // Divided "four | five six". Version 1 left what is saved for lines 2 and 3 where it was,
  // and "s-l2:a" is from an earlier split, "four five | six".
  const divided = makeCut({
    speechSplits: { s: { splitAtLineIndex: 1, splitAtWordOffset: 5 } },
    speechEdits: { s: { unitId: "s", ops: [
      { type: "cut", lineId: "s-l3", start: 0, end: 5 }, { type: "cut", lineId: "s-l2:a", start: 0, end: 9 },
      { type: "insert", lineId: "s-l2:a", offset: 9, text: "and" },
    ] } },
    lineCutMap: { "s-l2": "cut" }, lineSongOverrides: { "s-l2:a": true, "s-l2": true }, stageDurations: { "s-l2": 3 },
  });
  const joined = mergeSpeech(divided, speech, "s:s2");
  assert.equal(heard(speech, divided), "#A\nonetwothreeandfivesixseveneightnine");
  assert.equal(heard(speech, joined), heard(speech, divided));
  assert.equal(joined.stageDurations, undefined);

  // The note of a second part that was joined to the first again
  const note = makeCut({ deliveryNoteEdits: { "s:s2": "aside" } });
  assert.equal(splitSpeech(note, speech, "s", 2).deliveryNoteEdits, undefined);
});

test("minutes added to a line stay with the part of it that is still spoken", () => {
  const speech = makeSpeech("s", "A", "O stay and hear|your love");
  const cut = makeCut({
    stageDurations: { "s-l1": 5 },
    speechEdits: { s: { unitId: "s", ops: [{ type: "cut", lineId: "s-l1", start: 0, end: 11 }] } },
  });
  const divided = splitSpeech(cut, speech, "s", 0, 11);
  assert.deepEqual(divided.stageDurations, { "s-l1:b": 5 });
  assert.deepEqual(mergeSpeech(divided, speech, "s:s2").stageDurations, { "s-l1": 5 });
  assert.deepEqual(splitSpeech({ ...cut, speechEdits: {} }, speech, "s", 0, 11).stageDurations, { "s-l1:a": 5 });
});

test("each part around an inline direction can be cut and restored on its own", opts, async () => {
  const speech = (await Promise.all(PLAYS.map(({ id }) => loadPlay(id)))).flatMap(allSpeeches)
    .find((s) => s.lines.filter((l) => l.stageNote).length > 1 && !s.lines[0].stageNote)!;
  const parts = units(speech, makeCut()).filter((u) => u.type === "speech").map((u) => u.id);
  const statuses = (cut: Cut) => resolveUnits(units(speech, cut), cut).filter(isResolvedSpeech).map((r) => r.status);
  assert.ok(parts.length >= 3);

  // A cut saved on the speech reaches every part, however many directions interrupt it
  assert.ok(statuses(makeCut({ cutMap: { [speech.id]: "cut" } })).every((s) => s === "cut"));

  const all = units(speech, makeCut());
  const firstCut = applyCuts(makeCut(), all, [parts[0]]);
  assert.deepEqual(statuses(firstCut), parts.map((_, i) => (i === 0 ? "cut" : "kept")));

  const wholeCut = makeCut({ cutMap: { [speech.id]: "cut" } });
  assert.deepEqual(statuses(restoreUnits(wholeCut, all, [parts[1]])), parts.map((_, i) => (i === 1 ? "kept" : "cut")));
  assert.ok(statuses(restoreUnits(wholeCut, all, parts)).every((s) => s === "kept"));
});

test("restore brings back lines cut by a Word import and words cut with the Cut tool", opts, async () => {
  const speech = allSpeeches(await loadPlay("Ham")).find((s) => s.lines.length > 5)!;
  const [a, b] = speech.lines;
  const cut = makeCut({
    lineCutMap: { [a.id]: "cut" },
    speechEdits: { [speech.id]: { unitId: speech.id, ops: [
      { type: "cut", lineId: b.id, start: 0, end: 4 },
      { type: "insert", lineId: b.id, offset: 4, text: "new " },
    ] } },
  });
  const restored = restoreUnits(cut, [speech], [speech.id]);
  assert.equal(restored.lineCutMap, undefined);
  assert.deepEqual(restored.speechEdits?.[speech.id].ops.map((op) => op.type), ["insert"]);
  assert.equal(restoreUnits(makeCut(), [speech], [speech.id]).cutMap[speech.id], undefined);
});
