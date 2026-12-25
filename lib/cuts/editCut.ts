import type { Line, ScriptUnit, Speech, StageDirection } from "@/types/play";
import type { Cut } from "@/types/project";
import type { AddedWords, EditOp } from "@/types/edit";
import type { InsertedLine, Insertion } from "@/types/insertion";
import type { InsertedSD } from "@/types/insertedsd";
import { addedWords, applyEditsToLine, endOfCut, placeWords, wordAt } from "./applyEdits";
import { expandScene, expandSplits, expandStageNotes } from "./expandUtils";
import { moveSceneSplits } from "./SceneSubdivisionUtils";
import { effectiveSpeakers, originalSpeakers, savedStatus } from "./sceneUnits";

/**
 * The editor's changes to a cut, as pure functions `(cut, ...) => cut`.
 *
 * Each returns the same `cut` object when there is nothing to change, so the project store
 * can tell that no undo step is needed.
 */

type Status = "cut" | "kept";

/** Copy of a record with some keys set, or removed when the value is undefined. */
export function patch<T>(record: Record<string, T> | undefined, changes: Record<string, T | undefined>): Record<string, T> | undefined {
  const next: Record<string, T> = { ...record };
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) delete next[key];
    else next[key] = value;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

// ---------------------------------------------------------------------------
// Directions, notes, songs, names and pauses. What reads as in the play is not stored.
// ---------------------------------------------------------------------------

type OverrideField =
  | "stageDirectionEdits" | "sdFlagOverrides" | "sdTextEdits" | "deliveryNoteEdits" | "lineSongOverrides"
  | "partIndentOverrides" | "characterAliases" | "stageDurations" | "pauses";

/** Set what one direction, speech, line, character or scene has instead of what the play has. Undefined goes back to the play. */
export function setOverride<F extends OverrideField>(cut: Cut, field: F, id: string, value: NonNullable<Cut[F]>[string] | undefined): Cut {
  const overrides: Record<string, unknown> | undefined = cut[field];
  return overrides?.[id] === value ? cut : { ...cut, [field]: patch(overrides, { [id]: value }) };
}

export function hasSameMembers(a: string[], b: string[]): boolean {
  return a.every((id) => b.includes(id)) && b.every((id) => a.includes(id));
}

/** Set who comes on or leaves at a direction. */
export function setDirectionCharacters(cut: Cut, stage: StageDirection, characters: string[]): Cut {
  if (hasSameMembers(characters, cut.stageDirectionEdits?.[stage.id] ?? stage.characters)) return cut;
  return setOverride(cut, "stageDirectionEdits", stage.id, hasSameMembers(characters, stage.characters) ? undefined : characters);
}

export function setDirectionFlags(cut: Cut, stage: StageDirection, isSong: boolean, isDance: boolean): Cut {
  const isAsInPlay = isSong === Boolean(stage.isSong) && isDance === Boolean(stage.isDance);
  return setOverride(cut, "sdFlagOverrides", stage.id, isAsInPlay ? undefined : { isSong, isDance });
}

export function setLineSong(cut: Cut, unitId: string, line: Line, isSong: boolean): Cut {
  const without = cut.sdFlagOverrides?.[unitId]?.isSong ?? Boolean(line.isSong); // older projects marked whole speeches
  return setOverride(cut, "lineSongOverrides", line.id, isSong === without ? undefined : isSong);
}

/** Change what an added speech says, or who says it. */
export function updateInsertion(cut: Cut, id: string, characterId: string, lines: InsertedLine[]): Cut {
  const before = cut.insertions?.[id];
  const textOf = (of: InsertedLine[]) => of.map((line) => line.text).join("\n");
  if (!before || (before.characterId === characterId && textOf(before.lines) === textOf(lines))) return cut;
  return { ...cut, insertions: { ...cut.insertions, [id]: { ...before, characterId, lines } } };
}

export function updateInsertedSD(cut: Cut, sd: InsertedSD): Cut {
  const before = cut.insertedSDs?.[sd.id];
  if (!before || (before.text === sd.text && before.stageType === sd.stageType && hasSameMembers(before.characters, sd.characters))) return cut;
  return { ...cut, insertedSDs: { ...cut.insertedSDs, [sd.id]: sd } };
}

// ---------------------------------------------------------------------------
// Cutting and restoring
// ---------------------------------------------------------------------------

/**
 * Set the status of some units and leave every other unit in the scene as it was. That needs
 * care because a part after an inline direction follows the part before it unless it has a
 * status of its own.
 */
function setStatuses(cut: Cut, sceneUnits: ScriptUnit[], changes: Map<string, Status>): Cut["cutMap"] {
  const cutMap = { ...cut.cutMap };
  for (const [id, status] of changes) {
    if (status === "cut") cutMap[id] = "cut";
    else delete cutMap[id];
  }
  for (const { id, type } of sceneUnits) {
    if (type !== "speech") continue;
    const wanted = changes.get(id) ?? savedStatus(cut, id);
    if (savedStatus({ ...cut, cutMap }, id) !== wanted) cutMap[id] = wanted;
  }
  return cutMap;
}

/**
 * Cut whole units and parts of lines in one step. Words added to a speech or line that is cut as a whole take
 * its place.
 */
export function applyCuts(
  cut: Cut,
  sceneUnits: ScriptUnit[],
  unitIds: string[],
  ops: Array<{ unitId: string; op: EditOp }> = [],
): Cut {
  if (unitIds.length === 0 && ops.length === 0) return cut;
  for (const { unitId, op } of ops) if (op.type === "insert") cut = cutByWords(cut, sceneUnits, unitId);
  const speechEdits = { ...cut.speechEdits };
  for (const { unitId, op } of ops) {
    speechEdits[unitId] = { unitId, ops: [...(speechEdits[unitId]?.ops ?? []), op] };
  }
  return {
    ...cut,
    cutMap: setStatuses(cut, sceneUnits, new Map(unitIds.map((id) => [id, "cut"]))),
    speechEdits: ops.length > 0 ? speechEdits : cut.speechEdits,
    // What the removal of a character had cut is now cut by hand too, and stays so when they come back
    removals: cut.removals?.map((removal) => ({
      ...removal, changes: Object.fromEntries(Object.entries(removal.changes).filter(([id, { to }]) => to.length > 0 || !unitIds.includes(id))),
    })),
  };
}

/**
 * Where a speech or lines of it are cut as a whole, cut the words instead. It reads the same, but words can be
 * added to it. Those that were added before it was cut stay out.
 */
function cutByWords(cut: Cut, sceneUnits: ScriptUnit[], unitId: string): Cut {
  const speeches = sceneUnits.filter((u): u is Speech => u.type === "speech");
  // The words before and after an inline direction share a line id
  const lineIds = speeches.find((u) => u.id === unitId)?.lines.map((l) => l.id).filter((id) => cut.lineCutMap?.[id] === "cut") ?? [];
  const isWhole = (u: Speech, l: Line) => lineIds.includes(l.id) || (u.id === unitId && savedStatus(cut, unitId) === "cut");
  const edits = speeches.filter((u) => u.lines.some((l) => isWhole(u, l))).map((u) => [u.id, {
    unitId: u.id,
    ops: u.lines.flatMap((l): EditOp[] => isWhole(u, l)
      ? [{ type: "cut", lineId: l.id, start: 0, end: l.text.length }]
      : (cut.speechEdits?.[u.id]?.ops ?? []).filter((op) => op.lineId === l.id)),
  }]);
  if (edits.length === 0) return cut;
  return { ...restoreUnits(cut, sceneUnits, [unitId]), speechEdits: { ...cut.speechEdits, ...Object.fromEntries(edits) } };
}

/** Undo every cut in these units: whole units, lines, and words. Words the director added stay. */
export function restoreUnits(cut: Cut, sceneUnits: ScriptUnit[], unitIds: string[]): Cut {
  const ids = new Set(unitIds);
  const units = sceneUnits.filter((u) => ids.has(u.id));
  const lineIds = units.flatMap((u) => (u.type === "speech" ? u.lines.map((l) => l.id) : []));
  const edits = units.filter((u) => cut.speechEdits?.[u.id]?.ops.some((op) => op.type === "cut"));
  const lines = lineIds.filter((id) => cut.lineCutMap?.[id] === "cut");
  const statuses = units.filter((u) => savedStatus(cut, u.id) === "cut");
  if (edits.length + lines.length + statuses.length === 0) return cut;

  return {
    ...cut,
    cutMap: setStatuses(cut, sceneUnits, new Map(statuses.map((u) => [u.id, "kept"]))),
    lineCutMap: patch(cut.lineCutMap, Object.fromEntries(lines.map((id) => [id, undefined]))),
    speechEdits: patch(cut.speechEdits, Object.fromEntries(edits.map(({ id }) => {
      const kept = cut.speechEdits![id].ops.filter((op) => op.type !== "cut");
      return [id, kept.length > 0 ? { unitId: id, ops: kept } : undefined];
    }))),
  };
}

/** Take back that some units were cut as a whole. Lines and words that were cut in them stay cut. */
export function uncutUnits(cut: Cut, sceneUnits: ScriptUnit[], unitIds: string[]): Cut {
  if (unitIds.length === 0) return cut;
  return { ...cut, cutMap: setStatuses(cut, sceneUnits, new Map(unitIds.map((id) => [id, "kept"]))) };
}

/**
 * Give a speech to other speakers, or back to its own with `null`. The parts that follow its
 * inline directions go with it, unless they have already been given to someone else.
 */
export function reassignSpeech(cut: Cut, sceneUnits: ScriptUnit[], unitId: string, speakers: string[] | null): Cut {
  const speeches = sceneUnits.filter((u): u is Speech => u.type === "speech");
  const speech = speeches.find((u) => u.id === unitId);
  if (!speech) return cut;
  const speakersOf = (u: Speech) => effectiveSpeakers(cut, u).join();
  const parts = speeches.filter((u) =>
    u === speech || (/^(?::sn\d+)+$/.test(u.id.slice(unitId.length)) && u.id.startsWith(unitId) && speakersOf(u) === speakersOf(speech))
  );
  const changes = parts.map((u) => {
    const isOriginal = !speakers?.length || speakers.join() === originalSpeakers(u).join();
    return [u.id, isOriginal ? undefined : speakers] as const;
  });
  if (changes.every(([id, to]) => cut.speechReassignments?.[id]?.join() === to?.join())) return cut;
  return { ...cut, speechReassignments: patch(cut.speechReassignments, Object.fromEntries(changes)) };
}

/** Return one speech to how the play has it: cuts, added words, speaker and delivery note. */
export function restoreSpeech(cut: Cut, sceneUnits: ScriptUnit[], unitId: string): Cut {
  const restored = reassignSpeech(restoreUnits(cut, sceneUnits, [unitId]), sceneUnits, unitId, null);
  if (!cut.speechEdits?.[unitId] && cut.deliveryNoteEdits?.[unitId] === undefined) return restored;
  const without = <T,>(record: Record<string, T> | undefined) => patch(record, { [unitId]: undefined });
  return { ...restored, speechEdits: without(restored.speechEdits), deliveryNoteEdits: without(restored.deliveryNoteEdits) };
}

// ---------------------------------------------------------------------------
// Words added to a line
// ---------------------------------------------------------------------------

/**
 * Add words to a line, or change words added before. Changed words stay where they are. `at`: the words to
 * change, the character to add words before, or a struck character and a half, such as 3.5, to replace what is cut.
 */
export function setWords(cut: Cut, unitId: string, line: Line, at: number | AddedWords, typed: string): Cut {
  const text = typed.trim();
  const ops = cut.speechEdits?.[unitId]?.ops ?? [];
  const inLine = ops.filter((op) => op.lineId === line.id);
  const words = addedWords(line.id, inLine);
  const old = typeof at === "object" ? at : null;
  if (!text || (old && (!words.includes(old) || old.text.trim() === text))) return cut;

  const place = typeof at === "object" ? at.offset : endOfCut(inLine, words, at);
  const index = old ? words.indexOf(old) : words.filter((other) => other.offset <= place).length;
  const offset = placeWords(line.text, inLine, place, words[index - 1], text);
  const added: AddedWords = { type: "insert", lineId: line.id, offset, text };
  const others = ops.filter((op) => op.type === "cut" || op.lineId !== line.id);
  const next = [...others, ...words.toSpliced(index, old ? 1 : 0, added)];
  return { ...cut, speechEdits: { ...cut.speechEdits, [unitId]: { unitId, ops: next } } };
}

export function removeWords(cut: Cut, unitId: string, words: AddedWords): Cut {
  const ops = cut.speechEdits?.[unitId]?.ops ?? [];
  if (!ops.includes(words)) return cut;
  const next = ops.filter((op) => op !== words);
  return { ...cut, speechEdits: patch(cut.speechEdits, { [unitId]: next.length > 0 ? { unitId, ops: next } : undefined }) };
}

// ---------------------------------------------------------------------------
// Inserted speeches and stage directions
// ---------------------------------------------------------------------------

/** Move everything that follows one unit so that it follows another. */
export function moveFollowers(cut: Cut, rename: (anchorId: string, item: Insertion | InsertedSD | null) => string): Cut {
  const move = <T extends Insertion | InsertedSD>(items: Record<string, T> | undefined) =>
    items && Object.fromEntries(Object.entries(items).map(([id, item]) => {
      const afterUnitId = rename(item.afterUnitId, item);
      return [id, afterUnitId === item.afterUnitId ? item : { ...item, afterUnitId }];
    }));
  return moveSceneSplits(
    { ...cut, insertions: move(cut.insertions), insertedSDs: move(cut.insertedSDs) },
    (anchorId) => rename(anchorId, null)
  );
}

/**
 * Save what the director inserted in the order it has on screen: each item follows the one right
 * before it. If two followed the same unit, nothing would say which of them comes first.
 *
 * A scene division is drawn right after its unit, before anything inserted there. `dividesAfter`
 * gives the unit it follows now.
 */
function saveOrder(cut: Cut, order: string[], dividesAfter: (unitId: string) => string): Cut {
  const previous = new Map(order.map((id, i) => [id, order[i - 1]]));
  const moved = moveFollowers(cut, (anchorId, item) => (item ? previous.get(item.id) ?? anchorId : dividesAfter(anchorId)));
  const placed = Object.values(moved.insertions ?? {}).filter((item) => previous.has(item.id));
  return { ...moved, insertions: patch(moved.insertions, Object.fromEntries(placed.map((item) => [item.id, { ...item, directlyAfter: true }]))) };
}

/** Add a speech or stage direction right after a unit, before a scene division that is there, or at the top of the scene. */
export function insertItem(cut: Cut, sceneUnits: ScriptUnit[], item: { speech: Insertion } | { direction: InsertedSD }): Cut {
  const added = "speech" in item ? item.speech : item.direction;
  const ids = sceneUnits.map((u) => u.id);
  const at = ids.indexOf(added.afterUnitId) + 1; // 0 at the top
  return saveOrder(
    "speech" in item
      ? { ...cut, insertions: { ...cut.insertions, [added.id]: item.speech } }
      : { ...cut, insertedSDs: { ...cut.insertedSDs, [added.id]: item.direction } },
    [...ids.slice(0, at), added.id, ...ids.slice(at)],
    (unitId) => (unitId === added.afterUnitId ? added.id : unitId)
  );
}

/** Remove an inserted speech or stage direction. What followed it stays in the same place. */
export function removeInserted(cut: Cut, sceneUnits: ScriptUnit[], itemId: string): Cut {
  const item = cut.insertions?.[itemId] ?? cut.insertedSDs?.[itemId];
  if (!item) return cut;
  const ids = sceneUnits.map((u) => u.id);
  const order = ids[0] === itemId ? [item.afterUnitId, ...ids] : ids; // it follows the top of the scene
  const unitBefore = order[order.indexOf(itemId) - 1];
  const lineIds = "lines" in item ? item.lines.map((l) => l.id) : [];
  const without = <T,>(record: Record<string, T> | undefined, ids: string[] = [itemId]) =>
    patch(record, Object.fromEntries(ids.map((id) => [id, undefined])));
  return saveOrder({
    ...cut,
    insertions: without(cut.insertions),
    insertedSDs: without(cut.insertedSDs),
    cutMap: without(cut.cutMap) ?? {},
    lineCutMap: without(cut.lineCutMap, lineIds),
    speechEdits: without(cut.speechEdits),
    speechReassignments: without(cut.speechReassignments),
    stageDirectionEdits: without(cut.stageDirectionEdits),
    sdFlagOverrides: without(cut.sdFlagOverrides),
    stageDurations: without(cut.stageDurations, [itemId, ...lineIds]),
  }, order.filter((id) => id !== itemId), (unitId) => (unitId === itemId ? unitBefore : unitId));
}

// ---------------------------------------------------------------------------
// Splitting and merging speeches
// ---------------------------------------------------------------------------

/** A place in the uncut speech. `pre` is true in the words before a line's inline direction. */
interface Place {
  line: number;
  pre: boolean;
  offset: number;
}

/** A run of the uncut speech's text, as one line of one unit. */
interface Piece {
  unit: Speech;
  lineId: string;
  start: Place;
  length: number;
}

const isBefore = (a: Place, b: Place) =>
  a.line !== b.line ? a.line < b.line : a.pre !== b.pre ? a.pre : a.offset < b.offset;
const contains = (piece: Piece, place: Place) =>
  piece.start.line === place.line && piece.start.pre === place.pre &&
  place.offset >= piece.start.offset && place.offset < piece.start.offset + piece.length;

/**
 * Find which part of the uncut speech each unit shows. The words are swapped for numbered
 * characters, expanded as usual, and read back, so this cannot drift from how speeches are
 * really divided.
 */
function layOut(speech: Speech, splits: Cut["speechSplits"]) {
  const places: Place[] = [];
  const number = (text: string, line: number, pre: boolean) =>
    Array.from({ length: text.length }, (_, offset) =>
      /\s/.test(text[offset]) ? text[offset] : String.fromCharCode(0x3400 + places.push({ line, pre, offset }) - 1)
    ).join("");
  const numbered: Speech = {
    ...speech,
    lines: speech.lines.map((l, i): Line => ({
      ...l,
      ...(l.stageNotePre !== undefined && { stageNotePre: number(l.stageNotePre, i, true) }),
      text: number(l.text, i, false),
    })),
  };
  const placeOf = (text: string): Place | null => {
    const at = text.search(/\S/);
    if (at === -1) return null;
    const place = places[text.charCodeAt(at) - 0x3400];
    return { ...place, offset: place.offset - at };
  };

  const splitParts = expandSplits([numbered], splits) as Speech[];
  const units = expandStageNotes(splitParts);
  const speeches = units.filter((u): u is Speech => u.type === "speech");
  const pieces = speeches.flatMap((unit) =>
    unit.lines.flatMap((l): Piece[] => {
      const start = placeOf(l.text);
      return start ? [{ unit, lineId: l.id, start, length: l.text.length }] : [];
    })
  );
  return {
    speeches,
    pieces,
    /** Inline directions keep their order however the speech is divided */
    directionIds: units.filter((u) => u.type === "stage").map((u) => u.id),
    /** Where each split part begins */
    boundaries: splitParts.map((p) => placeOf(p.lines[0].stageNotePre ?? p.lines[0].text)!),
  };
}

/** The saved form of a speech divided at these places: part 2 of part 2 is part 3, and so on. */
function encodeSplits(speech: Speech, boundaries: Place[]): NonNullable<Cut["speechSplits"]> {
  const splits: NonNullable<Cut["speechSplits"]> = {};
  let id = speech.id;
  for (let i = 1; i < boundaries.length; i++) {
    const [from, to] = [boundaries[i - 1], boundaries[i]];
    const line = speech.lines[to.line];
    const isLineStart = to.pre === (line.stageNotePre !== undefined) && !(line.stageNotePre ?? line.text).slice(0, to.offset).trim();
    const sameRun = from.line === to.line && from.pre === to.pre;
    splits[id] = {
      splitAtLineIndex: to.line - from.line,
      ...(!isLineStart && { splitAtWordOffset: to.offset - (sameRun ? from.offset : 0) }),
      ...(!isLineStart && to.pre && { splitInStageNotePre: true }),
    };
    id = `${id}:s2`;
  }
  return splits;
}

/**
 * Divide a speech differently and carry everything saved against its old parts over to the
 * new ones: cuts, added words, speakers, song marks, and whatever was inserted after them.
 *
 * Words added where one part ends and the next begins belong to the first, except `opening`: those begin the
 * part that starts at character `at`.
 */
function redivide(cut: Cut, speech: Speech, newBoundaries: Place[], opening: AddedWords[] = [], at = 0): Cut {
  const before = layOut(speech, cut.speechSplits);
  const newSplits = encodeSplits(speech, newBoundaries);
  const after = layOut(speech, newSplits);

  const isOwnSplit = (id: string) => id.startsWith(speech.id) && /^(:s2)*$/.test(id.slice(speech.id.length));
  const oldPieceAt = (place: Place) => before.pieces.find((p) => contains(p, place));
  const newPieceAt = (place: Place) => after.pieces.find((p) => contains(p, place));
  /** First and last spoken character of a unit's pieces */
  const firstPlace = (piece: Piece): Place => piece.start;
  const lastPlace = (piece: Piece): Place => ({ ...piece.start, offset: piece.start.offset + piece.length - 1 });

  // --- Words cut or added, as ranges of the uncut speech ---
  const cutRanges: Array<{ start: Place; end: number }> = [];
  const additions: Array<{ op: AddedWords; place: Place; hidden: boolean }> = [];
  for (const unit of before.speeches) {
    for (const op of cut.speechEdits?.[unit.id]?.ops ?? []) {
      const piece = before.pieces.find((p) => p.unit === unit && p.lineId === op.lineId);
      // Version 1 left edits behind on lines that had moved to another part, or past the end of a shorter one
      if (!piece) continue;
      const placeAt = (offset: number): Place => ({ ...piece.start, offset: piece.start.offset + Math.min(offset, piece.length) });
      if (op.type === "cut") cutRanges.push({ start: placeAt(op.start), end: placeAt(op.end).offset });
      else additions.push({
        op,
        place: placeAt(op.offset),
        hidden: savedStatus(cut, unit.id) === "cut" || cut.lineCutMap?.[op.lineId] === "cut",
      });
    }
  }

  // --- Statuses ---
  const oldLineIsCut = (piece: Piece) => cut.lineCutMap?.[piece.lineId] === "cut";
  const cutMap: Record<string, Status> = { ...cut.cutMap };
  before.speeches.forEach((u) => delete cutMap[u.id]);
  const lineCuts: Record<string, Status | undefined> = Object.fromEntries(before.pieces.map((p) => [p.lineId, undefined]));
  const editsByUnit: Record<string, EditOp[]> = {};
  /** The old pieces a new piece is made of */
  const sourcesOf = (p: Piece) => before.pieces.filter((old) => contains(p, firstPlace(old)) || contains(old, firstPlace(p)));
  // The words before and after an inline direction share a line id, so a line stays cut only
  // if everything that now has its id was cut
  for (const { lineId } of after.pieces) {
    const sources = after.pieces.filter((p) => p.lineId === lineId).flatMap(sourcesOf);
    lineCuts[lineId] = sources.length > 0 && sources.every(oldLineIsCut) ? "cut" : undefined;
  }

  for (const unit of after.speeches) {
    const pieces = after.pieces.filter((p) => p.unit === unit);
    const sources = pieces.map(sourcesOf);
    const unitIsCut = sources.flat().length > 0 && sources.flat().every((old) => savedStatus(cut, old.unit.id) === "cut");
    if (savedStatus({ ...cut, cutMap }, unit.id) !== (unitIsCut ? "cut" : "kept")) cutMap[unit.id] = unitIsCut ? "cut" : "kept";

    const ops: EditOp[] = (editsByUnit[unit.id] = []);
    pieces.forEach((piece, i) => {
      const from = piece.start.offset;
      const to = from + piece.length;
      const cutSpan = (start: number, end: number) => {
        const s = Math.max(start, from) - from;
        const e = Math.min(end, to) - from;
        if (s < e) ops.push({ type: "cut", lineId: piece.lineId, start: s, end: e });
      };
      for (const old of sources[i]) {
        // A merge can join a cut part to a kept one, or a cut half-line to a kept half
        const partIsCut = !unitIsCut && savedStatus(cut, old.unit.id) === "cut";
        const halfIsCut = lineCuts[piece.lineId] !== "cut" && oldLineIsCut(old);
        if (partIsCut || halfIsCut) cutSpan(old.start.offset, old.start.offset + old.length);
      }
      for (const range of cutRanges) {
        if (range.start.line === piece.start.line && range.start.pre === piece.start.pre) cutSpan(range.start.offset, range.end);
      }
    });
  }
  // In the order they are read, because words that stood apart can come to the same place at the end of a part
  for (const { op, place, hidden } of additions.sort((a, b) => a.place.offset - b.place.offset)) {
    const inRun = after.pieces.filter((p) => p.start.line === place.line && p.start.pre === place.pre);
    const isOpening = opening.includes(op);
    const from = isOpening ? Math.max(place.offset, at) : place.offset;
    // Words at the start of a part stay there. Others at that place belong to the part before.
    const piece = inRun.findLast(({ start }) => start.offset < from || (start.offset === from && (isOpening || op.offset === 0))) ?? inRun[0];
    if (!piece) continue;
    // A word added to text that was then cut must not reappear when that text joins kept text
    const stillHidden = lineCuts[piece.lineId] === "cut" || savedStatus({ ...cut, cutMap }, piece.unit.id) === "cut";
    if (hidden && !stillHidden) continue;
    const offset = Math.min(Math.max(from - piece.start.offset, 0), piece.length);
    // The spaces that older versions saved with them fit the old place only
    const text = piece.start.offset + offset === place.offset ? op.text : op.text.trim();
    editsByUnit[piece.unit.id].push({ type: "insert", lineId: piece.lineId, offset, text });
  }

  // --- Values saved per unit, line, or direction ---
  /** Give each new part the value of the old part its first words came from, or of the first that is not cut. */
  const perUnit = <T,>(record: Record<string, T> | undefined) => patch(record, {
    ...Object.fromEntries(before.speeches.map((u) => [u.id, undefined])),
    ...Object.fromEntries(after.speeches.map((u) => {
      const sources = after.pieces.filter((p) => p.unit === u).flatMap(sourcesOf);
      const old = sources.find((p) => savedStatus(cut, p.unit.id) === "kept") ?? sources[0];
      return [u.id, old && record?.[old.unit.id]];
    })),
  });
  const perLine = <T,>(record: Record<string, T> | undefined) => patch(record, {
    ...Object.fromEntries(before.pieces.map((p) => [p.lineId, undefined])),
    ...Object.fromEntries(after.pieces.map((p) => {
      const old = oldPieceAt(firstPlace(p));
      return [p.lineId, old && record?.[old.lineId]];
    })),
  });
  const perDirection = <T,>(record: Record<string, T> | undefined) => patch(record, {
    ...Object.fromEntries(before.directionIds.map((id) => [id, undefined])),
    ...Object.fromEntries(after.directionIds.map((id, i) => [id, record?.[before.directionIds[i]]])),
  });

  // Added minutes and notes belong to one place, so they move once instead of being copied
  const durations: Record<string, number | undefined> = Object.fromEntries(
    [...before.speeches, ...after.speeches].flatMap((u) => [u.id, ...u.lines.map((l) => l.id)]).map((id) => [id, undefined])
  );
  const addMinutes = (id: string | undefined, minutes: number | undefined) => {
    if (id && minutes) durations[id] = (durations[id] ?? 0) + minutes;
  };
  const notes: Record<string, string | undefined> = Object.fromEntries(
    [...before.speeches, ...after.speeches].map((u) => [u.id, undefined])
  );
  for (const unit of before.speeches) {
    const start = firstPlace(before.pieces.find((p) => p.unit === unit)!);
    const now = newPieceAt(start)?.unit;
    addMinutes(now?.id, cut.stageDurations?.[unit.id]);
    const startsHere = now && !isBefore(firstPlace(after.pieces.find((p) => p.unit === now)!), start);
    if (startsHere) notes[now.id] = cut.deliveryNoteEdits?.[unit.id];
  }
  const isSpoken = (piece: Piece) => (
    lineCuts[piece.lineId] !== "cut" && savedStatus({ ...cut, cutMap }, piece.unit.id) !== "cut" &&
    !cutRanges.some(({ start, end }) => contains(piece, start) && start.offset === piece.start.offset && end >= start.offset + piece.length)
  );
  const countedLines = new Set<string>();
  for (const { lineId } of before.pieces) {
    if (countedLines.has(lineId)) continue; // both halves around a direction share an id
    countedLines.add(lineId);
    // To the first piece of the line that is still spoken, or the minutes would not count
    const now = after.pieces.filter((p) => sourcesOf(p).some((old) => old.lineId === lineId));
    addMinutes((now.find(isSpoken) ?? now[0])?.lineId, cut.stageDurations?.[lineId]);
  }

  // --- Speakers. Old splits could name the second part's speaker in the split itself ---
  const reassignments = perUnit({
    ...cut.speechReassignments,
    ...Object.fromEntries(before.speeches
      .filter((u) => u.characterId !== speech.characterId && !cut.speechReassignments?.[u.id])
      .map((u) => [u.id, [u.characterId]])),
  });

  // --- What was inserted after a part goes after the new part that holds its last words ---
  const renamed = new Map(before.directionIds.map((id, i) => [id, after.directionIds[i]]));
  const lastPieceOf = (unit: Speech) => before.pieces.filter((p) => p.unit === unit).at(-1)!;
  for (const unit of before.speeches) renamed.set(unit.id, newPieceAt(lastPlace(lastPieceOf(unit)))!.unit.id);
  const order = new Set<string>();
  /** The last thing on screen, now, of all that came up to each unit */
  const lastUpTo = new Map<string, string>();
  for (const { id } of expandScene([speech], cut, [])) {
    order.add(renamed.get(id) ?? id);
    lastUpTo.set(id, [...order].at(-1)!);
  }

  return saveOrder({
    ...cut,
    speechSplits: patch(cut.speechSplits, {
      ...Object.fromEntries(Object.keys(cut.speechSplits ?? {}).filter(isOwnSplit).map((id) => [id, undefined])),
      ...newSplits,
    }),
    cutMap: perDirection(cutMap) ?? {},
    lineCutMap: patch(cut.lineCutMap, lineCuts),
    speechEdits: patch(cut.speechEdits, {
      ...Object.fromEntries(before.speeches.map((u) => [u.id, undefined])),
      ...Object.fromEntries(Object.entries(editsByUnit).map(([id, ops]) => [id, ops.length > 0 ? { unitId: id, ops } : undefined])),
    }),
    speechReassignments: reassignments,
    deliveryNoteEdits: patch(cut.deliveryNoteEdits, notes),
    stageDurations: perDirection(patch(cut.stageDurations, durations)),
    sdFlagOverrides: perDirection(perUnit(cut.sdFlagOverrides)),
    lineSongOverrides: perLine(cut.lineSongOverrides),
    partIndentOverrides: perLine(cut.partIndentOverrides),
    stageDirectionEdits: perDirection(cut.stageDirectionEdits),
    sdTextEdits: perDirection(cut.sdTextEdits),
    removals: cut.removals?.map((removal) => ({ ...removal, changes: perDirection(perUnit(removal.changes)) ?? {} })),
  }, [...order], (unitId) => lastUpTo.get(unitId) ?? unitId);
}

/**
 * Split a speech so that its second part begins with a word: a word of the play, or added words with the cut
 * words they replace. `unitId` and the position are as shown on screen, so any part of a speech can be split again.
 *
 * @param speech the speech as it is in the play, before any splits
 * @param shownAt any character of that word, in the line with its cut and added words
 */
export function splitSpeech(cut: Cut, speech: Speech, unitId: string, lineIndex: number, shownAt = 0): Cut {
  const { speeches, pieces, boundaries } = layOut(speech, cut.speechSplits);
  const lineId = speeches.find((u) => u.id === unitId)?.lines[lineIndex]?.id;
  const piece = pieces.find((p) => p.unit.id === unitId && p.lineId === lineId);
  if (!piece) return cut;

  const line = speech.lines[piece.start.line];
  const text = (piece.start.pre ? line.stageNotePre! : line.text).slice(piece.start.offset, piece.start.offset + piece.length);
  let ops = cut.speechEdits?.[unitId]?.ops ?? [];
  const word = wordAt(text, applyEditsToLine(piece.lineId, text, ops), shownAt);
  // Each part needs a word of the play
  if (!word || word.start === text.length) return cut;
  const at: Place = { ...piece.start, offset: piece.start.offset + word.start };
  if (!boundaries.some((b) => isBefore(b, at))) return cut;
  if (boundaries.some((b) => !isBefore(b, at) && !isBefore(at, b))) return cut;
  let { added } = word;
  if (added && word.from) {
    const typed = added.text.trim();
    // The part before the split stays in front of it
    const before = { ...added, offset: Math.min(added.offset, word.start), text: typed.slice(0, word.from).trim() };
    const after = { ...added, text: typed.slice(word.from) };
    ops = ops.flatMap((op) => (op === added ? [before, after] : [op]));
    cut = { ...cut, speechEdits: { ...cut.speechEdits, [unitId]: { unitId, ops } } };
    added = after;
  }
  const words = addedWords(piece.lineId, ops);
  const opening = added ? words.slice(words.indexOf(added)) : [];
  return redivide(cut, speech, [...boundaries, at].sort((a, b) => (isBefore(a, b) ? -1 : 1)), opening, at.offset);
}

/** Join a split-off part ("X:s2") back to the part before it. */
export function mergeSpeech(cut: Cut, speech: Speech, laterPartId: string): Cut {
  const { boundaries } = layOut(speech, cut.speechSplits);
  const index = laterPartId.slice(speech.id.length).split(":s2").length - 1;
  if (index < 1 || index >= boundaries.length) return cut;
  return redivide(cut, speech, boundaries.filter((_, i) => i !== index));
}
