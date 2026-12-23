import assert from "node:assert/strict";
import test from "node:test";
import { findSongsAndDances } from "@/components/Dashboard/SceneDashboard";
import { continuedUnitId } from "@/lib/cuts/expandUtils";
import { isResolvedSpeech, resolveScene } from "@/lib/cuts/sceneUnits";
import { buildEditIndex } from "@/lib/cuts/scriptIndex";
import { buildSceneView } from "@/lib/cuts/scriptView";
import { computeStageTime } from "@/lib/cuts/StageTimeEngine";
import { PLAYS } from "@/lib/folger/FolgerClient";
import { CHANGED_SINCE_2, CHANGED_SPEECHES } from "@/lib/project/changedSpeeches";
import { importProjectFromJson } from "@/lib/project/projectIO";
import { getEffectiveSceneOrder } from "@/lib/project/projectUtils";
import { SPEECHES_WITH_DIRECTIONS } from "@/lib/project/speechesWithDirections";
import type { EditOp } from "@/types/edit";
import type { Cut, Project } from "@/types/project";
import type { Play } from "@/types/play";
import { loadPlay, makeCut, skipWithoutTexts } from "./helpers";

const opts = { skip: skipWithoutTexts };

/** A project as the app opens it from a file saved by version 1. */
function openProject(playId: string, cut: Cut, cast: Partial<Project> = {}): Project {
  return importProjectFromJson(JSON.stringify({
    version: 1, id: "p", playId, playTitle: playId, actors: [], assignments: [], cuts: [cut],
    activeCutId: cut.id, createdAt: "x", updatedAt: "x", ...cast,
  }));
}

const open = (playId: string, cut: Cut): Cut => openProject(playId, cut).cuts[0];

/** Word edits as they are saved, by unit id. */
const edits = (ops: Record<string, EditOp[]>): Cut["speechEdits"] => (
  Object.fromEntries(Object.entries(ops).map(([unitId, list]) => [unitId, { unitId, ops: list }]))
);
const cutWords = (lineId: string, start: number, end: number): EditOp => ({ type: "cut", lineId, start, end });

/** What is left of one speech, by line number, with the characters who say each line. */
function whatIsLeft(play: Play, cut: Cut, speechId: string) {
  const scene = play.acts.flatMap((a) => a.scenes).find((s) => s.units.some((u) => u.id === speechId))!;
  const units = resolveScene(scene, cut, play.castList);
  const lines: Record<number, string> = {};
  const speakers: Record<number, string> = {};
  const notes: Record<string, string> = {};
  for (const r of units) {
    if (!isResolvedSpeech(r) || r.unit.id.split(":")[0] !== speechId) continue;
    if (r.deliveryNote) notes[r.unit.id] = r.deliveryNote;
    for (const { line, text } of r.keptLines) {
      lines[line.ftln] = [lines[line.ftln], text.trim()].filter(Boolean).join(" ");
      speakers[line.ftln] = r.speakers.join();
    }
  }
  return { lines, speakers, notes, unitIds: units.map((r) => r.unit.id) };
}

/** Parts that version 1 gave some speeches, with their first and last line. Their directions are elsewhere now. */
const OLD_PARTS: Array<[playId: string, parts: Array<[id: string, first: number, last: number]>]> = [
  ["MND", [["sp-1488", 1488, 1503]]],
  ["MND", [["sp-2084-p0", 2084, 2092], ["sp-2084-p0:sn8", 2093, 2098], ["sp-2084-p0:sn8:sn6", 2099, 2100]]],
  ["MND", [["sp-2119", 2119, 2138], ["sp-2119:sn20", 2139, 2141], ["sp-2119:sn20:sn3", 2142, 2142]]],
  ["LLL", [["sp-2391", 2391, 2391], ["sp-2391:sn1", 2392, 2392]]],
  ["LLL", [["sp-2396", 2396, 2397], ["sp-2396:sn2", 2398, 2398]]],
  ["LLL", [["sp-2400", 2400, 2414], ["sp-2400:sn13", 2415, 2424]]],
  ["Cym", [["sp-3736", 3736, 3746], ["sp-3736:sn3", 3747, 3752], ["sp-3736:sn3:sn5", 3753, 3755]]],
  ["TN", [["sp-1170", 1170, 1173], ["sp-1170:sn4", 1174, 1204], ["sp-1170:sn4:sn15", 1205, 1210]]],
];

test("speeches cut in a project saved by version 1 lose the same lines", opts, async () => {
  for (const [playId, parts] of OLD_PARTS) {
    const play = await loadPlay(playId);
    const speechId = parts[0][0];
    const whole = whatIsLeft(play, makeCut(), speechId).lines;
    for (const [partId] of parts) {
      const cut = makeCut({ cutMap: { [partId]: "cut" } });
      // A part after a direction was cut with the part just before it, but not with the one before that
      const expected = Object.fromEntries(Object.entries(whole).filter(([line]) => {
        const part = parts.find(([, first, last]) => first <= +line && +line <= last);
        return !part || (part[0] !== partId && continuedUnitId(part[0]) !== partId);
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
    ["AYL", "sp-1160:sn8", { type: "cut", lineId: "ftln-1168", start: 11, end: 31 }, 1168, "Support him your hand,"],
    ["LLL", "sp-2391:sn1", { type: "cut", lineId: "ftln-2392", start: 17, end: 20 }, 2392, "You gave me this. take it, sir, again."],
    ["MND", "sp-2119:sn20:sn3", { type: "cut", lineId: "ftln-2142", start: 0, end: 7 }, 2142, "adieu, adieu."],
    // ") An honest, willing, kind fellow": the bracket belongs to the direction before it, "(Rugby exits.)"
    ["Wiv", "sp-0435:sn2", { type: "cut", lineId: "ftln-0437", start: 0, end: 13 }, 437, "fire. willing, kind fellow"],
    ["Wiv", "sp-0435:sn2", { type: "cut", lineId: "ftln-0437", start: 5, end: 13 }, 437, "fire. An willing, kind fellow"],
    // This song was one line, with its line breaks, the direction "Strew flowers." and a page heading in it
    ["TNK", "sp-0034", { type: "cut", lineId: "sp-0034-lb-0", start: 0, end: 747 }, 52, "The crow, the sland’rous cuckoo, nor"],
    ["TNK", "sp-0034", { type: "cut", lineId: "sp-0034-lb-0", start: 0, end: 759 }, 52, "the sland’rous cuckoo, nor"],
    // "The cry’s À Palamon." has quotation marks now, which go with the words next to them
    ["TNK", "sp-3109", { type: "cut", lineId: "ftln-3109", start: 0, end: 10 }, 3109, "“À Palamon.”"],
    ["TNK", "sp-3109", { type: "cut", lineId: "ftln-3109", start: 10, end: 20 }, 3109, "The cry’s"],
    // The speaker's name stood in this one: "SCHOOLMASTER Ladies, if we have been merry"
    ["TNK", "sp-1767", { type: "cut", lineId: "sp-1767-lb-0", start: 0, end: 12 }, 1767, "Ladies, if we have been merry"],
    ["TNK", "sp-1767", { type: "cut", lineId: "sp-1767-lb-0", start: 13, end: 19 }, 1767, ", if we have been merry"],
    // "How well my comfort vvz revived", "Go av, good night" and "my grief ’s ’s so great" were wrong in the source
    ["Rom", "sp-2007", { type: "cut", lineId: "ftln-2007", start: 24, end: 31 }, 2007, "How well my comfort is by this!"],
    ["Rom", "sp-2008", { type: "cut", lineId: "ftln-2008", start: 7, end: 17 }, 2008, "Go hence, — and here stands all your state:"],
    ["Rom", "sp-2008", { type: "cut", lineId: "ftln-2008", start: 0, end: 5 }, 2008, ", good night— and here stands all your state:"],
    ["Jn", "sp-0980-p1", { type: "cut", lineId: "ftln-0984", start: 27, end: 47 }, 984, "Let kings assemble, for my"],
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

test("splits of a project saved by version 1 stay where they were in the repaired text", opts, async () => {
  const play = await loadPlay("TNK");
  const parts = (cut: Cut, speechId: string) => resolveScene(play.acts.flatMap((act) => act.scenes).find((s) => s.units.some((u) => u.id === speechId))!, cut, play.castList)
    .flatMap((r) => {
      if (r.unit.id !== speechId && !r.unit.id.startsWith(`${speechId}:`) && !cut.insertions?.[r.unit.id] && !(r.unit.type === "stage" && r.unit.inlineSpeechId?.startsWith(speechId))) return [];
      return [isResolvedSpeech(r) ? r.keptLines.map((l) => l.text).join(" ").replace(/\s+/g, " ").trim() : `[${r.unit.type === "stage" ? r.unit.text : ""}]`];
    });
  // Before "Strew flowers. ACT 1. SC. 1", the direction and page heading that stood in the song, and inside the heading
  for (const offset of [575, 591, 608]) {
    const cut = open("TNK", makeCut({
      speechSplits: { "sp-0034": { splitAtLineIndex: 0, splitAtWordOffset: offset } }, cutMap: { "sp-0034": "cut", "sp-0034:s2": "kept" },
      speechEdits: { "sp-0034:s2": { unitId: "sp-0034:s2", ops: [{ type: "insert", lineId: "sp-0034-lb-0:b", offset: 612 - offset, text: "Now " }] } },
    }));
    assert.match(parts(cut, "sp-0034").at(-1)!, /^Now Blessing their sense/, `${offset}`);
    assert.ok(parts(cut, "sp-0034").some((text) => text.startsWith("[Strew flowers")), `${offset}`);
  }
  // Between the stray name and the first word
  const stray = open("TNK", makeCut({ speechSplits: { "sp-1767": { splitAtLineIndex: 0, splitAtWordOffset: 13 } }, cutMap: { "sp-1767": "cut", "sp-1767:s2": "kept" } }));
  assert.deepEqual([stray.speechSplits, parts(stray, "sp-1767")[0].slice(0, 22)], [undefined, "Ladies, if we have bee"]);
  // Where a direction is now: "You make my faith reel. [To Emilia.] Say I felt"
  const answered = open("TNK", makeCut({
    speechSplits: { "sp-2060": { splitAtLineIndex: 0, splitAtWordOffset: 24 } }, cutMap: { "sp-2060:s2": "kept" },
    insertions: { added: { id: "added", afterUnitId: "sp-2060", characterId: "#Emilia_TNK", lines: [{ id: "ins_added_0", text: "Thank you, sir." }] } },
  }));
  const shown = parts(answered, "sp-2060").filter((text) => !text.startsWith("["));
  assert.deepEqual(shown.map((text) => text.slice(0, 10)), ["You make m", "Thank you,", "Say I felt"]);
});

test("what a project saved by version 1 has on the repaired text goes with the right words", opts, async () => {
  const play = await loadPlay("TNK");
  // Four lines are new at the start of this speech
  const given = open("TNK", makeCut({ speechReassignments: { "sp-1785": ["#Boy_TNK"] } }));
  assert.ok(play.acts.flatMap((act) => act.scenes).flatMap((scene) => resolveScene(scene, given, play.castList))
    .filter((r) => isResolvedSpeech(r) && r.unit.id.split(":")[0] === "sp-1785")
    .every((r) => isResolvedSpeech(r) && r.speakers.join() === "#Boy_TNK"));
  // "O , sir" had a space before the comma
  const added = open("TNK", makeCut({ speechEdits: { "sp-2983": { unitId: "sp-2983", ops: [{ type: "insert", lineId: "ftln-2983", offset: 2, text: "good " }] } } }));
  assert.match(whatIsLeft(play, added, "sp-2983").lines[2983], /^O good ?, sir/);
  // Two lines are one line now
  const sung = open("TNK", makeCut({ lineSongOverrides: { "ftln-2983": true, "ftln-2984": true }, stageDurations: { "ftln-2983": 2, "ftln-2984": 3 } }));
  assert.deepEqual([sung.lineSongOverrides, sung.stageDurations], [{ "ftln-2983": true }, { "ftln-2983": 5 }]);
  const half = open("TNK", makeCut({ lineSongOverrides: { "ftln-2983": true, "ftln-2984": false }, stageDurations: { "ftln-2983": 2, "ftln-2984": 3 } }));
  assert.deepEqual([half.lineSongOverrides, half.stageDurations], [{ "ftln-2983": true }, { "ftln-2983": 2 }]);
  // Cutting words that are gone cuts nothing
  const heading = open("TNK", makeCut({ speechEdits: { "sp-0034": { unitId: "sp-0034", ops: [{ type: "cut", lineId: "sp-0034-lb-0", start: 575, end: 611 }] } } }));
  assert.equal(heading.speechEdits, undefined);
});

test("a line that version 1 read as two is cut only as far as it was cut", opts, async () => {
  const play = await loadPlay("TNK");
  const left = (saved: Partial<Cut>, speechId: string) => {
    const { lines, unitIds } = whatIsLeft(play, open("TNK", makeCut(saved)), speechId);
    return { lines, parts: unitIds.filter((id) => id.startsWith(speechId)) };
  };
  // "O, sir, you would fain | be nibbling."
  const whole = "O, sir, you would fain be nibbling.";
  assert.equal(left({}, "sp-2983").lines[2983], whole);
  assert.equal(left({ lineCutMap: { "ftln-2983": "cut" } }, "sp-2983").lines[2983], "be nibbling.");
  assert.equal(left({ lineCutMap: { "ftln-2984": "cut" } }, "sp-2983").lines[2983], "O, sir, you would fain");
  assert.deepEqual(left({ lineCutMap: { "ftln-2983": "cut", "ftln-2984": "cut" } }, "sp-2983").lines, {});
  // Divided between the two, with the first part cut
  const divided = left({ speechSplits: { "sp-2983": { splitAtLineIndex: 1 } }, cutMap: { "sp-2983": "cut", "sp-2983:s2": "kept" } }, "sp-2983");
  assert.deepEqual([divided.lines[2983], divided.parts], ["be nibbling.", ["sp-2983", "sp-2983:s2"]]);
  // "Taste to you all. [To Jailer.] Ah ha, my friend, my | friend,"
  assert.equal(left({ lineCutMap: { "ftln-3228": "cut" } }, "sp-3227").lines[3228], "friend,");
});

test("words that version 1 did not have are cut only with the rest of their speech", opts, async () => {
  for (const { id } of PLAYS) assert.deepEqual(open(id, makeCut()).cutMap, {}, id);
  // The Schoolmaster's blessing, "May the stag thou hunt'st stand long", is a part of its own before the others leave
  const play = await loadPlay("TNK");
  assert.equal(whatIsLeft(play, open("TNK", makeCut()), "sp-1785").lines[1785], "May the stag thou hunt’st stand long,");
  assert.deepEqual(whatIsLeft(play, open("TNK", makeCut({ cutMap: { "sp-1785": "cut" } })), "sp-1785").lines, {});
  // Of two lines, only the first is cut. The blessing stands before it.
  const firstCut = makeCut({ speechSplits: { "sp-1785": { splitAtLineIndex: 1 } }, cutMap: { "sp-1785": "cut", "sp-1785:s2": "kept" } });
  assert.deepEqual(whatIsLeft(play, open("TNK", firstCut), "sp-1785").lines, { 1790: "You have danced rarely, wenches." });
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

test("a second split of a speech, which version 1 saved but never showed, stays without effect", opts, async () => {
  // "To be or not to be" split after line 5, its second part given to Horatio and cut from line 13 to the end
  const cut = open("Ham", makeCut({
    speechSplits: { "sp-1762": { splitAtLineIndex: 5 }, "sp-1762:s2": { splitAtLineIndex: 3 } },
    speechReassignments: { "sp-1762:s2": ["#Horatio_Ham"] },
    speechEdits: edits({ "sp-1762:s2": Array.from({ length: 23 }, (_, i) => cutWords(`ftln-${1774 + i}`, 0, 99)) }),
  }));
  const { lines, speakers } = whatIsLeft(await loadPlay("Ham"), cut, "sp-1762");
  assert.deepEqual(Object.keys(lines).map(Number), Array.from({ length: 12 }, (_, i) => 1762 + i));
  assert.deepEqual([speakers[1766], speakers[1767], speakers[1773]], ["#Hamlet_Ham", "#Horatio_Ham", "#Horatio_Ham"]);
});

test("additions that version 1 saved but never showed do not turn up", opts, async () => {
  const speech = (id: string, afterUnitId: string) => ({ id, afterUnitId, characterId: "#Imogen_Cym", lines: [{ id: `${id}_0`, text: id }] });
  const direction = (id: string, afterUnitId: string) => ({ id, afterUnitId, text: id, characters: [] });
  const cut = open("Cym", makeCut({
    speechSplits: { "sp-0906-p1": { splitAtLineIndex: 1 } },
    insertions: {
      a: speech("a", "sp-0906-p1:s2"), b: speech("b", "sp-0906-p0"),
      afterAddition: speech("afterAddition", "a"), afterDirection: speech("afterDirection", "c"),
      insideSpeech: speech("insideSpeech", "ftln-0910:sd"), afterMerge: speech("afterMerge", "sp-0903:s2"),
    },
    insertedSDs: {
      c: direction("c", "a"), d: direction("d", "sp-0906-p1:s2:sn2"),
      second: direction("second", "c"), afterHidden: direction("afterHidden", "afterAddition"),
    },
  }));
  const { unitIds } = whatIsLeft(await loadPlay("Cym"), cut, "sp-0906-p1");
  assert.deepEqual(unitIds.filter((id) => /^[a-z]+$/i.test(id)), ["b", "d", "a", "c"]);
});

test("a stage direction added where version 1 divided a scene stays above the division", opts, async () => {
  const play = await loadPlay("Mac");
  const scene = play.acts[0].scenes[2];
  const { id } = scene.units[3];
  const direction = (sdId: string, afterUnitId: string) => ({ id: sdId, afterUnitId, text: sdId, characters: [] });
  const cut = open("Mac", makeCut({
    insertedSDs: { bell: direction("bell", id), thunder: direction("thunder", id) },
    insertions: { speech: { id: "speech", afterUnitId: id, characterId: "#Macbeth_Mac", lines: [{ id: "l", text: "So please you" }] } },
    sceneSubdivisions: { [scene.id]: [{ id: "d", afterUnitId: id }] },
  }));
  const order = buildSceneView(scene, cut, play.castList).map((item) => (item.type === "divider" ? "PART" : item.id));
  assert.deepEqual(order.slice(3, 8), [id, "bell", "thunder", "PART", "speech"]);
});

test("a split made in version 1 stays between the same words", opts, async () => {
  // Lady Macbeth's speech with the letter: version 1 left out the letter, 14 lines
  const mac = open("Mac", makeCut({
    speechSplits: { "sp-0332-p0": { splitAtLineIndex: 11 } },
    speechReassignments: { "sp-0332-p0:s2": ["#WITCHES.1_Mac"] },
    speechEdits: edits({ "sp-0332-p0": [cutWords("ftln-0348", 0, 44)] }),
  }));
  const letter = whatIsLeft(await loadPlay("Mac"), mac, "sp-0332-p0");
  const witch = Object.keys(letter.speakers).filter((line) => letter.speakers[+line] === "#WITCHES.1_Mac").map(Number);
  assert.deepEqual(witch, [360, 361, 362, 363, 364]);
  assert.equal(letter.lines[348], undefined);
  assert.ok(letter.lines[332]);

  // Malvolio's letter was a single line. This splits it before "Go to, thou art made".
  const tn = open("TN", makeCut({
    speechSplits: { "sp-1170": { splitAtLineIndex: 4, splitAtWordOffset: 611 } },
    speechReassignments: { "sp-1170:s2:sn0": ["#Fabian_TN"] },
  }));
  const malvolio = whatIsLeft(await loadPlay("TN"), tn, "sp-1170");
  const fabian = Object.keys(malvolio.speakers).filter((line) => malvolio.speakers[+line] === "#Fabian_TN");
  assert.match(malvolio.lines[+fabian[0]], /Go to, thou art made/);
});

test("a line with a direction inside that version 1 split between two words keeps what each part had", opts, async () => {
  // "I prithee, call me. (Lady exits.) Sleep | hath seized me wholly." Version 1 showed the direction twice
  // and called what follows the second one "sp-0906-p1:s2:sn0".
  const cut = open("Cym", makeCut({
    speechSplits: { "sp-0906-p1": { splitAtLineIndex: 3, splitAtWordOffset: 6 } },
    speechReassignments: { "sp-0906-p1:s2:sn0": ["#Iachimo_Cym"] },
    speechEdits: edits({ "sp-0906-p1:s2:sn0": [cutWords("ftln-0910:b", 0, 5)] }),
  }));
  const { lines, speakers } = whatIsLeft(await loadPlay("Cym"), cut, "sp-0906-p1");
  assert.equal(lines[910], "I prithee, call me. Sleep seized me wholly.");
  assert.deepEqual([speakers[909], speakers[912]], ["#Imogen_Cym", "#Iachimo_Cym"]);
});

/** Where the parts of a scene end and the pause there, as the script shows them. */
function divisions(play: Play, cut: Cut, sceneId: string) {
  const scene = play.acts.flatMap((a) => a.scenes).find(({ id }) => id === sceneId)!;
  const view = buildSceneView(scene, cut, play.castList);
  return view.flatMap((item, i) => (item.type === "divider" ? [[view[i - 1].id, item.pause?.minutes]] : []));
}

const thunder = (afterUnitId: string) => ({ thunder: { id: "thunder", afterUnitId, text: "Thunder", characters: [] } });

test("work left over from a split that was removed does not replace the work on the split that is there", opts, async () => {
  // "On him, on him! | Look you how pale he glares." The speech was split elsewhere before: "sp-2578:s2:sn0" is from then
  const cut = open("Ham", makeCut({
    speechSplits: { "sp-2578": { splitAtLineIndex: 0, splitAtWordOffset: 9 } },
    speechEdits: edits({ "sp-2578:s2:sn0": [cutWords("ftln-2580", 0, 6)], "sp-2578:s2": [cutWords("ftln-2579", 0, 50)] }),
    speechReassignments: { "sp-2578:s2:sn0": ["#Gertrude_Ham"], "sp-2578:s2": ["#Horatio_Ham"] },
    insertedSDs: thunder("sp-2578:s2:sn0"),
  }));
  const { lines, speakers, unitIds } = whatIsLeft(await loadPlay("Ham"), cut, "sp-2578");
  assert.equal(lines[2579], undefined);
  assert.match(lines[2580], /^Would make them capable\. Do not/);
  assert.equal(speakers[2578], "#Horatio_Ham");
  assert.ok(!unitIds.includes("thunder"));
});

test("a direction added after a part that a later split took away does not turn up", opts, async () => {
  const shows = async (splitAtLineIndex: number) => {
    const cut = open("Ham", makeCut({ speechSplits: { "sp-2578": { splitAtLineIndex } }, insertedSDs: thunder("sp-2578:sn2") }));
    return whatIsLeft(await loadPlay("Ham"), cut, "sp-2578").unitIds.includes("thunder");
  };
  assert.equal(await shows(1), false);
  assert.equal(await shows(4), true, "after this split, the part before it is still there");
});

test("what was done to words that version 1 printed twice does not reach the words after them", opts, async () => {
  // "Let them come in. (Gentleman exits.) I do | not know": version 1 began the second part with the words
  // and the direction once more
  const play = await loadPlay("Ham");
  const saved = (work: Partial<Cut>) => open("Ham", makeCut({
    speechSplits: { "sp-3148": { splitAtLineIndex: 0, splitAtWordOffset: 5 } }, ...work,
  }));
  const { lines, speakers } = whatIsLeft(play, saved({
    speechEdits: edits({ "sp-3148:s2": [cutWords("ftln-3148:b", 0, 17)] }),
    speechReassignments: { "sp-3148:s2": ["#Laertes_Ham"] },
  }), "sp-3148");
  assert.equal(lines[3148], "Let them come in. I do not");
  assert.equal(speakers[3149], "#Horatio_Ham");
  for (const afterUnitId of ["sp-3148:s2", "ftln-3148:b:sd"]) {
    const { unitIds } = whatIsLeft(play, saved({ insertedSDs: thunder(afterUnitId) }), "sp-3148");
    const at = unitIds.indexOf("thunder");
    assert.deepEqual(unitIds.slice(at - 1, at + 2), ["sp-3148:sn0", "thunder", "sp-3148:s2"], afterUnitId);
  }
});

test("words that version 1 printed twice stay once when the first printing was cut", opts, async () => {
  // Hamlet 1.2, split before "very": "I am very glad to see you. (To Barnardo.) Good even, sir."
  const saved = (ops: EditOp[], second: EditOp[] = []) => open("Ham", makeCut({
    speechSplits: { "sp-0363": { splitAtLineIndex: 0, splitAtWordOffset: 5 } }, cutMap: { "sp-0363:s2": "kept" },
    speechEdits: { "sp-0363": { unitId: "sp-0363", ops }, "sp-0363:s2": { unitId: "sp-0363:s2", ops: second } },
  }));
  const play = await loadPlay("Ham");
  const cutWords = (half: string): EditOp => ({ type: "cut", lineId: `ftln-0363:${half}`, start: 0, end: 26 });
  const isSpoken = (cut: Cut) => play.acts[0].scenes.flatMap((scene) => resolveScene(scene, cut, play.castList))
    .some((r) => isResolvedSpeech(r) && r.unit.id.split(":")[0] === "sp-0363" && r.keptLines.some((l) => l.text.includes("glad to see you")));
  assert.deepEqual([saved([cutWords("a")]), saved([], [cutWords("b")]), saved([cutWords("a")], [cutWords("b")])].map(isSpoken), [true, true, false]);
});

/** Romeo and Juliet 2.4: "of his skains-mates. (To Peter.) And | thou must stand", with the words before the direction twice */
const divideNurse = (work: Partial<Cut>, splitAtWordOffset = 4) => open("Rom", makeCut({
  speechSplits: { "sp-1281": { splitAtLineIndex: 4, splitAtWordOffset } }, ...work,
}));

test("words and notes added to words that version 1 printed twice are not lost", opts, async () => {
  const added = (lineId: string, offset: number, text: string) => edits({ "sp-1281:s2": [{ type: "insert", lineId, offset, text }] });
  const { lines, notes } = whatIsLeft(await loadPlay("Rom"), divideNurse({
    speechEdits: added("ftln-1285:b", 7, "old "), deliveryNoteEdits: { "sp-1281:s2": "aside" },
  }), "sp-1281");
  assert.equal(lines[1285], "of his old skains-mates. And thou must stand");
  assert.deepEqual(notes, { "sp-1281:s2": "aside" });
});

test("what was done to only one or to both of the printings of the same words is done once", opts, async () => {
  const play = await loadPlay("Rom");
  const add = (lineId: string, offset: number, text: string): EditOp => ({ type: "insert", lineId, offset, text });
  const line = (first: EditOp[], second: EditOp[], cutMap: Cut["cutMap"] = {}) => whatIsLeft(play, divideNurse({
    speechEdits: edits({ "sp-1281": first, "sp-1281:s2": second }), cutMap,
  }), "sp-1281").lines[1285];
  const [a, b] = ["ftln-1285:a", "ftln-1285:b"];
  assert.equal(line([add(a, 7, "dear ")], [add(b, 7, "dear ")]), "of his dear skains-mates. And thou must stand");
  assert.equal(line([], [add(b, 7, "dear "), add(b, 7, "old ")]), "of his dear old skains-mates. And thou must stand");
  assert.equal(line([cutWords(a, 7, 19), add(a, 7, "cut-throats")], [cutWords(b, 7, 19), add(b, 7, "cut-throats")]),
    "of his cut-throats. And thou must stand");
  // Cut in the first printing only: version 1 still had them in the second
  assert.equal(line([cutWords(a, 0, 20)], [add(b, 7, "dear ")]), "of his dear skains-mates. And thou must stand");
  assert.equal(line([], [cutWords(b, 0, 7)], { "sp-1281": "cut" }), "skains-mates. thou must stand");
  assert.equal(line([], [add(b, 7, "dear ")], { "sp-1281:s2": "cut" }), "of his skains-mates. And");
  assert.equal(line([cutWords(a, 0, 20)], [cutWords(b, 0, 20)]), "And thou must stand");
});

test("new words for a direction that version 1 printed twice are kept, whichever printing has them", opts, async () => {
  const play = await loadPlay("Rom");
  const angrily = "To Peter, angrily.";
  for (const id of ["ftln-1285:a:sd", "ftln-1285:b:sd"]) {
    const cut = divideNurse({ sdTextEdits: { [id]: angrily } });
    const shown = whatIsLeft(play, cut, "sp-1281").unitIds.map((unitId) => cut.sdTextEdits?.[unitId]).filter(Boolean);
    assert.deepEqual(shown, [angrily], id);
  }
});

test("two directions that version 1 had as one go together when that one was cut or worded anew", opts, async () => {
  const shown = async (playId: string, lineId: string, cut: Partial<Cut>) => {
    const scene = (await loadPlay(playId)).acts.flatMap((a) => a.scenes)
      .find((s) => s.units.some((u) => u.type === "speech" && u.lines.some((l) => l.id === lineId)))!;
    return buildSceneView(scene, open(playId, makeCut(cut)), []).flatMap((item) => (
      item.type === "stage" && item.id.startsWith(`${lineId}:`) && item.resolved.status === "kept" ? [item.text] : []
    ));
  };
  for (const [playId, lineId, first, second] of [
    ["AYL", "ftln-1168", "To Lords.", "To Orlando."],
    ["Shr", "ftln-0954", "To Hortensio as Litio.", "To Lucentio as Cambio."],
    ["Tmp", "ftln-0627", "To Miranda.", "To Ferdinand."],
  ]) {
    const old = `${lineId}:sd`;
    assert.deepEqual(await shown(playId, lineId, {}), [first, second]);
    assert.deepEqual(await shown(playId, lineId, { cutMap: { [old]: "cut" } }), []);
    assert.deepEqual(await shown(playId, lineId, { sdTextEdits: { [old]: "To both." } }), ["To both."]);
  }
  // Version 1 printed the direction twice when the words after it were split
  const speechSplits = { "sp-1160": { splitAtLineIndex: 8, splitAtWordOffset: 11 } };
  assert.deepEqual(await shown("AYL", "ftln-1168", { speechSplits }), ["To Lords.", "To Orlando."]);
  assert.deepEqual(await shown("AYL", "ftln-1168", { speechSplits, cutMap: { "ftln-1168:a:sd": "cut" } }), []);
  assert.deepEqual(await shown("AYL", "ftln-1168", { speechSplits, sdTextEdits: { "ftln-1168:b:sd": "To both." } }), ["To both."]);
});

test("the minutes of a song go to the song where it has a heading now", opts, async () => {
  for (const [playId, speechId, part] of [["WT", "sp-2196", "sp-2196:sn1"], ["Tim", "sp-0377-p0", "sp-0377-p0:sn7"]]) {
    for (const version of [1, 2]) {
      const { stageDurations } = openProject(playId, makeCut({ stageDurations: { [speechId]: 3, other: 1 } }), { version }).cuts[0];
      assert.deepEqual(stageDurations, { [part]: 3, other: 1 });
    }
  }
  // Version 1 saved them for the whole speech, also when the song was split off
  const split = open("WT", makeCut({ speechSplits: { "sp-2196": { splitAtLineIndex: 1 } }, stageDurations: { "sp-2196": 3 } }));
  assert.deepEqual(split.stageDurations, { "sp-2196:s2:sn0": 3 });
});

test("the minutes of a line marked as sung stay with what is still sung, and count only while it is marked", opts, async () => {
  const tnk = await loadPlay("TNK");
  const scene = tnk.acts.flatMap((act) => act.scenes).find((s) => s.units.some((unit) => unit.id === "sp-0611"))!;
  const marked = { lineSongOverrides: { "sp-0611-lb-0": true }, stageDurations: { "sp-0611-lb-0": 3 } };
  const openSong = (cut: Partial<Cut>) => openProject("TNK", makeCut(cut), { version: 2 }).cuts[0];
  const added = (cut: Cut) => computeStageTime(tnk, cut).totalMinutes - computeStageTime(tnk, { ...cut, stageDurations: undefined }).totalMinutes;
  // "Urns and odors bring away; " was cut with or without the space at its end, or in two steps
  for (const cuts of [[], [[0, 27]], [[0, 26]], [[0, 25]], [[14, 27], [0, 14]]]) {
    const cut = openSong({ ...marked, speechEdits: edits({ "sp-0611": cuts.map(([start, end]) => cutWords("sp-0611-lb-0", start, end)) }) });
    assert.deepEqual(cut.stageDurations, { [cuts.length > 0 ? "ftln-0612" : "ftln-0611"]: 3 }, JSON.stringify(cuts));
    assert.ok(Math.abs(added(cut) - 3) < 0.001, JSON.stringify(cuts));
  }
  assert.equal(openSong({ stageDurations: marked.stageDurations }).stageDurations, undefined);

  // The play has the whole song now, so its lines are not listed one by one
  const songs = findSongsAndDances(scene, openSong(marked), tnk).filter(({ label }) => /Urns|Vapors|sighs/.test(label));
  assert.deepEqual(songs.map(({ id }) => id), ["sp-0611", "ftln-0611"]);
});

test("words added after a wrong word get a space only if they need one", opts, async () => {
  const rom = await loadPlay("Rom");
  for (const [text, line] of [[", sir,", "is, sir, revived"], ["much", "is much revived"]]) {
    const cut = openProject("Rom", makeCut({ speechEdits: edits({ "sp-2007": [{ type: "insert", lineId: "ftln-2007", offset: 23, text }] }) }), { version: 2 });
    assert.ok(whatIsLeft(rom, cut.cuts[0], "sp-2007").lines[2007].includes(line), text);
  }
});

test("what followed a page heading that is gone comes before the speech", opts, async () => {
  const tnk = await loadPlay("TNK");
  for (const version of [1, 2]) {
    const cut = openProject("TNK", makeCut({
      speechSplits: { "sp-1767": { splitAtLineIndex: 0, splitAtWordOffset: 13 } }, insertedSDs: thunder("sp-1767"),
    }), { version }).cuts[0];
    const { unitIds } = whatIsLeft(tnk, cut, "sp-1767");
    const at = unitIds.indexOf("thunder");
    assert.deepEqual(unitIds.slice(at - 1, at + 2), ["TNK-stg-59", "thunder", "sp-1767"], `version ${version}`);
  }
});

test("a project saved by version 2 keeps its work on the words it was on", opts, async () => {
  const openSecond = (playId: string, cut: Partial<Cut>) => openProject(playId, makeCut(cut), { version: 2 }).cuts[0];

  // "[To Lords. To Orlando.] Support him by the arm. Give me your hand," is two parts now
  const ayl = await loadPlay("AYL");
  const orlando = openSecond("AYL", {
    speechEdits: edits({ "sp-1160:sn8": [cutWords("ftln-1168", 24, 41), { type: "insert", lineId: "ftln-1168", offset: 24, text: "Come" }] }),
    speechReassignments: { "sp-1160:sn8": ["#Jaques_AYL"] },
    insertedSDs: { bell: { id: "bell", afterUnitId: "sp-1160:sn8", text: "Bell.", characters: [], stageType: "business" } },
    sceneSubdivisions: { "AYL-a2-s7": [{ id: "half", afterUnitId: "sp-1160:sn8" }] },
  });
  const said = whatIsLeft(ayl, orlando, "sp-1160");
  assert.equal(said.lines[1168], "Support him by the arm. Come,");
  assert.deepEqual([said.speakers[1167], said.speakers[1168], said.speakers[1170]], ["#DukeSenior_AYL", "#Jaques_AYL", "#Jaques_AYL"]);
  assert.deepEqual(said.unitIds.slice(said.unitIds.indexOf("bell") - 1).slice(0, 2), ["sp-1160:sn8:sn0", "bell"]);
  assert.equal(orlando.sceneSubdivisions!["AYL-a2-s7"][0].afterUnitId, "sp-1160:sn8:sn0");

  // Version 2 had this song of The Two Noble Kinsmen as one line. It could divide a speech more than once.
  const tnk = await loadPlay("TNK");
  const speechSplits = {
    "sp-0034": { splitAtLineIndex: 0, splitAtWordOffset: 38 }, "sp-0034:s2": { splitAtLineIndex: 0, splitAtWordOffset: 40 },
  };
  const song = openSecond("TNK", {
    speechSplits, cutMap: { "sp-0034:s2": "cut" }, speechEdits: edits({ "sp-0034:s2:s2": [cutWords("sp-0034-lb-0:b:b", 0, 6)] }),
    speechReassignments: { "sp-0034:s2:s2": ["#Theseus_MND"] },
  });
  const sung = whatIsLeft(tnk, song, "sp-0034");
  const uncut = whatIsLeft(tnk, makeCut(), "sp-0034");
  assert.deepEqual(song.speechSplits, { "sp-0034": { splitAtLineIndex: 1 }, "sp-0034:s2": { splitAtLineIndex: 1, splitAtWordOffset: 7 } });
  assert.equal(sung.lines[34], uncut.lines[34]);
  assert.deepEqual([sung.lines[35], sung.lines[36], sung.lines[37]], [undefined, "hue;", uncut.lines[37]]);
  assert.deepEqual([sung.speakers[34], sung.speakers[37]], [uncut.speakers[34], "#Theseus_MND"]);

  // Two splits in words that are still one line
  const twice = { "sp-0034": { splitAtLineIndex: 0, splitAtWordOffset: 7 }, "sp-0034:s2": { splitAtLineIndex: 0, splitAtWordOffset: 6 } };
  assert.deepEqual(openSecond("TNK", { speechSplits: twice }).speechSplits, twice);

  // A part that was restored alone in a cut speech stays restored
  const restored = whatIsLeft(ayl, openSecond("AYL", { cutMap: { "sp-1160": "cut", "sp-1160:sn8": "kept" } }), "sp-1160");
  assert.deepEqual(Object.keys(restored.lines), ["1168", "1170"]);

  // What did not change stays as it was saved
  const { cutMap, speechSplits: kept } = openSecond("AYL", { cutMap: { "sp-0092": "cut" }, speechSplits: { "sp-0427": { splitAtLineIndex: 0, splitAtWordOffset: 0 } } });
  assert.deepEqual([cutMap, kept], [{ "sp-0092": "cut" }, { "sp-0427": { splitAtLineIndex: 0, splitAtWordOffset: 0 } }]);
});

test("the two notes at the start of a speech of the King become one, with what was done to each", opts, async () => {
  const play = await loadPlay("LLL");
  const scene = play.acts.flatMap((act) => act.scenes).find((s) => s.id === "LLL-a4-s3")!;
  const direction = "ftln-1496:sd";
  const king = "sp-1496:sn0";
  /** What is read from the end of Longaville's speech to the King's first words */
  const read = (cut: Cut) => {
    const view = buildSceneView(scene, cut, play.castList);
    const from = view.findIndex((item) => item.type === "speech" && item.lines.some(({ line }) => line.ftln === 1495));
    const to = view.findIndex((item) => item.type === "speech" && item.lines.some(({ line }) => line.ftln === 1496));
    return view.slice(from + 1, to + 1).flatMap((item) => (
      item.type === "divider" ? ["---"] : item.type === "stage" ? [item.text] : [[item.speaker, item.deliveryNote].filter(Boolean).join(" ")]
    ));
  };
  assert.deepEqual(read(makeCut()), ["King [coming forward] [To Longaville.]"]);

  const cases: Array<[Partial<Cut>, string]> = [
    [{}, "King [coming forward] [To Longaville.]"],
    [{ cutMap: { [direction]: "cut" } }, "King [coming forward]"],
    [{ sdTextEdits: { [direction]: "To him" } }, "King [coming forward] [To him]"],
    [{ deliveryNoteEdits: { [king]: "[laughing]" } }, "King [laughing] [To Longaville.]"],
    [{ deliveryNoteEdits: { [king]: "" } }, "King [To Longaville.]"],
    [{ deliveryNoteEdits: { [king]: "" }, cutMap: { [direction]: "cut" } }, "King"],
  ];
  for (const [saved, heading] of cases) {
    for (const version of [1, 2, 3]) {
      const cut = openProject("LLL", makeCut(saved), { version }).cuts[0];
      assert.deepEqual(read(cut), [heading], `version ${version} ${JSON.stringify(saved)}`);
      assert.ok(!JSON.stringify(cut).includes(direction), "nothing is left for the direction that is gone");
    }
  }
  // The rest of the speech keeps its work, and nothing is stored that equals the play
  const kept = { cutMap: { "sp-1496:sn0:sn12": "cut" }, speechReassignments: { [king]: ["#Berowne_LLL"] } } as const;
  const same = openProject("LLL", makeCut({ ...kept, speechReassignments: { [king]: ["#Berowne_LLL"] } }), { version: 3 }).cuts[0];
  assert.deepEqual([same.cutMap, same.speechReassignments, same.deliveryNoteEdits], [kept.cutMap, kept.speechReassignments, undefined]);

  // Minutes of the direction still count, unless it was cut
  const minutesOf = (saved: Partial<Cut>, version: number) => (
    openProject("LLL", makeCut({ sdFlagOverrides: { [direction]: { isDance: true } }, ...saved }), { version }).cuts[0].stageDurations
  );
  for (const version of [1, 2, 3]) {
    assert.deepEqual(minutesOf({ stageDurations: { [direction]: 5 } }, version), { [king]: 5 });
    assert.equal(minutesOf({ stageDurations: { [direction]: 5 }, cutMap: { [direction]: "cut" } }, version), undefined);
  }
  assert.deepEqual(minutesOf({ stageDurations: { [direction]: 5, [king]: 2 } }, 3), { [king]: 7 });

  // His first line had an indent because of the direction. One that was taken off is no edit any more.
  const noIndent = openProject("LLL", makeCut({ partIndentOverrides: { "ftln-1496": false } }), { version: 1 }).cuts[0];
  assert.deepEqual(buildEditIndex(buildSceneView(scene, noIndent, play.castList), noIndent, "split"), []);

  // What was added after the direction, and a division there, stay above the name and in their order
  const bell = { id: "bell", afterUnitId: direction, text: "Bell.", characters: [], stageType: "business" as const };
  const speech = { id: "oh", afterUnitId: "sp-1492", characterId: "#Dumaine_LLL", lines: [{ id: "oh_0", text: "O!" }], directlyAfter: true };
  const speechSplits = { "sp-1492": { splitAtLineIndex: 2 } };
  const withAdded = (more: Partial<Cut>) => read(openProject("LLL", makeCut({ insertedSDs: { bell }, ...more }), { version: 3 }).cuts[0]);
  assert.deepEqual(withAdded({}), ["Bell.", "King [coming forward] [To Longaville.]"]);
  assert.deepEqual(withAdded({ speechSplits }), ["Bell.", "King [coming forward] [To Longaville.]"]);
  assert.deepEqual(withAdded({ insertions: { oh: speech } }), ["Dumaine", "Bell.", "King [coming forward] [To Longaville.]"]);
  const divided = withAdded({ insertedSDs: {}, sceneSubdivisions: { "LLL-a4-s3": [{ id: "d", afterUnitId: direction }] } });
  assert.deepEqual(divided, ["---", "King [coming forward] [To Longaville.]"]);

  // The speech was split inside its first line, which gives the direction another id
  const split = openProject("LLL", makeCut({
    speechSplits: { "sp-1496": { splitAtLineIndex: 0, splitAtWordOffset: 6 } }, cutMap: { "ftln-1496:a:sd": "cut" },
  }), { version: 3 }).cuts[0];
  assert.deepEqual(read(split)[0], "King [coming forward]");
});

test("a word added at the end of a part stays there when a later split made the part shorter", opts, async () => {
  const { lines } = whatIsLeft(await loadPlay("Rom"), divideNurse({
    speechEdits: edits({ "sp-1281:sn4": [{ type: "insert", lineId: "ftln-1285:a", offset: 13, text: " alone " }] }),
  }, 9), "sp-1281");
  assert.equal(lines[1285], "of his skains-mates. And thou alone must stand");
});

test("what followed words that version 1 printed twice comes after the speeches added before them", opts, async () => {
  const play = await loadPlay("Rom");
  const speech = (id: string) => ({ id, afterUnitId: "sp-1281", characterId: "#Romeo_Rom", lines: [{ id: `${id}_0`, text: "I saw no man." }] });
  const insertions = { first: speech("first"), second: speech("second") };
  for (const afterUnitId of ["sp-1281:s2", "ftln-1285:b:sd"]) {
    const { unitIds } = whatIsLeft(play, divideNurse({ insertions, insertedSDs: thunder(afterUnitId) }), "sp-1281");
    const at = unitIds.indexOf("sp-1281:sn4");
    assert.deepEqual(unitIds.slice(at, at + 5), ["sp-1281:sn4", "first", "second", "thunder", "sp-1281:s2"], afterUnitId);
  }
  const cut = divideNurse({
    insertions,
    sceneSubdivisions: { "Rom-a2-s4": [{ id: "d", afterUnitId: "sp-1281:s2" }] },
    pauses: { "after:Rom-a2-s4:p0": { name: "Interval", minutes: 15 } },
  });
  assert.deepEqual(divisions(play, cut, "Rom-a2-s4"), [["second", 15]]);
});

test("a delivery note stays on the part after a direction where the words before it changed places", opts, async () => {
  // "And to confirm it plain, (She shows a token.) You gave me this. But take it": the direction now follows "You gave me this."
  const play = await loadPlay("LLL");
  const deliveryNoteEdits = { "sp-2391:sn1": "laughing" };
  assert.deepEqual(whatIsLeft(play, open("LLL", makeCut({ deliveryNoteEdits })), "sp-2391").notes, deliveryNoteEdits);
  // Given to someone else, "You gave me this." is a part of its own, and begins with the note as it did
  const { notes, speakers } = whatIsLeft(play, open("LLL", makeCut({
    deliveryNoteEdits, speechReassignments: { "sp-2391:sn1": ["#Maria_LLL"] },
  })), "sp-2391");
  assert.deepEqual(notes, { "sp-2391:s2": "laughing" });
  assert.deepEqual([speakers[2391], speakers[2392]], ["#Rosaline_LLL", "#Maria_LLL"]);
});

test("a line that a direction followed in version 1, and now follows, keeps the speaker it was given", opts, async () => {
  // "Thisbe falls." stood before "Adieu, adieu, adieu.", "Moonshine exits." before "Moon, take thy flight!"
  const play = await loadPlay("MND");
  const speakersOf = (speechId: string, given: Cut["speechReassignments"], split?: Cut["speechSplits"]) => (
    whatIsLeft(play, open("MND", makeCut({ speechReassignments: given, speechSplits: split })), speechId).speakers
  );
  const thisbe = speakersOf("sp-2119", { "sp-2119:sn20:sn3": ["#Bottom_MND"] });
  assert.deepEqual([thisbe[2141], thisbe[2142]], ["#Flute_MND", "#Bottom_MND"]);
  const pyramus = speakersOf("sp-2084-p0", { "sp-2084-p0:sn8:sn6": ["#Starveling_MND"] });
  assert.deepEqual([pyramus[2098], pyramus[2099], pyramus[2100]], ["#Bottom_MND", "#Starveling_MND", "#Starveling_MND"]);
  const before = speakersOf("sp-2084-p0", { "sp-2084-p0": ["#Quince_MND"] }, { "sp-2084-p0": { splitAtLineIndex: 2 } });
  assert.deepEqual([before[2085], before[2087], before[2093], before[2094]], ["#Quince_MND", "#Bottom_MND", "#Bottom_MND", "#Bottom_MND"]);

  // Where no line has joined another part, nothing is split: "[He reads a paper.]" stands inside its line
  const { speechSplits, speechReassignments } = open("WT", makeCut({ speechReassignments: { "sp-1742": ["#Autolycus_WT"] } }));
  assert.deepEqual([speechSplits, speechReassignments], [undefined, { "sp-1742": ["#Autolycus_WT"] }]);
});

test("a speech added after one that ends with a direction now stays after that direction", opts, async () => {
  const { unitIds } = whatIsLeft(await loadPlay("MND"), open("MND", makeCut({
    insertions: { reply: { id: "reply", afterUnitId: "sp-2119", characterId: "#Bottom_MND", lines: [{ id: "reply_0", text: "O!" }] } },
  })), "sp-2119");
  assert.equal(unitIds[unitIds.indexOf("reply") - 1], "ftln-2142:sd");
});

test("a split after the last word of a line comes before the next line", opts, async () => {
  // "Let them come in. (Gentleman exits.) I do not": 8 characters after the direction
  const cut = open("Ham", makeCut({
    speechSplits: { "sp-3148": { splitAtLineIndex: 0, splitAtWordOffset: 11 } },
    speechReassignments: { "sp-3148:s2": ["#Laertes_Ham"] },
  }));
  const { speakers } = whatIsLeft(await loadPlay("Ham"), cut, "sp-3148");
  assert.deepEqual([speakers[3148], speakers[3149], speakers[3150]], ["#Horatio_Ham", "#Laertes_Ham", "#Laertes_Ham"]);
  const ado = open("Ado", makeCut({ speechSplits: { "sp-0567": { splitAtLineIndex: 4, splitAtWordOffset: 26 } } }));
  assert.deepEqual(ado.speechSplits, { "sp-0567": { splitAtLineIndex: 5 } });
});

test("the part after a direction in a speech that version 1 showed as cut stays cut", opts, async () => {
  const cut = open("Ham", makeCut({ cutMap: { "sp-1746": "cut", "sp-1746:sn1": "kept" } }));
  assert.deepEqual(whatIsLeft(await loadPlay("Ham"), cut, "sp-1746").lines, {});
});

test("an interval inside a scene stays where it was when the scene was divided again before it", opts, async () => {
  const play = await loadPlay("Mac");
  const cut = open("Mac", makeCut({
    sceneSubdivisions: { "Mac-a1-s3": [{ id: "first", afterUnitId: "sp-0173" }, { id: "second", afterUnitId: "sp-0131" }] },
    pauses: { "after:Mac-a1-s3:p0": { name: "Interval", minutes: 15 } },
  }));
  assert.deepEqual(divisions(play, cut, "Mac-a1-s3"), [["sp-0131", undefined], ["sp-0173", 15]]);
  assert.equal(computeStageTime(play, cut).pauseMinutes, 15);
});

test("a division after the second part of a speech stays after the speech when it was joined again", opts, async () => {
  const play = await loadPlay("Mac");
  const cut = open("Mac", makeCut({
    sceneSubdivisions: { "Mac-a1-s5": [{ id: "d", afterUnitId: "sp-0332-p0:s2" }] },
    pauses: { "after:Mac-a1-s5:p0": { name: "Interval", minutes: 15 } },
  }));
  assert.deepEqual(divisions(play, cut, "Mac-a1-s5"), [["sp-0332-p0", 15]]);
  assert.equal(computeStageTime(play, cut).pauseMinutes, 15);
});

test("an interval after an added speech that was removed again stays at the end of the scene", opts, async () => {
  const play = await loadPlay("Mac");
  // Where the scene has a pause at its end already, the longer one stays
  for (const atEnd of [undefined, { name: "Scene change", minutes: 2 }, { name: "Dinner", minutes: 60 }]) {
    const cut = open("Mac", makeCut({
      sceneSubdivisions: { "Mac-a1-s5": [{ id: "d", afterUnitId: "removed" }] },
      pauses: { "after:Mac-a1-s5:p0": { name: "Interval", minutes: 15 }, ...(atEnd && { "after:Mac-a1-s5": atEnd }) },
    }));
    const longer = atEnd?.minutes === 60 ? atEnd : { name: "Interval", minutes: 15 };
    assert.deepEqual(divisions(play, cut, "Mac-a1-s5"), []);
    assert.deepEqual(cut.pauses?.["after:Mac-a1-s5"], longer);
    assert.equal(computeStageTime(play, cut).pauseMinutes, longer.minutes);
  }
});

test("the speeches with a direction inside are listed for old projects as the plays have them now", opts, async () => {
  for (const { id: playId } of PLAYS) {
    const play = await loadPlay(playId);
    const now: Record<string, string[]> = {};
    for (const unit of play.acts.flatMap((a) => a.scenes).flatMap((s) => s.units)) {
      if (unit.type !== "speech") continue;
      const directions = unit.lines.filter((line) => line.stageNote).map(({ id, stageNotePre, text, laterNotes = [] }) => (
        `${[id, ...laterNotes.map(({ at }) => at)].join("+")} ${!text ? "after" : stageNotePre ? text.length : "before"}`
      ));
      if (directions.length > 0) now[unit.id] = directions;
    }
    const listed = Object.entries({ ...SPEECHES_WITH_DIRECTIONS[playId], ...CHANGED_SPEECHES[playId] }).map(([id, speech]) => {
      const lines = typeof speech === "string" ? speech : [speech.lines].flat().at(-1)!;
      const directions = [...lines.matchAll(/([^\s.*]*)\*(?:(\d+):)?([^\s.*]*)/g)].map(([, before, length, after]) => (
        `ftln-${(before || after).replace(/^\d+/, (n) => n.padStart(4, "0"))} ${!after ? "after" : length ?? "before"}`
      ));
      return [id, directions] as const;
    });
    assert.deepEqual(now, Object.fromEntries(listed.filter(([, directions]) => directions.length > 0)), playId);
    for (const [id, { lines }] of Object.entries(CHANGED_SINCE_2[playId] ?? {})) {
      assert.equal([lines].flat().at(-1), [CHANGED_SPEECHES[playId][id].lines].flat().at(-1), `${playId} ${id}`);
    }
  }
});

test("minutes added to a song that was one line in version 1 still count, once", opts, async () => {
  const play = await loadPlay("WT");
  const minutes = (cut: Cut) => computeStageTime(play, cut).totalMinutes;
  const song = { lineSongOverrides: { "sp-1706-ab-0": true }, stageDurations: { "sp-1706-ab-0": 3 } };
  const firstStanza = edits({ "sp-1706": [cutWords("sp-1706-ab-0", 0, 155)] });
  for (const speechEdits of [undefined, firstStanza]) {
    const cut = open("WT", makeCut({ ...song, speechEdits }));
    assert.equal(Object.values(cut.lineSongOverrides!).length, 12);
    assert.ok(Math.abs(minutes(cut) - minutes({ ...cut, stageDurations: undefined }) - 3) < 0.001);
  }
});

test("a scene that a saved order does not have comes after the scene before it in the play", opts, async () => {
  const play = await loadPlay("Lr");
  const all = getEffectiveSceneOrder(play, makeCut());
  const orderWithout = (missing: string[], order = all) => (
    getEffectiveSceneOrder(play, makeCut({ sceneOrder: order.filter((id) => !missing.includes(id)) }))
  );
  // Version 1 did not have 4.4
  assert.deepEqual(orderWithout(["Lr-a4-s4"]), all);
  assert.deepEqual(orderWithout([all[0], "Lr-a4-s3", "Lr-a4-s4"]), all);
  const moved = ["Lr-a4-s3", ...all.filter((id) => id !== "Lr-a4-s3" && id !== "Lr-a4-s4")];
  assert.deepEqual(orderWithout([], moved).slice(0, 3), ["Lr-a4-s3", "Lr-a4-s4", all[0]]);
});

test("cast options of version 1 lose the actors who were deleted", () => {
  const option = (assignments: Project["assignments"]) => ({ id: "o", name: "Default", order: 1, createdAt: "x", desiredActorCount: 0, assignments });
  const kept = { characterId: "#Hamlet_Ham", actorId: "a" };
  const assignments = [kept, { characterId: "#Horatio_Ham", actorId: "deleted" }];
  const project = openProject("Ham", makeCut(), {
    actors: [{ id: "a", name: "Ann", color: "#3b82f6" }], assignments, castOptions: [option(assignments)],
  });
  assert.deepEqual([project.assignments, project.castOptions![0].assignments], [[kept], [kept]]);
});
