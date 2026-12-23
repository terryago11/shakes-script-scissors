import type { SpeechEdit } from "@/types/edit";
import type { Line, Speech } from "@/types/play";
import type { Cut, Project } from "@/types/project";
import { moveFollowers, patch } from "@/lib/cuts/editCut";
import { moveSceneSplits } from "@/lib/cuts/SceneSubdivisionUtils";
import { expandSplits, expandStageNotes } from "@/lib/cuts/expandUtils";
import { savedStatus } from "@/lib/cuts/sceneUnits";
import { CHANGED_SPEECHES, type ChangedSpeech } from "./changedSpeeches";

/** Stored with each project, so that `upgradeProject` knows what it was saved against */
export const PROJECT_VERSION = 2;

/** Bring a project saved by an older version up to date with how the plays are read now. */
export function upgradeProject(project: Project): Project {
  if (project.version >= PROJECT_VERSION) return project;
  const changed = Object.entries(CHANGED_SPEECHES[project.playId] ?? {});
  const actorIds = project.actors.map((actor) => actor.id);
  return {
    ...project,
    version: PROJECT_VERSION,
    // Version 1 left the parts of a deleted actor in the cast options, and could save 0 actors as the wish
    castOptions: project.castOptions?.map((option) => ({
      ...option,
      assignments: option.assignments.filter(({ actorId }) => actorIds.includes(actorId)),
      desiredActorCount: option.desiredActorCount || undefined,
    })),
    cuts: project.cuts.map((cut) => (
      changed.reduce((c, [speechId, speech]) => moveSpeech(c, speechId, speech), moveDivisions(dropUnshown(cut)))
    )),
  };
}

/**
 * Version 1 saved some work without ever showing it: a second split of a speech, and what was added after
 * something else that was added, or after a part that is gone. For speeches, also what was added after a
 * direction inside a speech. All of it would show now, so it goes, and the script stays as it was.
 */
function dropUnshown(cut: Cut): Cut {
  const pick = <T>(saved: Record<string, T> | undefined, isShown: (item: T, id: string) => boolean) => (
    saved && Object.fromEntries(Object.entries(saved).filter(([id, item]) => isShown(item, id)))
  );
  const speechSplits = pick(cut.speechSplits, (_, id) => !id.includes(":"));
  const secondParts = Object.keys(speechSplits ?? {}).map((id) => `${id}:s2`);
  const isDirection = (id: string) => Boolean(cut.insertedSDs?.[id]);

  const insertions = pick(cut.insertions, ({ afterUnitId: id }) => (
    !cut.insertions?.[id] && !isDirection(id) && (!id.includes(":") || secondParts.includes(id))
  ));
  const insertedSDs = pick(cut.insertedSDs, ({ afterUnitId: id }) => (
    !isDirection(id) && Boolean(cut.insertions?.[id]) === Boolean(insertions?.[id])
      && (!id.includes(":s2") || secondParts.some((part) => `${id}:`.startsWith(`${part}:`)))
  ));

  const withinLine = Object.keys(speechSplits ?? {}).filter((id) => speechSplits![id].splitAtWordOffset !== undefined);
  return withinLine.reduce(joinRepeatedDirection, { ...cut, speechSplits, insertions, insertedSDs });
}

/** Version 1 drew the line between two parts of a scene below the stage directions that were added there. */
function moveDivisions(cut: Cut): Cut {
  const directions = Object.values(cut.insertedSDs ?? {});
  return moveSceneSplits(cut, (unitId) => directions.filter((sd) => sd.afterUnitId === unitId).at(-1)?.id ?? unitId);
}

/**
 * Where a line with a direction was split between two words, version 1 repeated the direction in the
 * second part and called the words after it "X:s2:sn0". They are the start of "X:s2" now.
 */
function joinRepeatedDirection(cut: Cut, speechId: string): Cut {
  return renameUnits(cut, (id) => (`${id}:`.startsWith(`${speechId}:s2:sn0:`) ? id.replace(":sn0", "") : id));
}

/** Give speeches, parts of speeches and directions other ids in everything that is saved for them. */
function renameUnits(cut: Cut, rename: (id: string) => string): Cut {
  const keys = <T>(saved: Record<string, T> | undefined): Record<string, T> | undefined => {
    const isRenamed = ([id]: [string, T]) => rename(id) !== id;
    const entries = Object.entries(saved ?? {});
    return saved && Object.fromEntries([
      ...entries.filter((entry) => !isRenamed(entry)),
      ...entries.filter(isRenamed).map(([id, value]) => [rename(id), value]),
    ]);
  };
  const edits = keys(cut.speechEdits);
  return moveFollowers({
    ...cut,
    cutMap: keys(cut.cutMap)!,
    speechEdits: edits && Object.fromEntries(Object.entries(edits).map(([unitId, edit]) => [unitId, { ...edit, unitId }])),
    speechReassignments: keys(cut.speechReassignments),
    deliveryNoteEdits: keys(cut.deliveryNoteEdits),
    stageDirectionEdits: keys(cut.stageDirectionEdits),
    sdTextEdits: keys(cut.sdTextEdits),
    sdFlagOverrides: keys(cut.sdFlagOverrides),
    stageDurations: keys(cut.stageDurations),
  }, rename);
}

type SpeechSplit = NonNullable<Cut["speechSplits"]>[string];
type Part = [unitId: string, lineIds: string[]];
type Words = NonNullable<ChangedSpeech["words"]>;

/** From character `from` of an old line, the words are now in `line` from character `at`. */
interface Piece {
  from: number;
  line: string;
  at: number;
  beforeDirection?: boolean;
}

/** Words that stand together in one line of one part of a speech */
interface Stretch {
  unitId: string;
  lineId: string;
  start: number;
  end: number;
}

/** Move what is saved for a speech to the lines and parts it has now. */
function moveSpeech(saved: Cut, speechId: string, { lines, words = {} }: ChangedSpeech): Cut {
  const [oldLines, newLines] = (typeof lines === "string" ? [lines, lines] : lines).map(readLines);
  const oldSplit = saved.speechSplits?.[speechId];
  const newSplit = oldSplit && moveSplit(oldSplit, oldLines, newLines, words);
  const [before, oldDirections] = layOut(speechId, oldLines, oldSplit);
  const [after, newDirections] = layOut(speechId, newLines, newSplit);

  // A line split between two words is "L:a" in one part and "L:b" in the next, and its direction "L:a:sd"
  const wholeLine = (id: string) => id.replace(/(:[ab])?(:sd)?$/, "");
  const cut = renameUnits(saved, (id) => (
    oldDirections.includes(id) ? newDirections.find((now) => wholeLine(now) === wholeLine(id)) ?? id : id
  ));

  const place = ({ line, beforeDirection }: Piece, start: number, end: number): Stretch => {
    const holders = (lineId: string) => after.filter(([, ids]) => ids.includes(lineId)).map(([unitId]) => unitId);
    const unitOf = (lineId: string) => (beforeDirection ? holders(lineId)[0] : holders(lineId).at(-1)!);
    const offset = newSplit?.splitAtWordOffset;
    if (offset === undefined || newLines[newSplit!.splitAtLineIndex]?.id !== line) {
      return { unitId: unitOf(line), lineId: line, start, end };
    }
    // The split is among the words before the direction inside the line, or among those after it
    const isSplitHere = !beforeDirection === !newSplit!.splitInStageNotePre;
    const isSecond = isSplitHere ? start >= offset : !beforeDirection;
    const lineId = `${line}:${isSecond ? "b" : "a"}`;
    const gone = isSplitHere && isSecond ? offset : 0;
    return { unitId: unitOf(lineId), lineId, start: start - gone, end: end - gone };
  };

  /** Where words of a line are now */
  const find = (unitId: string, lineId: string, start: number, end: number): Stretch[] => {
    const holders = before.filter(([, ids]) => ids.includes(lineId)).map(([id]) => id);
    if (holders.length === 0) return [{ unitId, lineId, start, end }]; // left over from another split
    // The words before a direction inside a line are where they were
    const pieces: Piece[] = holders.length > 1 && holders[0] === unitId
      ? [{ from: 0, line: wholeLine(lineId), at: 0, beforeDirection: true }]
      : piecesOf(wholeLine(lineId), words);
    const shift = lineId.endsWith(":b") ? oldSplit!.splitAtWordOffset! : 0;

    const found: Stretch[] = [];
    pieces.forEach((piece, i) => {
      const next: Piece | undefined = pieces[i + 1];
      const from = Math.max(start + shift, piece.from);
      const to = Math.min(end + shift, next?.from ?? Infinity);
      if (from >= to) return;
      // White space that is gone counts as the start of the next words
      const limit = next?.line === piece.line && next.beforeDirection === piece.beforeDirection ? next.at : Infinity;
      const now = (offset: number) => Math.min(offset - piece.from + piece.at, limit);
      const stretch = place(piece, now(from), now(to));
      const last = found.at(-1);
      if (last?.unitId === stretch.unitId && last.lineId === stretch.lineId) last.end = stretch.end;
      else found.push(stretch);
    });
    return holders.includes(unitId) ? found : found.map((stretch) => ({ ...stretch, unitId }));
  };
  const oldPartOf = new Map<string, string>();
  // Empty for a line that was split between two words: version 1 showed none of its marks
  const linesNow = new Map(oldLines.map(({ id }): [string, Stretch[]] => [id, []]));
  const speechEdits: Record<string, SpeechEdit | undefined> = {};
  for (const [unitId, lineIds] of before) {
    for (const id of lineIds) {
      for (const now of find(unitId, id, 0, id.endsWith(":a") ? oldSplit!.splitAtWordOffset! : Infinity)) {
        oldPartOf.set(`${now.unitId} ${now.lineId}`, unitId);
        linesNow.set(id, [...linesNow.get(id) ?? [], now]);
      }
    }
    for (const op of cut.speechEdits?.[unitId]?.ops ?? []) {
      const [start, end] = op.type === "cut" ? [op.start, op.end] : [op.offset, op.offset + 1];
      for (const now of find(unitId, op.lineId, start, end)) {
        (speechEdits[now.unitId] ??= { unitId: now.unitId, ops: [] }).ops.push(
          op.type === "cut"
            ? { ...op, lineId: now.lineId, start: now.start, end: now.end }
            : { ...op, lineId: now.lineId, offset: now.start }
        );
      }
    }
  }

  const isCut = ({ unitId, lineId, start, end }: Stretch) => (
    speechEdits[unitId]?.ops.some((op) => op.type === "cut" && op.lineId === lineId && op.start <= start && end <= op.end)
  );
  /** For what counts once for a whole line: the first of the lines it is now that is still spoken */
  const firstKept = (lines: Stretch[]) => [...lines.filter((line) => !isCut(line)), ...lines].slice(0, 1);
  const perLine = <T>(values: Record<string, T> | undefined, choose = (lines: Stretch[]) => lines) => (
    values && Object.fromEntries(Object.entries(values).flatMap(([id, value]) => {
      const lines = linesNow.get(id);
      return lines ? choose(lines).map(({ lineId }) => [lineId, value]) : [[id, value]];
    }))
  );

  const gone = Object.fromEntries([...before, ...after].map(([unitId]) => [unitId, undefined]));
  const cutMap = patch(cut.cutMap, gone) ?? {};
  const cutLines: Record<string, "cut"> = {};
  const speakers: Record<string, string[] | undefined> = {};
  const notes: Record<string, string | undefined> = {};
  const lastPartNow = new Map<string, string>();
  for (const [unitId, lineIds] of after) {
    // Lines that version 1 left out were in no part
    const known = lineIds.filter((id) => oldPartOf.has(`${unitId} ${id}`));
    const oldParts = known.map((id) => oldPartOf.get(`${unitId} ${id}`)!);
    const wereCut = known.filter((_, i) => savedStatus(cut, oldParts[i]) === "cut");
    const status = wereCut.length === known.length ? "cut" : "kept";
    if (savedStatus({ ...cut, cutMap }, unitId) !== status) cutMap[unitId] = status;
    if (status === "kept") wereCut.forEach((id) => (cutLines[id] = "cut"));

    speakers[unitId] = cut.speechReassignments?.[oldParts[0]];
    if (!lastPartNow.has(oldParts[0])) notes[unitId] = cut.deliveryNoteEdits?.[oldParts[0]];
    oldParts.forEach((id) => lastPartNow.set(id, unitId));
  }

  return moveFollowers({
    ...cut,
    speechSplits: newSplit ? { ...cut.speechSplits, [speechId]: newSplit } : cut.speechSplits,
    cutMap,
    lineCutMap: patch(perLine(cut.lineCutMap), cutLines),
    speechEdits: patch(cut.speechEdits, { ...gone, ...speechEdits }),
    speechReassignments: patch(cut.speechReassignments, { ...gone, ...speakers }),
    deliveryNoteEdits: patch(cut.deliveryNoteEdits, { ...gone, ...notes }),
    lineSongOverrides: perLine(cut.lineSongOverrides),
    partIndentOverrides: perLine(cut.partIndentOverrides, firstKept),
    stageDurations: perLine(cut.stageDurations, firstKept),
  }, (anchor) => lastPartNow.get(anchor) ?? anchor);
}

/** Splits of version 1 are before a line, or before a character of its words after the direction. */
function moveSplit(split: SpeechSplit, oldLines: Line[], newLines: Line[], words: Words): SpeechSplit {
  const { splitAtLineIndex, splitAtWordOffset: offset, ...rest } = split;
  const line = oldLines[splitAtLineIndex];
  const piece = line && piecesOf(line.id, words).findLast(({ from }) => from <= (offset ?? 0));
  if (!piece) return split;
  const at = offset === undefined ? 0 : offset - piece.from + piece.at;
  return {
    ...rest,
    splitAtLineIndex: newLines.findIndex(({ id }) => id === piece.line),
    ...(at > 0 && { splitAtWordOffset: at }),
    ...(at > 0 && piece.beforeDirection && { splitInStageNotePre: true }),
  };
}

const toLineId = (line: string | number) => (/^\d+$/.test(`${line}`) ? `ftln-${`${line}`.padStart(4, "0")}` : `${line}`);

/** Where the words of an old line are now */
function piecesOf(lineId: string, words: Words): Piece[] {
  const saved = words[lineId.replace(/^ftln-0*/, "")] ?? "";
  if (typeof saved !== "string") {
    return saved.map(([from, line, at, beforeDirection]) => ({ from, line: toLineId(line), at, beforeDirection }));
  }
  const pieces: Piece[] = [{ from: 0, line: lineId, at: 0 }];
  for (const [, stay, go] of saved.matchAll(/(.)(.)/g)) {
    const { from, at } = pieces.at(-1)!;
    const kept = parseInt(stay, 36);
    pieces.push({ from: from + kept + parseInt(go, 36), line: lineId, at: at + kept });
  }
  return pieces;
}

/** Stands for the words of a line. It is longer than any line, so that a split has words on both sides. */
const WORDS = "x".repeat(2000);

/** Read the `lines` of a changed speech. */
function readLines(text: string): Line[] {
  const readRun = (run: string): Line[] => {
    if (!run) return [];
    const [first, last] = run.split("..");
    const ids = last ? Array.from({ length: +last - +first + 1 }, (_, i) => +first + i) : [first];
    return ids.map((id) => ({ id: toLineId(id), ftln: 0, text: WORDS }));
  };
  return text.split(" ").flatMap((run) => {
    if (!run.includes("*")) return readRun(run);
    const [before, after] = run.split("*").map(readRun);
    const [left, right] = [before.pop(), after.shift()];
    const line = { ...(left ?? right)!, stageNote: "*", stageNotePre: left && WORDS, text: right ? WORDS : "" };
    return [...before, line, ...after];
  });
}

/** The parts that its split and its directions give a speech, and the ids of the directions. */
function layOut(speechId: string, lines: Line[], split: SpeechSplit | undefined): [Part[], string[]] {
  const speech = { type: "speech", id: speechId, lines } as Speech;
  const units = expandStageNotes(expandSplits([speech], split && { [speechId]: split }));
  return [
    units.flatMap((unit): Part[] => (unit.type === "speech" ? [[unit.id, unit.lines.map(({ id }) => id)]] : [])),
    units.flatMap((unit) => (unit.type === "stage" ? [unit.id] : [])),
  ];
}
