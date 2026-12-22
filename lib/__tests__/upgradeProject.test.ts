import assert from "node:assert/strict";
import test from "node:test";
import { isResolvedSpeech, resolveScene, savedStatus } from "@/lib/cuts/sceneUnits";
import { importProjectFromJson } from "@/lib/project/projectIO";
import { REDIVIDED } from "@/lib/project/upgradeProject";
import type { EditOp } from "@/types/edit";
import type { Cut } from "@/types/project";
import type { Play } from "@/types/play";
import { loadPlay, makeCut, skipWithoutTexts } from "./helpers";

const opts = { skip: skipWithoutTexts };

/** A cut as the app opens it from a file saved by version 1. */
function open(playId: string, cut: Cut): Cut {
  return importProjectFromJson(JSON.stringify({
    version: 1, id: "p", playId, playTitle: playId, actors: [], assignments: [], cuts: [cut],
    activeCutId: cut.id, createdAt: "x", updatedAt: "x",
  })).cuts[0];
}

/** What is left of one speech, by line number, with the characters who say each line. */
function whatIsLeft(play: Play, cut: Cut, speechId: string) {
  const scene = play.acts.flatMap((a) => a.scenes).find((s) => s.units.some((u) => u.id === speechId))!;
  const units = resolveScene(scene, cut, play.castList);
  const lines: Record<number, string> = {};
  const speakers: Record<number, string> = {};
  for (const r of units) {
    if (!isResolvedSpeech(r) || r.unit.id.split(":")[0] !== speechId) continue;
    for (const { line, text } of r.keptLines) {
      lines[line.ftln] = [lines[line.ftln], text.trim()].filter(Boolean).join(" ");
      speakers[line.ftln] = r.speakers.join();
    }
  }
  return { lines, speakers, unitIds: units.map((r) => r.unit.id) };
}

const redivided = Object.entries(REDIVIDED).flatMap(([playId, changes]) => changes.map((change) => ({ playId, ...change })));

test("speeches cut in a project saved by version 1 lose the same lines", opts, async () => {
  for (const { playId, before } of redivided) {
    const play = await loadPlay(playId);
    const speechId = before[0][0].split(":")[0];
    const whole = whatIsLeft(play, makeCut(), speechId).lines;
    for (const [partId] of before) {
      const cut = makeCut({ cutMap: { [partId]: "cut" } });
      const expected = Object.fromEntries(Object.entries(whole).filter(([line]) => {
        const part = before.find(([, first, last]) => first <= +line && +line <= last);
        return !part || savedStatus(cut, part[0]) === "kept";
      }));
      assert.deepEqual(whatIsLeft(play, open(playId, cut), speechId).lines, expected, partId);
    }
  }
});

test("words cut in a project saved by version 1 stay cut where the text is read differently now", opts, async () => {
  // Offsets are those of version 1, which had Malvolio's letter as a single line of 837 characters
  const cases: Array<[playId: string, unitId: string, op: EditOp & { type: "cut" }, line: number, left: string]> = [
    ["TN", "sp-1170:sn4", { type: "cut", lineId: "ftln-1174", start: 0, end: 36 }, 1174, "In my"],
    ["TN", "sp-1170:sn4", { type: "cut", lineId: "ftln-1174", start: 0, end: 47 }, 1175, "I am above thee, but be not afraid of greatness."],
    ["TN", "sp-1166", { type: "cut", lineId: "ftln-1166", start: 8, end: 17 }, 1166, "And then behind."],
    ["AYL", "sp-1160:sn8", { type: "cut", lineId: "ftln-1168", start: 23, end: 27 }, 1168, "Support him by the arm. me your hand,"],
    ["LLL", "sp-2391:sn1", { type: "cut", lineId: "ftln-2392", start: 17, end: 20 }, 2392, "You gave me this. take it, sir, again."],
    ["MND", "sp-2119:sn20:sn3", { type: "cut", lineId: "ftln-2142", start: 0, end: 7 }, 2142, "adieu, adieu."],
  ];
  for (const [playId, unitId, op, line, left] of cases) {
    const cut = open(playId, makeCut({ speechEdits: { [unitId]: { unitId, ops: [op] } } }));
    const { lines } = whatIsLeft(await loadPlay(playId), cut, unitId.split(":")[0]);
    assert.equal(lines[line].replace(/\s+/g, " "), left, `${playId} ${op.lineId}`);
  }
});

test("a line cut in a project saved by version 1 is cut in full when it is several lines now", opts, async () => {
  const cut = open("TN", makeCut({ lineCutMap: { "ftln-1174": "cut" } }));
  const { lines } = whatIsLeft(await loadPlay("TN"), cut, "sp-1170");
  assert.deepEqual([lines[1173], lines[1174], lines[1190]], ["Soft, here follows prose.", undefined, undefined]);
  assert.match(lines[1191], /^Daylight/);
});

test("a speech given to someone else in version 1 stays theirs, and what was added after it stays after it", opts, async () => {
  const play = await loadPlay("MND");
  const cut = open("MND", makeCut({
    speechReassignments: { "sp-1488": ["#Oberon_MND"] },
    insertedSDs: { sd: { id: "sd", afterUnitId: "sp-1488", text: "He goes.", characters: [] } },
  }));
  const { speakers, unitIds } = whatIsLeft(play, cut, "sp-1488");
  assert.deepEqual(new Set(Object.values(speakers)), new Set(["#Oberon_MND"]));
  assert.equal(unitIds[unitIds.indexOf("sd") - 1], "sp-1488:sn4");
});
