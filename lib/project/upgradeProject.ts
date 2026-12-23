import type { EditOp } from "@/types/edit";
import type { Line, ScriptUnit, Speech } from "@/types/play";
import type { Cut, Project } from "@/types/project";
import { FOLLOWS } from "@/lib/cuts/applyEdits";
import { patch } from "@/lib/cuts/editCut";
import { moveSceneSplits } from "@/lib/cuts/SceneSubdivisionUtils";
import { continuedUnitId, expandSplits, expandStageNotes } from "@/lib/cuts/expandUtils";
import { savedStatus } from "@/lib/cuts/sceneUnits";
import { addCastPairsToChosen } from "./castOptions";
import { CHANGED_SINCE_2, CHANGED_SPEECHES, type ChangedSpeech } from "./changedSpeeches";
import { SPEECHES_WITH_DIRECTIONS } from "./speechesWithDirections";

/** Stored with each project, so that `upgradeProject` knows what it was saved against */
export const PROJECT_VERSION = 4;

/** Bring a project saved by an older version up to date with how the plays are read now. */
export function upgradeProject(project: Project): Project {
  if (project.version >= PROJECT_VERSION) return project;
  const upgraded = project.version >= 3 ? project : toVersion3(project);
  const cuts = project.playId === "LLL" ? upgraded.cuts.map(joinNotesOfKing) : upgraded.cuts;
  return { ...upgraded, version: PROJECT_VERSION, cuts };
}

function toVersion3(project: Project): Project {
  if (project.version === 2) {
    const changed = Object.entries(CHANGED_SINCE_2[project.playId] ?? {});
    return { ...project, cuts: project.cuts.map((cut) => upgradeCutOf2(cut, changed)) };
  }
  const speeches: Array<[id: string, speech: ChangedSpeech]> = [
    ...Object.entries(CHANGED_SPEECHES[project.playId] ?? {}),
    ...Object.entries(SPEECHES_WITH_DIRECTIONS[project.playId] ?? {}).map(([id, lines]): [string, ChangedSpeech] => [id, { lines }]),
  ];
  const actorIds = project.actors.map((actor) => actor.id);
  return addCastPairsToChosen({
    ...project,
    assignments: project.assignments.filter(({ actorId }) => actorIds.includes(actorId)),
    // Version 1 left the parts of a deleted actor in the cast options, and in the cast when such an option
    // was chosen. It could also save 0 actors as the wish.
    castOptions: project.castOptions?.map((option) => ({
      ...option,
      assignments: option.assignments.filter(({ actorId }) => actorIds.includes(actorId)),
      desiredActorCount: option.desiredActorCount || undefined,
    })),
    cuts: project.cuts.map((cut) => upgradeCut(cut, speeches)),
  });
}

const isPartOf = (id: string, whole: string) => `${id}:`.startsWith(`${whole}:`);

const pick = <T>(saved: Record<string, T> | undefined, isKept: (id: string, item: T) => boolean) => (
  saved && Object.fromEntries(Object.entries(saved).filter(([id, item]) => isKept(id, item)))
);

/**
 * Version 1 saved some work without ever showing it: a second split of a speech, what was added after
 * something else that was added, and whatever belonged to a part of a speech that is gone. All of it
 * would show now, so it goes, and the script stays as it was.
 */
function upgradeCut(saved: Cut, speeches: Array<[id: string, speech: ChangedSpeech]>): Cut {
  const speechSplits = pick(saved.speechSplits, (id) => !id.includes(":"));

  // Where each part that version 1 showed of a speech is now, and each direction inside one, in its order
  const places = new Map<string, string>();
  const withParts = speeches.map(([id]) => id);
  for (const id of Object.keys(speechSplits ?? {})) {
    if (!withParts.includes(id)) places.set(id, id).set(`${id}:s2`, `${id}:s2`);
  }
  const cut = speeches.reduce<Cut>((c, [id, speech]) => moveSpeech(c, id, speech, places, 1), { ...saved, speechSplits });

  const order = [...places.keys()];
  const isAdded = (id: string) => Boolean(saved.insertions?.[id] ?? saved.insertedSDs?.[id]);
  // Speeches could only be added after a speech, or after the second part of one that was split
  const insertions = pick(saved.insertions, (_, { afterUnitId: id }) => (
    !isAdded(id) && (!id.includes(":") || (id.endsWith(":s2") && order.some((part) => isPartOf(part, id))))
  ));
  const directions = Object.values(saved.insertedSDs ?? {})
    .filter(({ afterUnitId: id }) => (
      insertions?.[id] || (!isAdded(id) && (!id.includes(":") || places.has(id)))
    ))
    .sort((a, b) => order.indexOf(a.afterUnitId) - order.indexOf(b.afterUnitId));
  // Joining a speech did not move the division after its second part. It follows the whole speech now.
  const shownPart = (id: string) => {
    const [speechId] = id.split(":");
    return places.has(id) ? id : order.findLast((part) => isPartOf(part, speechId)) ?? speechId;
  };
  const placeOf = (id: string) => places.get(id) ?? id;
  // Where the speech before a division was one that had been added and is gone, the pause was at the end of the scene
  const pauses = { ...saved.pauses };
  for (const [sceneId, splits] of Object.entries(saved.sceneSubdivisions ?? {})) {
    const sceneEnd = `after:${sceneId}`;
    splits.forEach(({ afterUnitId: id }, i) => {
      const pause = pauses[`${sceneEnd}:p${i}`];
      const isAtEnd = pause && !id.includes("sp-") && !insertions?.[id];
      if (isAtEnd && pause.minutes > (pauses[sceneEnd]?.minutes ?? -1)) pauses[sceneEnd] = pause;
    });
  }

  return moveSceneSplits({
    ...cut,
    pauses,
    insertions,
    insertedSDs: saved.insertedSDs && Object.fromEntries(
      directions.map((sd) => [sd.id, { ...sd, afterUnitId: placeOf(sd.afterUnitId) }])
    ),
  }, (unitId) => {
    // Version 1 drew the line between two parts of a scene below the stage directions that were added there
    const part = shownPart(unitId);
    const above = directions.filter(({ afterUnitId: id }) => (
      placeOf(id) === placeOf(part) && order.indexOf(id) <= order.indexOf(part)
    ));
    return above.at(-1)?.id ?? placeOf(part);
  });
}

/** Version 2 showed all it saved, as the app does now. Only the speeches that read differently have to move. */
function upgradeCutOf2(saved: Cut, speeches: Array<[id: string, speech: ChangedSpeech]>): Cut {
  const places = new Map<string, string>();
  const cut = speeches.reduce((c, [id, speech]) => moveSpeech(c, id, speech, places, 2), saved);
  return moveAdded(cut, (id) => places.get(id) ?? id);
}

/** Let what was added to the script, and the divisions of scenes, follow other units. */
function moveAdded(cut: Cut, placeOf: (unitId: string) => string): Cut {
  const follow = <T extends { afterUnitId: string }>(items: Record<string, T> | undefined) => (
    items && Object.fromEntries(Object.entries(items).map(([id, item]) => [id, { ...item, afterUnitId: placeOf(item.afterUnitId) }]))
  );
  return moveSceneSplits({ ...cut, insertions: follow(cut.insertions), insertedSDs: follow(cut.insertedSDs) }, placeOf);
}

/**
 * Love's Labor's Lost 4.3. Up to version 3 "[To Longaville.]" stood above the King's name and "[coming forward]" beside
 * it. Now both stand beside it (see `expandStageNotes`). If the first one was cut or had other words, the note has to
 * say so. Minutes it had as a song or a dance go to his words, and what was added after it stays above the name.
 */
function joinNotesOfKing(cut: Cut): Cut {
  const isDirection = (id: string) => /^ftln-1496(?::a)*:sd$/.test(id);
  const others = <T>(values: Record<string, T> | undefined) => pick(values, (id) => !isDirection(id));
  const savedFor = <T>(values: Record<string, T> | undefined) => Object.entries(values ?? {}).find(([id]) => isDirection(id))?.[1];
  const speechId = "sp-1496:sn0";
  const note = cut.deliveryNoteEdits?.[speechId];
  const words = savedFor(cut.sdTextEdits);
  const isGone = savedFor(cut.cutMap) === "cut";
  const joined = [note ?? "[coming forward]", isGone ? "" : `[${words ?? "To Longaville."}]`].filter(Boolean).join(" ");
  const isChanged = isGone || note !== undefined || words !== undefined;
  const minutes = isGone ? undefined : savedFor(cut.stageDurations);

  // The last thing before the King's name: Longaville's speech, or what was added after it
  let last = "sp-1492";
  while (cut.speechSplits?.[last]) last += ":s2";
  const added = [...Object.values(cut.insertedSDs ?? {}), ...Object.values(cut.insertions ?? {})];
  for (let next; (next = added.findLast(({ afterUnitId }) => afterUnitId === last)); ) last = next.id;
  return moveAdded({
    ...cut,
    cutMap: others(cut.cutMap) ?? {},
    deliveryNoteEdits: isChanged ? { ...cut.deliveryNoteEdits, [speechId]: joined } : cut.deliveryNoteEdits,
    sdTextEdits: others(cut.sdTextEdits),
    sdFlagOverrides: others(cut.sdFlagOverrides),
    stageDirectionEdits: others(cut.stageDirectionEdits),
    stageDurations: patch(
      others(cut.stageDurations),
      minutes ? { [speechId]: (cut.stageDurations?.[speechId] ?? 0) + minutes } : {}
    ),
  }, (id) => (isDirection(id) ? last : id));
}

const isSpoken = ({ start, end }: Stretch) => start < end;

type SpeechSplit = NonNullable<Cut["speechSplits"]>[string];
type Words = NonNullable<ChangedSpeech["words"]>;

/** From character `from` of an old line, the words are now in `line` from character `at`. */
interface MovedPiece {
  from: number;
  line: string;
  at: number;
  beforeDirection?: boolean;
}

const isSamePlace = (a: MovedPiece, b: MovedPiece | undefined): b is MovedPiece => (
  a.line === b?.line && a.beforeDirection === b.beforeDirection
);

/** One line of one part of a speech: characters `start` to `end` of the words before or after the direction in a line */
interface Piece {
  unitId: string;
  lineId: string;
  line: string;
  beforeDirection: boolean;
  start: number;
  end: number;
}

/** Characters `start` to `end` of a line as a part of a speech has it */
interface Stretch {
  unitId: string;
  lineId: string;
  start: number;
  end: number;
}

/** Move what version 1 or 2 saved for a speech to the lines and parts it has now, and add those parts to `places`. */
function moveSpeech(
  cut: Cut, speechId: string, { lines, words = {}, song, unitBefore }: ChangedSpeech, places: Map<string, string>, version: 1 | 2
): Cut {
  const [linesThen, linesNow] = (typeof lines === "string" ? [lines, lines] : lines).map(readLines);
  const [then, now] = [linesThen, linesNow].map((its) => ({ type: "speech", id: speechId, lines: its }) as Speech);
  const split = cut.speechSplits?.[speechId];
  const isMoved = Object.keys(words).length > 0 || String(linesThen.map(({ id }) => id)) !== String(linesNow.map(({ id }) => id));
  const movedSplits = version === 1 || isMoved
    ? moveSplits(cut.speechSplits, then, now, words) : pick(cut.speechSplits, (id) => isPartOf(id, speechId)) ?? {};
  const before = expandStageNotes(split && version === 1 ? divideThen(then, split) : expandSplits([then], cut.speechSplits));
  const newSplits = splitWhereSpeakersMeet(movedSplits, before, now, words, cut.speechReassignments);
  const after = expandStageNotes(expandSplits([now], newSplits));
  const piecesNow = after.flatMap(readPieces);
  // A line split between two words is "L:a" in one part and "L:b" in the next, and its direction "L:a:sd"
  const directionNow = (id: string) => after.find((unit) => (
    unit.type === "stage" && unit.id.replace(":a", "") === id.replace(":a", "")
  ))?.id;

  // Version 1 made one direction of two that stand apart in a line. The second has to go too when that one was cut, or
  // had other words
  const laterDirections = after.flatMap((unit) => {
    const [, lineId] = /^(.*?)(?::[ab])*:sd\d+$/.exec(unit.id) ?? [];
    const old = before.filter(({ id }) => lineId && id.startsWith(`${lineId}:`)).map(({ id }) => id);
    const isGone = cut.cutMap[old[0]] === "cut" || old.some((id) => cut.sdTextEdits?.[id] !== undefined);
    return isGone ? [[unit.id, "cut" as const]] : [];
  });

  const allMoved = linesThen.flatMap(({ id }) => piecesOf(id, words));

  /** Where characters `start` to `end` of a line of version 1 are now. Words that are gone give an empty stretch. */
  const find = (piece: Piece, start: number, end: number): Stretch[] => {
    const moved: MovedPiece[] = piece.beforeDirection
      ? [{ from: 0, line: piece.line, at: 0, beforeDirection: true }] // these words are where they were
      : piecesOf(piece.line, words);
    const found: Stretch[] = [];
    moved.forEach((to, i) => {
      const next: MovedPiece | undefined = moved[i + 1];
      const first = Math.max(piece.start + Math.max(start, 0), to.from);
      const last = Math.min(piece.start + end, piece.end, next?.from ?? Infinity);
      if (first >= last) return;
      // White space that is gone counts as the start of the next words, and new quotation marks as part of theirs.
      // Words that were the next line can follow in the same line now.
      const isUpToNext = isSamePlace(to, next) && last === next.from;
      const following = allMoved.filter((other) => isSamePlace(to, other) && other.at > to.at).map(({ at }) => at);
      const limit = Math.min(isSamePlace(to, next) ? next.at : Infinity, ...following);
      const [from, until] = [first, isUpToNext ? Infinity : last].map((offset) => Math.min(offset - to.from + to.at, limit));
      for (const { unitId, lineId, ...now } of piecesNow) {
        if (now.line !== to.line || now.beforeDirection !== Boolean(to.beforeDirection)) continue;
        if (from >= now.end || Math.max(from + 1, until) <= now.start) continue;
        const stretch = { unitId, lineId, start: Math.max(from, now.start) - now.start, end: Math.min(until, now.end) - now.start };
        const previous = found.at(-1);
        if (previous?.unitId === unitId && previous.lineId === lineId) previous.end = stretch.end;
        else found.push(stretch);
      }
    });
    return found;
  };

  const parts: Array<Stretch & { oldPart: string }> = [];
  // Empty for a line that was split between two words: version 1 showed none of its marks
  const movedLines = new Map(linesThen.map(({ id }): [string, Stretch[]] => [id, []]));
  const opsNow: Record<string, EditOp[]> = {};
  const addOp = (unitId: string, op: EditOp) => (opsNow[unitId] ??= []).push(op);
  const withAddedWords = new Set<string>();
  // Version 1 printed the words before a direction twice if it split the words after it. The first printing counts, or
  // the second if the first was cut and nothing put in its place. How long these words were is not known here, so a cut
  // from their start counts as all of them, unless something was added to the second printing further on than it reaches.
  const [first, second] = before.flatMap((unit) => readPieces(unit).filter((piece) => piece.beforeDirection).map((piece) => ({
    line: piece.line, isLast: isRepeated(piece), isCut: cut.cutMap[unit.id] === "cut",
    ops: cut.speechEdits?.[unit.id]?.ops.filter((op) => op.lineId === piece.lineId) ?? [],
  }))).filter(({ line }, _, all) => line === all.find(({ isLast }) => isLast)?.line);
  const lastAdded = Math.max(...second?.ops.map((op) => (op.type === "insert" ? op.offset : -1)) ?? [], -1);
  const isSecondUsed = Boolean(second && !second.isCut) && (first.isCut || (
    first.ops.every((op) => op.type === "cut") && first.ops.some((op) => op.type === "cut" && op.start <= 0 && op.end > lastAdded)
  ));
  const isUnused = (piece: Piece) => isRepeated(piece) ? !isSecondUsed : isSecondUsed && piece.beforeDirection && piece.line === second.line;
  const addedAfterFirstPart = version === 1
    ? Object.values(cut.insertions ?? {}).findLast(({ afterUnitId }) => afterUnitId === speechId) : undefined;
  let place = unitBefore ?? speechId;
  for (const unit of before) {
    // The second part, and what followed the words and direction repeated in it, came after the speeches added to the first
    if (addedAfterFirstPart && (unit.id === `${speechId}:s2` || unit.id.endsWith(":b:sd"))) place = addedAfterFirstPart.id;
    if (unit.type === "stage") place = directionNow(unit.id) ?? place;
    for (const piece of readPieces(unit)) {
      const now = isUnused(piece) ? [] : find(piece, 0, Infinity).filter(isSpoken);
      parts.push(...now.map((stretch) => ({ ...stretch, oldPart: unit.id })));
      movedLines.set(piece.lineId, [...movedLines.get(piece.lineId) ?? [], ...now]);
      if (!isRepeated(piece)) place = now.at(-1)?.unitId ?? place;
      for (const op of cut.speechEdits?.[unit.id]?.ops ?? []) {
        if (op.lineId !== piece.lineId) continue;
        // What was cut in the printing that is gone goes with it. What was added there goes to the other one.
        if (isUnused(piece) && (op.type === "cut" || cut.cutMap[unit.id] === "cut")) continue;
        if (op.type === "cut") {
          find(piece, op.start, op.end).filter(isSpoken).forEach(({ unitId, lineId, start, end }) => addOp(unitId, { ...op, lineId, start, end }));
          continue;
        }
        // It stays between the same two words: before the next one, or after the one before if this part ends there.
        // Version 1 showed one from a longer part at the end of this part.
        const offset = Math.min(op.offset, piece.end - piece.start);
        const [next] = find(piece, offset, offset + 1);
        const [last] = find(piece, offset - 1, offset);
        const [there, at] = next && (isSpoken(next) || !last) ? [next, next.start] : [last, last?.end];
        if (!there) continue;
        // Someone who added words to both printings meant them once
        const spot = `${there.unitId} ${there.lineId} ${at}`;
        if (isUnused(piece) && withAddedWords.has(spot)) continue;
        if (!isUnused(piece)) withAddedWords.add(spot);
        // The space it stood after can be gone: "O , sir" is "O, sir" now
        const isSpaceGone = at > 0 && last && !isSpoken(last);
        addOp(there.unitId, { ...op, lineId: there.lineId, offset: at, text: isSpaceGone && !FOLLOWS.test(op.text) ? ` ${op.text.trimStart()}` : op.text });
      }
    }
    places.set(unit.id, place);
  }

  /** The words are not known here: one or two characters that are left are the full stop and the space at the end */
  const isCut = ({ unitId, lineId, start, end }: Stretch) => {
    let [left, reached] = [0, start];
    const cuts = opsNow[unitId]?.flatMap((op) => (
      op.type === "cut" && op.lineId === lineId && op.start < end && op.end > start ? [op] : []
    )) ?? [];
    for (const op of cuts.sort((a, b) => a.start - b.start)) {
      left += Math.max(0, op.start - reached);
      reached = Math.max(reached, op.end);
    }
    return reached > start && left + Math.max(0, end - reached) <= 2;
  };
  /** For what counts once for a whole line: the first of the lines it is now that is still spoken */
  const firstKept = (stretches: Stretch[]) => [...stretches.filter((line) => !isCut(line)), ...stretches].slice(0, 1);
  /** `join` makes one value of the values of two lines that are one line now */
  const perLine = <T>(values: Record<string, T> | undefined, choose = (stretches: Stretch[]) => stretches, join = (_: T, later: T) => later) => {
    if (!values) return undefined;
    const now: Record<string, T> = {};
    for (const [id, value] of Object.entries(values)) {
      const stretches = movedLines.get(id);
      for (const lineId of stretches ? choose(stretches).map((stretch) => stretch.lineId) : [id]) {
        now[lineId] = lineId in now ? join(now[lineId], value) : value;
      }
    }
    return now;
  };
  const perDirection = <T>(values: Record<string, T> | undefined, ofRepeated = values) => {
    const old = before.filter((unit) => unit.type === "stage").map(({ id }) => id);
    return patch(values, Object.fromEntries([
      ...old.map((id) => [id, undefined]),
      ...old.map((id) => [directionNow(id), values?.[id] ?? ofRepeated?.[id.replace(":a:sd", ":b:sd")]]).filter(([id]) => id),
    ]));
  };
  const songLine = song && parts.find(({ lineId }) => wholeLineId(lineId) === toLineId(song));
  // Version 1 saved the minutes of a song for the whole speech, also when it was split before the song
  const songPart = songLine && version === 2 ? songLine.oldPart : speechId;
  const ofOthers = <T>(values: Record<string, T> | undefined) => pick(values, (id) => !isPartOf(id, speechId));

  // In version 1 a part after a direction was cut with the part before it, and only with that one
  const wasCut = (id: string) => (
    version === 2 ? savedStatus(cut, id) === "cut" : [id, continuedUnitId(id) ?? ""].some((part) => cut.cutMap[part] === "cut")
  );
  const cutMap = ofOthers(cut.cutMap)!;
  const cutStretches = [...movedLines].flatMap(([id, stretches]) => (cut.lineCutMap?.[id] === "cut" ? stretches : []));
  const speakers: Record<string, string[] | undefined> = {};
  const notes: Record<string, string | undefined> = {};
  const begun = new Set<string>();
  for (const { id } of after.filter((unit) => unit.type === "speech")) {
    const known = parts.filter(({ unitId }) => unitId === id);
    const cutParts = known.filter(({ oldPart }) => wasCut(oldPart));
    // A part of which version 1 had no word is cut if that part was, or the whole speech
    const isWholeCut = (known.length > 0 ? known : parts).every(({ oldPart }) => wasCut(oldPart));
    const status = isWholeCut || (known.length === 0 && wasCut(id)) ? "cut" : "kept";
    if (savedStatus({ ...cut, cutMap }, id) !== status) cutMap[id] = status;
    if (status === "kept") cutStretches.push(...cutParts);

    const oldPart = known[0]?.oldPart;
    speakers[id] = cut.speechReassignments?.[oldPart ?? id];
    // A note goes to the first part that begins with words of its old one, and from repeated words to the part after them
    const beginning = [oldPart, continuedUnitId(oldPart) ?? ""].filter((part) => places.has(part) && !begun.has(part));
    notes[id] = beginning.map((part) => cut.deliveryNoteEdits?.[part]).find((note) => note !== undefined);
    beginning.forEach((part) => begun.add(part));
  }
  // A line is cut in full if all that is in it now was cut. Of one that was two lines, it can be the words of only one.
  const cutLines: Record<string, "cut"> = {};
  const isIn = (stretches: Stretch[], { unitId, lineId, start }: Stretch) => (
    stretches.some((one) => one.unitId === unitId && one.lineId === lineId && one.start === start)
  );
  for (const { unitId, lineId, start, end } of cutStretches.filter((one, i) => !isIn(cutStretches.slice(0, i), one))) {
    const isAllCut = parts.every((part) => part.lineId !== lineId || isIn(cutStretches, part));
    if (isAllCut) cutLines[lineId] = "cut";
    else addOp(unitId, { type: "cut", lineId, start, end });
  }

  return {
    ...cut,
    speechSplits: patch(ofOthers(cut.speechSplits), newSplits),
    cutMap: { ...perDirection(cutMap, {}), ...Object.fromEntries(laterDirections) },
    lineCutMap: patch(perLine(cut.lineCutMap, () => []), cutLines),
    speechEdits: patch(
      ofOthers(cut.speechEdits),
      Object.fromEntries(Object.entries(opsNow).map(([unitId, ops]) => [unitId, { unitId, ops }]))
    ),
    speechReassignments: patch(ofOthers(cut.speechReassignments), speakers),
    deliveryNoteEdits: patch(ofOthers(cut.deliveryNoteEdits), notes),
    lineSongOverrides: perLine(cut.lineSongOverrides, undefined, (a, b) => a || b),
    partIndentOverrides: perLine(cut.partIndentOverrides, (stretches) => firstKept(stretches.filter(({ start }) => start === 0))),
    // The minutes of a line count only while it is marked as sung
    stageDurations: patch(perDirection(perLine(
      pick(cut.stageDurations, (id) => !movedLines.has(id) || cut.lineSongOverrides?.[id] === true), firstKept, (a, b) => a + b
    )), songLine ? { [songPart]: undefined, [songLine.unitId]: cut.stageDurations?.[songPart] } : {}),
    stageDirectionEdits: perDirection(cut.stageDirectionEdits),
    sdTextEdits: perDirection(cut.sdTextEdits),
    sdFlagOverrides: perDirection(cut.sdFlagOverrides),
  };
}

/**
 * Some directions stood before a line and come after it now, so that the line has joined the part before it. If these
 * two parts were given to different people, the line becomes a part of its own, and both keep the words they had.
 */
function splitWhereSpeakersMeet(
  splits: NonNullable<Cut["speechSplits"]>, before: ScriptUnit[], now: Speech, words: Words, speakers: Cut["speechReassignments"] = {}
): NonNullable<Cut["speechSplits"]> {
  const parts = before.filter((unit) => unit.type === "speech");
  return parts.slice(1).reduce((all, part, i) => {
    const [first] = readPieces(part);
    const [to] = piecesOf(first.line, words);
    if (String(speakers[part.id]) === String(speakers[parts[i].id]) || first.start > 0 || isRepeated(first) || to.at > 0) return all;
    const divided = expandSplits([now], all) as Speech[];
    // With a direction inside a line, a part can begin with the words after it: the line alone does not tell
    const isStartOfPart = expandStageNotes(divided).flatMap((unit) => readPieces(unit).slice(0, 1)).some((piece) => (
      piece.line === to.line && piece.start === 0 && piece.beforeDirection === Boolean(to.beforeDirection)
    ));
    const isLine = ({ id }: Line) => wholeLineId(id) === to.line;
    const joined = divided.find(({ lines }) => lines.findIndex(isLine) > 0);
    if (isStartOfPart || !joined) return all;
    const { id, lines } = joined;
    const index = lines.findIndex(isLine);
    return {
      ...Object.fromEntries(Object.entries(all).map(([other, split]) => (
        !isPartOf(other, id) ? [other, split] : [`${id}:s2${other.slice(id.length)}`, {
          ...split, splitAtLineIndex: split.splitAtLineIndex - (other === id ? index : 0),
        }]
      ))),
      [id]: { splitAtLineIndex: index },
    };
  }, splits);
}

/** Move the split of a speech, and then those of the parts after it. Version 1 had only one. */
function moveSplits(saved: Cut["speechSplits"], then: Speech, now: Speech, words: Words): NonNullable<Cut["speechSplits"]> {
  const split = saved?.[then.id];
  if (!split) return {};
  const [, laterThen] = expandSplits([then], { [then.id]: split }) as Speech[];
  const newSplit = moveSplit(split, then.lines, now.lines, words);
  const [, laterNow] = newSplit ? expandSplits([now], { [now.id]: newSplit }) as Speech[] : [];
  return {
    ...(newSplit && { [now.id]: newSplit }),
    ...(laterThen && moveSplits(saved, laterThen, laterNow ?? now, words)),
  };
}

/**
 * Splits are before a line, or before a character of its words after the direction. (Those of version 2 between the
 * words before a direction are in speeches where nothing moved.) One after all the words comes before the next
 * line, or nowhere.
 */
function moveSplit(split: SpeechSplit, oldLines: Line[], newLines: Line[], words: Words): SpeechSplit | undefined {
  const { splitAtLineIndex, splitAtWordOffset, ...rest } = split;
  const isAfterLine = splitAtWordOffset! >= oldLines[splitAtLineIndex]?.text.length;
  const line = oldLines[isAfterLine ? splitAtLineIndex + 1 : splitAtLineIndex];
  if (!line) return undefined;
  // Characters are counted from the start of this part, which can be inside the line
  const offset = beginning(line.text) + (isAfterLine ? 0 : splitAtWordOffset ?? 0);
  const pieces = piecesOf(wholeLineId(line.id), words);
  const i = pieces.findLastIndex(({ from }) => from <= offset);
  const piece = pieces[i];
  const index = newLines.findIndex(({ id }) => wholeLineId(id) === piece.line);
  const { text, stageNotePre = "" } = newLines[index];
  const place = Math.min(offset - piece.from + piece.at, isSamePlace(piece, pieces[i + 1]) ? pieces[i + 1].at : Infinity);
  const at = Math.max(0, place - beginning(piece.beforeDirection ? stageNotePre : text));
  // Right after a direction that is now inside the line, not before the whole line
  const isAfterDirection = offset > 0 && at === 0 && !piece.beforeDirection && Boolean(stageNotePre);
  if (index === 0 && at === 0 && !isAfterDirection) return undefined; // before the first word of the speech
  return {
    ...rest,
    splitAtLineIndex: index,
    ...((at > 0 || isAfterDirection) && { splitAtWordOffset: at }),
    ...(at > 0 && piece.beforeDirection && { splitInStageNotePre: true }),
  };
}

/** Version 1 repeated a direction, and the words before it, in the second part when the split was after them. */
function divideThen(speech: Speech, { splitAtLineIndex: at, splitAtWordOffset: offset }: SpeechSplit): Speech[] {
  const line = speech.lines[at];
  const half = (name: string, text: string): Line[] => (text ? [{ ...line, id: `${line.id}:${name}`, text }] : []);
  const isInLine = line && offset !== undefined;
  const first = [...speech.lines.slice(0, at), ...(isInLine ? half("a", line.text.slice(0, offset)) : [])];
  const second = [...(isInLine ? half("b", line.text.slice(offset)) : []), ...speech.lines.slice(isInLine ? at + 1 : at)];
  return [{ ...speech, lines: first }, { ...speech, id: `${speech.id}:s2`, lines: second }].filter((part) => part.lines.length > 0);
}

const isRepeated = ({ lineId, beforeDirection }: Piece) => beforeDirection && lineId.endsWith(":b");

const wholeLineId = (id: string) => id.replace(/(?::[ab])+$/, "");

const toLineId = (line: string | number) => (/^\d+$/.test(`${line}`) ? `ftln-${`${line}`.padStart(4, "0")}` : `${line}`);

/** Where the words of an old line are now */
function piecesOf(lineId: string, words: Words): MovedPiece[] {
  const saved = words[lineId.replace(/^ftln-0*/, "")] ?? "";
  if (typeof saved !== "string") {
    return saved.map(([from, line, at, beforeDirection]) => ({ from, line: toLineId(line), at, beforeDirection }));
  }
  const pieces: MovedPiece[] = [{ from: 0, line: lineId, at: 0 }];
  for (const [, stay, go] of saved.matchAll(/(.)(.)/g)) {
    const { from, at } = pieces.at(-1)!;
    const kept = parseInt(stay, 36);
    pieces.push({ from: from + kept + parseInt(go, 36), line: lineId, at: at + kept });
  }
  return pieces;
}

/** Stands for the words of a line, and is longer than any. Each character tells its own place. */
const WORDS = String.fromCharCode(...Array.from({ length: 2000 }, (_, i) => 0x4000 + i));
const WORDS_BEFORE_DIRECTION = String.fromCharCode(...Array.from({ length: 2000 }, (_, i) => 0x5000 + i));

/** Where in its line a text made of those characters begins */
const beginning = (text: string) => (text ? text.charCodeAt(0) % 0x1000 : 0);

/** Read the `lines` of a changed speech. */
function readLines(text: string): Line[] {
  const readRun = (run: string): Line[] => {
    if (!run) return [];
    const [first, last] = run.split("..");
    const ids = last ? Array.from({ length: +last - +first + 1 }, (_, i) => +first + i) : [first];
    return ids.map((id) => ({ id: toLineId(id), ftln: 0, text: WORDS }));
  };
  return text.split(" ").flatMap((run) => {
    const [start, ...others] = run.split("*");
    const lines = readRun(start);
    for (const other of others) {
      const [, length, following, later] = /^(?:(\d+):)?([^+]*)(.*)$/.exec(other)!;
      const before = lines.pop();
      const [after, ...rest] = readRun(following);
      lines.push({
        ...(before ?? after),
        stageNote: "*",
        stageNotePre: before && WORDS_BEFORE_DIRECTION,
        text: after ? WORDS.slice(0, +length || undefined) : "",
        ...(later && { laterNotes: later.slice(1).split("+").map((at, i) => ({ stageNote: "*", at: +at, number: i + 2 })) }),
      }, ...rest);
    }
    return lines;
  });
}

/** Read back which words of a speech made with `readLines` each of its parts has. */
function readPieces(unit: ScriptUnit): Piece[] {
  if (unit.type === "stage") return [];
  return unit.lines.map(({ id, text }) => {
    const start = beginning(text);
    return {
      unitId: unit.id, lineId: id, line: wholeLineId(id), beforeDirection: text.charCodeAt(0) >= 0x5000, start, end: start + text.length,
    };
  });
}
