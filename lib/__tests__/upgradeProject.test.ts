import assert from "node:assert/strict";
import test from "node:test";
import { isResolvedSpeech, resolveScene, savedStatus } from "@/lib/cuts/sceneUnits";
import { importProjectFromJson } from "@/lib/project/projectIO";
import { REDIVIDED } from "@/lib/project/upgradeProject";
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

test("words cut and added in a project saved by version 1 stay in place", opts, async () => {
  for (const { playId, before, spaceAt } of redivided) {
    const play = await loadPlay(playId);
    const speechId = before[0][0].split(":")[0];
    const whole = whatIsLeft(play, makeCut(), speechId).lines;
    for (const [unitId, first, last] of before) {
      for (let line = first; line <= last; line++) {
        if (!whole[line]) continue;
        const lineId = `ftln-${String(line).padStart(4, "0")}`;
        // The last word, as version 1 counted characters
        const end = whole[line].length - (spaceAt && line === first ? 1 : 0);
        const start = end - whole[line].match(/\S+$/)![0].length;
        const cut = makeCut({ speechEdits: { [unitId]: { unitId, ops: [
          { type: "cut", lineId, start, end }, { type: "insert", lineId, offset: 0, text: "Now " },
        ] } } });
        const expected = `Now ${whole[line].replace(/\s*\S+$/, "")}`;
        assert.equal(whatIsLeft(play, open(playId, cut), speechId).lines[line], expected, `${playId} ${lineId}`);
      }
    }
  }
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
