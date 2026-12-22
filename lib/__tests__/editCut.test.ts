import assert from "node:assert/strict";
import test from "node:test";
import type { Speech } from "@/types/play";
import type { Cut } from "@/types/project";
import { applyCuts, insertItem, mergeSpeech, removeInserted, restoreUnits, splitSpeech } from "@/lib/cuts/editCut";
import { expandScene } from "@/lib/cuts/expandUtils";
import { isResolvedSpeech, resolveUnits } from "@/lib/cuts/sceneUnits";
import { allSpeeches, loadPlay, makeCut, PLAYS, skipWithoutTexts } from "./helpers";

const opts = { skip: skipWithoutTexts };

const units = (speech: Speech, cut: Cut) => expandScene([speech], cut, []);

/** Every spoken letter with its speaker: what the audience hears, however it is divided. */
function heard(speech: Speech, cut: Cut): string {
  return resolveUnits(units(speech, cut), cut)
    .flatMap((r) => (isResolvedSpeech(r) ? r.keptLines.map((l) => `${r.speakers}|${l.text.replace(/\s+/g, "")}`) : []))
    .reduce<string[]>((out, item) => {
      const [who, text] = item.split("|");
      if (out.at(-2) === who) out[out.length - 1] += text;
      else out.push(who, text);
      return out;
    }, []).join("\n");
}

/** Repeatable pseudo-random numbers, so a failure can be reproduced from its seed. */
function randomFrom(seed: number) {
  let state = seed;
  return (max: number) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor((state / 2147483648) * max);
  };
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
  let cut = insertItem(makeCut(), { speech: line });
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

  let cut = insertItem(makeCut(), sd("drum", speech.id));
  cut = insertItem(cut, sd("trumpet", "drum"));
  cut = insertItem(cut, say("line", "drum"));
  assert.deepEqual(order(cut), ["drum", "line", "trumpet"]);
  cut = removeInserted(cut, "drum");
  assert.deepEqual(order(cut), ["line", "trumpet"]);
});

test("an insertion from an older version stays after the whole speech", opts, async () => {
  const speech = allSpeeches(await loadPlay("Ham")).find((s) => s.lines.some((l) => l.stageNotePre))!;
  const saved = { id: "i1", afterUnitId: speech.id, characterId: "#Horatio_Ham", lines: [{ id: "i1_0", text: "Ay." }] };
  assert.equal(units(speech, makeCut({ insertions: { i1: saved } })).at(-1)!.id, "i1");
  const ids = units(speech, insertItem(makeCut(), { speech: saved })).map((u) => u.id);
  assert.equal(ids[ids.indexOf(speech.id) + 1], "i1");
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
