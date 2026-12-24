import assert from "node:assert/strict";
import test from "node:test";
import { findSongsAndDances } from "@/components/Dashboard/SceneDashboard";
import { runCountIntegrityCheck } from "@/lib/cuts/countIntegrityCheck";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { buildSceneEntries } from "@/lib/cuts/SceneSubdivisionUtils";
import { isSceneTop, sceneTop } from "@/lib/cuts/expandUtils";
import { buildSceneView, type ScriptItem, type ScriptSpeech } from "@/lib/cuts/scriptView";
import { computeStageTime } from "@/lib/cuts/StageTimeEngine";
import { CutSchema } from "@/lib/project/projectIO";
import { reducer } from "@/lib/project/ProjectStore";
import { PROJECT_VERSION } from "@/lib/project/upgradeProject";
import type { Play, Speech } from "@/types/play";
import type { Cut, Project } from "@/types/project";
import { allSpeeches, castOfThree, countOnPage, loadPlay, makeCut, randomFrom, skipWithoutTexts } from "./helpers";

type Action = Parameters<typeof reducer>[1];
type State = ReturnType<typeof reducer>;

// `SEEDS=2000 npm test` tries more, and `SEED_FROM=2000` others
const SEEDS = Number(process.env.SEEDS ?? 60);
const SEED_FROM = Number(process.env.SEED_FROM ?? 0);
const STEPS = 40;

/** Nine units round a speech with a direction inside it: few enough for the edits to meet each other. */
function excerpt(play: Play, random: (max: number) => number): Play {
  const places = play.acts.flatMap((act) => act.scenes.flatMap((scene) => scene.units.flatMap((unit, i) =>
    unit.type === "speech" && unit.lines.some((l) => l.stageNote) ? [{ act, scene, i }] : [])));
  const { act, scene, i } = places[random(places.length)];
  return { ...play, acts: [{ ...act, scenes: [{ ...scene, units: scene.units.slice(Math.max(0, i - 4), i + 5) }] }] };
}

/** About one line in ten */
function linesToCut(play: Play, random: (max: number) => number): Cut["cutMap"] {
  return Object.fromEntries(allSpeeches(play).flatMap((speech) => speech.lines).filter(() => random(10) === 0).map((line) => [line.id, "cut"]));
}

/** Struck through */
const CUT = "\u0336";

/** The script from top to bottom: each letter of the text, kept or cut, added words, and whatever stands between them. */
function inOrder(view: ScriptItem[]): string[] {
  return view.flatMap((item) => {
    if (item.type === "divider") return [`[PART ${item.pause?.minutes ?? 0}]`];
    if (item.resolved.isInsertion) return [`[${item.id}]`];
    if (item.type === "stage") return [`[${item.text}]`];
    return item.lines.flatMap((l) => l.segments.flatMap((s) => s.type === "insert" ? [`{${s.text.trim()}}`] :
      (s.text.match(/[\p{L}\p{N}]/gu) ?? []).map((letter) => (s.type === "cut" ? letter + CUT : letter))));
  });
}

const isAddedWords = (what: string) => what.startsWith("{");
/** Added words go with a line that is cut, and with a speech that is restored */
const lettersOf = (order: string[]) => order.filter((what) => !isAddedWords(what)).map((what) => what.replace(CUT, ""));
const isPart = (what: string) => what.startsWith("[PART");
const minutesOf = (part: string) => parseInt(part.slice(6));

/** Without one item. Two divisions that then meet become one, with the longer pause; one that starts or ends the scene goes. */
function without(order: string[], id: string): string[] {
  const rest: string[] = [];
  for (const what of order.filter((w) => w !== `[${id}]`)) {
    if (!isPart(what) || !isPart(rest.at(-1) ?? "")) rest.push(what);
    else if (minutesOf(what) > minutesOf(rest.at(-1)!)) rest[rest.length - 1] = what;
  }
  return rest.filter((what, i) => !isPart(what) || (i > 0 && i < rest.length - 1));
}

/** One edit as the pages make it. Null when the kind that came up is not possible here. */
function randomEdit(random: (max: number) => number, play: Play, cut: Cut, step: number): Action | null {
  const pick = <T>(list: T[]): T | undefined => list[random(list.length)];
  const scene = play.acts[0].scenes[0];
  const view = buildSceneView(scene, cut, play.castList);
  const items = view.filter((i) => i.type !== "divider");
  const sceneUnits = items.map((i) => i.resolved.unit);
  const speeches = items.filter((i): i is ScriptSpeech => i.type === "speech" && !i.resolved.isInsertion);
  const speech = pick(speeches.filter((s) => s.resolved.status === "kept"));
  const line = pick(speech?.lines ?? []);
  const whole = (unitId: string) => scene.units.find((u): u is Speech => u.type === "speech" && u.id === unitId.replace(/:.*$/, ""))!;
  const parts = buildSceneEntries(scene, cut, play);
  const anywhere = () => pick([sceneTop(scene.units), ...items.map((i) => i.id)])!;

  switch (random(19)) {
    case 0: {
      if (!speech || !line) return null;
      const start = random(line.line.text.length);
      const op = { type: "cut" as const, lineId: line.line.id, start, end: start + 1 + random(line.line.text.length - start) };
      return { type: "APPLY_CUTS", sceneUnits, unitIds: [], ops: [{ unitId: speech.id, op }] };
    }
    case 1: return { type: "APPLY_CUTS", sceneUnits, unitIds: [pick(items)!.id], ops: [] };
    case 2: {
      const changed = pick(speeches.filter((s) => s.resolved.status === "cut" || cut.speechEdits?.[s.id]));
      return changed ? { type: "RESTORE_SPEECH", sceneUnits, unitId: changed.id } : null;
    }
    case 3: case 4: {
      const insertion = { id: `new${step}`, afterUnitId: anywhere(), characterId: play.castList[0].id, lines: [{ id: `ins${step}`, text: "So please you" }] };
      return { type: "ADD_INSERTION", sceneUnits, insertion };
    }
    case 5: return { type: "INSERT_SD", sceneUnits, sd: { id: `new${step}`, afterUnitId: anywhere(), text: "Bell.", characters: [], stageType: "business" } };
    case 6: {
      const item = pick(items.filter((i) => i.resolved.isInsertion));
      return item ? { type: "REMOVE_INSERTED", sceneUnits, itemId: item.id } : null;
    }
    case 7: case 8: {
      if (!speech || !line) return null;
      const lineIndex = speech.lines.indexOf(line);
      const wordOffset = random(2) ? random(line.segments.reduce((sum, s) => sum + s.text.length, 0)) : 0;
      if (!wordOffset) return lineIndex ? { type: "SPLIT_SPEECH", speech: whole(speech.id), unitId: speech.id, lineIndex } : null;
      return { type: "SPLIT_SPEECH", speech: whole(speech.id), unitId: speech.id, lineIndex, wordOffset };
    }
    case 9: {
      const later = pick(speeches.filter((s) => s.id.endsWith(":s2")));
      return later ? { type: "MERGE_SPEECH", speech: whole(later.id), unitId: later.id } : null;
    }
    case 10: return parts.length < 3 ? { type: "ADD_SCENE_SPLIT", realSceneId: scene.id, sceneUnits, afterUnitId: pick(items)!.id } : null;
    case 11: {
      const part = pick(parts.slice(1));
      return part ? { type: "REMOVE_SCENE_SPLIT", realSceneId: scene.id, sceneUnits, splitId: part.splitId! } : null;
    }
    case 12: return { type: "SET_PAUSE", afterSceneId: pick([scene.id, ...parts.slice(0, -1).map((p) => p.id)])!, name: "Interval", minutes: 1 + random(20) };
    case 13: case 14: {
      const struck = pick(speeches.filter((s) => s.resolved.status === "cut"));
      if (struck && random(3) === 0) {
        const { id: lineId, text } = pick(struck.lines)!.line;
        return { type: "APPLY_CUTS", sceneUnits, unitIds: [], ops: [{ unitId: struck.id, op: { type: "insert", lineId, offset: text.length - 0.5, text: `new${step}` } }] };
      }
      const words = `${random(3) ? "" : "; "}new${step}`;
      const added = pick(line?.segments.filter((s) => s.type === "insert") ?? []);
      return line?.text && speech ? { type: "SET_WORDS", unitId: speech.id, line: line.line, at: added && random(2) ? added.op : random(2 * line.line.text.length + 1) / 2, typed: words } : null;
    }
    case 15: {
      const added = pick(speeches.flatMap(({ id: unitId, lines }) => lines.flatMap((l) => l.segments).flatMap((s) => (s.type === "insert" ? [{ unitId, words: s.op }] : []))));
      return added ? { type: "REMOVE_WORDS", ...added } : null;
    }
    case 16: return { type: "RESTORE_UNITS", sceneUnits, unitIds: items.filter(() => random(2)).map((i) => i.id) };
    case 17: {
      const given = pick(speeches);
      return given ? { type: "REASSIGN_SPEECH", sceneUnits, unitId: given.id, characterIds: [...new Set([pick(play.castList)!.id, pick(play.castList)!.id])] } : null;
    }
    default: {
      const song = pick(findSongsAndDances(scene, cut, play));
      if (song && random(2)) return { type: "SET_STAGE_DURATION", stageId: song.id, minutes: 1 + random(5) };
      return line?.text && speech ? { type: "SET_LINE_SONG", unitId: speech.id, line: line.line, isSong: !line.isSong } : null;
    }
  }
}

function checkOrder(action: Action, before: ScriptItem[], after: ScriptItem[]) {
  const [was, is] = [inOrder(before), inOrder(after)];
  const isSame = (a: string[], b: string[]) => assert.equal(a.join(""), b.join(""));
  const withoutParts = (order: string[]) => order.filter((what) => !isPart(what));
  switch (action.type) {
    case "ADD_INSERTION": case "INSERT_SD": {
      const { id, afterUnitId } = action.type === "INSERT_SD" ? action.sd : action.insertion;
      const at = after.findIndex((i) => i.id === id);
      if (isSceneTop(afterUnitId)) assert.equal(at, 0, "it opens the scene");
      else assert.equal(after[at - 1].id, afterUnitId, "it stands where it was put");
      return isSame(is.filter((what) => what !== `[${id}]`), was);
    }
    case "SET_WORDS": {
      const { at, typed } = action;
      const old = typeof at === "object" ? `{${at.text}}` : "";
      // A semicolon goes to the last word that is not cut
      const read = (order: string[]) => order.filter((what) => !typed.startsWith(";") || !what.endsWith(CUT));
      return isSame(read(is.map((what) => (what === `{${typed}}` ? old : what))), read(was));
    }
    case "APPLY_CUTS": {
      const [typed] = action.ops.flatMap(({ op }) => (op.type === "insert" ? [`{${op.text}}`] : []));
      const left = (order: string[]) => order.filter((what) => !isAddedWords(what) && !what.endsWith(CUT));
      if (typed) {
        assert.ok(is.includes(typed), "words typed on a cut speech are there");
        isSame(left(is), left(was));
      }
      return isSame(lettersOf(is), lettersOf(was));
    }
    case "REMOVE_WORDS": return isSame(is, was.filter((what) => what !== `{${action.words.text}}`));
    case "REMOVE_INSERTED": return isSame(is, without(was, action.itemId));
    case "SPLIT_SPEECH": {
      // Words that were typed together can be divided too, and a struck word between them then goes to one part
      const read = (order: string[]) => order.filter((what) => !what.endsWith(CUT)).join("").replaceAll("}{", " ");
      assert.equal(read(is), read(was));
      return isSame(is.filter((what) => !isAddedWords(what)), was.filter((what) => !isAddedWords(what)));
    }
    case "MERGE_SPEECH": {
      const between = before[before.findIndex((i) => i.id === action.unitId) - 1];
      // What the director put between the parts has to go behind them
      const mayMove = between.type === "divider" || between.resolved.isInsertion;
      return mayMove ? isSame(withoutParts(is).sort(), withoutParts(was).sort()) : isSame(is, was);
    }
    case "ADD_SCENE_SPLIT": case "REMOVE_SCENE_SPLIT": case "SET_PAUSE": return isSame(withoutParts(is), withoutParts(was));
    default: isSame(lettersOf(is), lettersOf(was)); // an edit in place moves nothing
  }
}

/** Lines and words of the full text */
function lengthOf(play: Play, cut: Cut): [lines: number, words: number] {
  const { total, words } = computeCuts(play, cut, [], []).lineCounts;
  return [total.original, words.total.original];
}

/** The lines, words, minutes and parts that the pages show are the ones on the page of the script. */
function checkCounts(play: Play, cut: Cut, uncut: [lines: number, words: number]) {
  const scene = play.acts[0].scenes[0];
  const view = buildSceneView(scene, cut, play.castList);
  const { lines, wordsLeft: words } = countOnPage(view);
  assert.equal(lines.afterCut, Math.max(0, ...view.flatMap((i) => (i.type === "speech" ? i.lines.map((l) => l.keptNumber ?? 0) : []))));
  const sumOf = (list: number[]) => list.reduce((sum, n) => sum + n, 0);

  const parts = buildSceneEntries(scene, cut, play);
  const onPage: string[][] = [[]];
  for (const item of view) if (item.type === "divider") onPage.push([]); else onPage.at(-1)!.push(item.id);
  assert.deepEqual(parts.map((p) => p.units.map((u) => u.id)), onPage);

  const { lineCounts } = computeCuts(play, cut, ...castOfThree(play));
  const { byScene } = lineCounts;
  assert.deepEqual([byScene[scene.id].words.afterCut, byScene[scene.id].lines], [words, lines]);
  assert.deepEqual(lengthOf(play, cut), uncut, "the full text has the same length in every draft");
  assert.deepEqual(runCountIntegrityCheck(lineCounts).discrepancies, []);

  // At one word a minute, minutes are words
  const time = computeStageTime(play, cut, { wordsPerMinute: 1 });
  const songMinutes = sumOf(findSongsAndDances(scene, cut, play).map((song) => cut.stageDurations?.[song.id] ?? 0));
  const pauses = [...view.map((i) => (i.type === "divider" ? i.pause : undefined)), cut.pauses?.[`after:${scene.id}`]];
  assert.deepEqual([time.byScene[scene.id].minutes, time.totalMinutes], [words + songMinutes, words + songMinutes + sumOf(pauses.map((p) => p?.minutes ?? 0))]);
  assert.equal(sumOf(parts.map((p) => time.byScene[p.id].minutes)), words + songMinutes);
}

const asSaved = (cut: Cut): unknown => JSON.parse(JSON.stringify(cut));

test("random edits keep the order on the page, the counts and Undo right", { skip: skipWithoutTexts }, async () => {
  const plays = await Promise.all(["Mac", "TN", "Ham", "MND"].map(loadPlay));
  const done: Record<string, number> = {};
  for (let seed = SEED_FROM + 1; seed <= SEED_FROM + SEEDS; seed++) {
    const random = randomFrom(seed);
    const play = excerpt(plays[seed % plays.length], random);
    const uncut = lengthOf(play, makeCut());
    const view = (cut: Cut) => buildSceneView(play.acts[0].scenes[0], cut, play.castList);
    const project: Project = {
      version: PROJECT_VERSION, id: "p", playId: play.id, playTitle: play.title, actors: [], assignments: [],
      // Older projects and imported Word files have lines cut by their id
      cuts: [makeCut({ lineCutMap: seed % 3 ? undefined : linesToCut(play, random) })], activeCutId: "cut", createdAt: "", updatedAt: "",
    };
    let state: State = { project, activeCutId: "cut", undoStack: [], redoStack: [] };
    const cutOf = (s: State) => s.project!.cuts[0];

    for (let step = 1; step <= STEPS; step++) {
      const before = cutOf(state);
      const action = randomEdit(random, play, before, step);
      const next = action ? reducer(state, action) : state;
      if (!action || cutOf(next) === before) continue;
      try {
        const undone = reducer(next, { type: "UNDO" });
        assert.deepEqual(asSaved(cutOf(undone)), asSaved(before));
        assert.deepEqual(asSaved(cutOf(reducer(undone, { type: "REDO" }))), asSaved(cutOf(next)));
        assert.deepEqual(CutSchema.parse(asSaved(cutOf(next))), asSaved(cutOf(next)), "it opens again with everything in it");
        checkOrder(action, view(before), view(cutOf(next)));
        checkCounts(play, cutOf(next), uncut);
      } catch (error) {
        (error as Error).message = `seed ${seed}, step ${step}, ${action.type}: ${(error as Error).message}`;
        throw error;
      }
      done[action.type] = (done[action.type] ?? 0) + 1;
      state = next;
    }
  }
  assert.ok(Object.keys(done).length === 16 && Object.values(done).every((n) => n > SEEDS / 2), `every kind of edit is made: ${JSON.stringify(done)}`);
});
