import type { ScriptUnit, Speech, Line, LaterNote, StageDirection, Character } from "@/types/play";
import type { Cut } from "@/types/project";
import type { Insertion } from "@/types/insertion";
import type { InsertedSD } from "@/types/insertedsd";

/**
 * Turns a scene's parsed units into the units a cut actually works with.
 *
 * Saved projects refer to the ids made here, so their format must not change:
 *   "X:s2"        the second part of split speech X ("X:s2:s2" for a third part, and so on)
 *   "X:sn3"       what follows the inline stage direction on line 3 of X
 *   "{lineId}:sd" that inline stage direction itself ("{lineId}:sd2" for a second one in the same line)
 *
 * Everything outside this file should call `expandScene`, or `resolveScene` in
 * sceneUnits.ts. Applying the steps separately is how the editor, the exports and the
 * timing came to disagree about what is in a scene.
 */

type SpeechSplit = NonNullable<Cut["speechSplits"]>[string];

/** The id of the speech a ":snN" part continues, or null when the unit is not such a part. */
export function continuedUnitId(unitId: string): string | null {
  return /^(.+):sn\d+$/.exec(unitId)?.[1] ?? null;
}

/** The id in the play of the speech that a unit is a part of */
export function wholeSpeechId(unitId: string): string {
  return unitId.replace(/(?::(?:s2|sn\d+))+$/, "");
}

/** Speeches and parts of speeches to try, in order, when an anchor names a unit that is not there. */
function anchorFallbacks(unitId: string): string[] {
  const ids = [unitId]; // a speech that begins with its direction has only parts after it
  let id = unitId;
  while (/:(?:s2|sn\d+)$/.test(id)) {
    id = id.replace(/:(?:s2|sn\d+)$/, "");
    ids.push(id);
  }
  return ids;
}

function withLines(speech: Speech, id: string, lines: Line[]): Speech {
  return { ...speech, id, lines, lineCount: lines.length };
}

/** A later part of a speech. The delivery note belongs to the first part only. */
function laterPart(speech: Speech, id: string, lines: Line[]): Speech {
  return { ...withLines(speech, id, lines), deliveryNote: undefined };
}

const NO_NOTE = { stageNote: undefined, stageNotePre: undefined, stageNoteType: undefined, stageNoteCharacters: undefined };

/** The later directions of a line whose text now begins `gone` characters further on */
function moveNotes(notes: LaterNote[] | undefined, gone: number): Pick<Line, "laterNotes"> {
  return { laterNotes: notes?.length ? notes.map((note) => ({ ...note, at: note.at - gone })) : undefined };
}

/** Divide a line in two at a character offset, keeping each inline SD in the half it belongs to. */
function divideLine(line: Line, offset: number, inPre: boolean): [Line, Line] {
  const indent = { partIndent: true, partIndentChars: offset };
  if (inPre && line.stageNotePre !== undefined) {
    return [
      { ...line, ...NO_NOTE, laterNotes: undefined, id: `${line.id}:a`, text: line.stageNotePre.slice(0, offset).trimEnd() },
      { ...line, ...indent, id: `${line.id}:b`, stageNotePre: line.stageNotePre.slice(offset).trimStart() },
    ];
  }
  const [text, rest] = [line.text.slice(0, offset).trimEnd(), line.text.slice(offset).trimStart()];
  // One right before the word that begins the second half stays in the first, like any direction inside a line
  const isInFirst = ({ at }: LaterNote) => at <= line.text.length - rest.length;
  const inFirst = line.laterNotes?.filter(isInFirst).map((note) => ({ ...note, at: Math.min(note.at, text.length) }));
  const inSecond = line.laterNotes?.filter((note) => !isInFirst(note));
  return [
    { ...line, id: `${line.id}:a`, text, ...moveNotes(inFirst, 0) },
    { ...line, ...NO_NOTE, ...indent, id: `${line.id}:b`, text: rest, ...moveNotes(inSecond, line.text.length - rest.length) },
  ];
}

/** A line of which only a later direction is left, read as a line with one direction and what follows it */
function withNextNote(line: Line): Line & { noteNumber: number } {
  const [{ at, number, ...note }, ...others] = line.laterNotes!;
  return {
    ...line, ...note, stageNotePre: line.text.slice(0, at).trimEnd(), text: line.text.slice(at), noteNumber: number, ...moveNotes(others, at),
  };
}

const hasNote = (line: Line) => Boolean(line.stageNote || line.laterNotes);

function hasText(line: Line): boolean {
  return Boolean(line.text.trim() || line.stageNotePre?.trim());
}

function divideSpeech(speech: Speech, split: SpeechSplit): Speech[] {
  const at = split.splitAtLineIndex;
  let before = speech.lines.slice(0, at);
  let after = speech.lines.slice(at);
  if (split.splitAtWordOffset !== undefined && after.length > 0) {
    const [first, second] = divideLine(after[0], split.splitAtWordOffset, split.splitInStageNotePre === true);
    if (hasText(first)) before = [...before, first];
    after = hasText(second) ? [second, ...after.slice(1)] : after.slice(1);
  }
  // A split that would leave a part empty does not divide anything
  if (before.length === 0 || after.length === 0) return [speech];

  const second = laterPart(speech, `${speech.id}:s2`, after);
  if (split.newCharacterId) {
    second.characterId = split.newCharacterId;
    second.characterIds = undefined;
  }
  return [withLines(speech, speech.id, before), second];
}

/**
 * Apply speech splits. Part 1 keeps the original id, so what was saved against it still
 * applies. Part 2 can itself be split, which gives a third part, and so on.
 */
export function expandSplits(units: ScriptUnit[], speechSplits: Cut["speechSplits"]): ScriptUnit[] {
  if (!speechSplits || Object.keys(speechSplits).length === 0) return units;
  return units.flatMap((unit): ScriptUnit[] => {
    if (unit.type !== "speech") return [unit];
    const parts: Speech[] = [];
    let rest: Speech | undefined = unit;
    while (rest) {
      const split: SpeechSplit | undefined = speechSplits[rest.id];
      const divided: Speech[] = split ? divideSpeech(rest, split) : [rest];
      parts.push(divided[0]);
      rest = divided[1];
    }
    return parts;
  });
}

/**
 * Break a speech around each inline stage direction:
 *   the speech up to it, the direction as its own unit, then the rest as "X:snN"
 * A direction before the first words goes beside the name when a note stands there already, so
 * that both are read in the order of the play: "KING [coming forward] [To Longaville.]".
 */
export function expandStageNotes(units: ScriptUnit[]): ScriptUnit[] {
  return units.flatMap((unit) => (unit.type === "speech" ? expandSpeechStageNotes(unit) : [unit]));
}

/**
 * @param dropped 1 when the speech continues one whose last line ended with its direction. Ids
 * count that line, because in saved projects it was the first line of this part.
 */
function expandSpeechStageNotes(speech: Speech, dropped = 0): ScriptUnit[] {
  const at = speech.lines.findIndex(hasNote);
  if (at === -1) return [speech];

  const isFirst = Boolean(speech.lines[at].stageNote);
  const { noteNumber, ...noteLine } = isFirst ? { ...speech.lines[at], noteNumber: "" } : withNextNote(speech.lines[at]);
  const result: ScriptUnit[] = [];

  const before = speech.lines.slice(0, at);
  if (noteLine.stageNotePre) before.push({ ...noteLine, ...NO_NOTE, laterNotes: undefined, text: noteLine.stageNotePre });
  if (before.length > 0) result.push(withLines(speech, speech.id, before));

  const direction: StageDirection = {
    type: "stage",
    id: `${noteLine.id}:sd${noteNumber}`,
    text: noteLine.stageNote!,
    characters: noteLine.stageNoteCharacters ?? [],
    stageType: noteLine.stageNoteType ?? "delivery",
    inlineSpeechId: speech.id,
  };
  const isInNote = before.length === 0 && Boolean(speech.deliveryNote) && !noteLine.stageNoteType;
  if (!isInNote) result.push(direction);

  // The words after the direction continue the same verse line, so indent them to match. A heading ("Song.") stands above it
  const isHeading = noteLine.stageNoteType === "business" && !noteLine.stageNotePre;
  const continued: Line = {
    ...noteLine,
    ...NO_NOTE,
    ...(noteLine.stageNotePre && { isSecondHalf: true }),
    ...(!noteLine.partIndent && !isHeading && !isInNote && { partIndent: true, partIndentChars: noteLine.stageNotePre?.length ?? 6 }),
    ...(!isFirst && { partIndentChars: (noteLine.partIndentChars ?? 0) + noteLine.stageNotePre!.length }),
  };
  const after = [continued, ...speech.lines.slice(at + 1)].filter((l) => hasText(l) || hasNote(l));
  if (after.length > 0) {
    const id = `${speech.id}:sn${at + dropped}`;
    // Nothing was spoken before the direction, so the delivery note belongs here
    const rest = before.length > 0 ? laterPart(speech, id, after) : withLines(speech, id, after);
    if (isInNote) rest.deliveryNote += ` [${direction.text}]`;
    result.push(...expandSpeechStageNotes(rest, hasText(continued) ? 0 : 1));
  }
  return result;
}

function insertionToSpeech(ins: Insertion, castList: Character[]): Speech {
  const name = castList.find((c) => c.id === ins.characterId)?.name ?? ins.characterId;
  return {
    type: "speech",
    id: ins.id,
    characterId: ins.characterId,
    characterName: name,
    speakerTag: name,
    lines: ins.lines.map((l) => ({ id: l.id, ftln: 0, text: l.text })),
    lineCount: ins.lines.length,
  };
}

function insertedSDToStage(sd: InsertedSD): StageDirection {
  return {
    type: "stage",
    id: sd.id,
    text: sd.text,
    characters: sd.characters,
    stageType: sd.stageType,
    isSong: sd.isSong,
    isDance: sd.isDance,
  };
}

const BEFORE = "before:";

/** What an item inserted at the top of a scene is saved as following. `units` are the scene's own. */
export function sceneTop(units: ScriptUnit[]): string {
  return `${BEFORE}${units[0]?.id}`;
}

export function isSceneTop(anchorId: string): boolean {
  return anchorId.startsWith(BEFORE);
}

/**
 * Place the director's inserted speeches and stage directions after the units they follow.
 * An inserted item can follow another inserted item, to any depth, or the top of the scene.
 */
function placeInserted(units: ScriptUnit[], top: string, cut: Cut, castList: Character[]): ScriptUnit[] {
  const insertions = Object.values(cut.insertions ?? {});
  const insertedSDs = Object.values(cut.insertedSDs ?? {});
  if (insertions.length === 0 && insertedSDs.length === 0) return units;

  const inserted = new Set([...insertions, ...insertedSDs].map((item) => item.id));
  const present = new Set(units.map((u) => u.id));
  // What ends each speech, a part of it or an inline direction, keyed by every id in it
  const lastPart = new Map<string, string>();
  for (const unit of units) {
    for (let id = (unit.type === "speech" ? unit.id : unit.inlineSpeechId) ?? null; id; id = continuedUnitId(id)) {
      lastPart.set(id, unit.id);
    }
  }

  const followers = new Map<string, ScriptUnit[]>();
  const follow = (anchor: string, item: ScriptUnit) => {
    followers.set(anchor, [...(followers.get(anchor) ?? []), item]);
  };
  const resolveAnchor = (anchor: string): string | null => {
    if (present.has(anchor) || inserted.has(anchor) || anchor === top) return anchor;
    // Saved when the scene began with another unit
    if (isSceneTop(anchor)) return lastPart.has(anchor.slice(BEFORE.length)) || present.has(anchor.slice(BEFORE.length)) ? top : null;
    // Its part was merged away, for example: keep the item visible, at the end of what is left
    const fallback = anchorFallbacks(anchor).find((id) => lastPart.has(id));
    return fallback ? lastPart.get(fallback)! : null;
  };

  for (const sd of insertedSDs) {
    const anchor = resolveAnchor(sd.afterUnitId);
    if (anchor) follow(anchor, insertedSDToStage(sd));
  }
  // Insertions saved before `directlyAfter` existed were shown after the whole speech, even
  // when it had inline directions. Keep them there.
  for (const legacy of [false, true]) {
    for (const ins of insertions) {
      if (!ins.directlyAfter !== legacy) continue;
      const anchor = resolveAnchor(ins.afterUnitId);
      if (anchor) follow(legacy ? lastPart.get(anchor) ?? anchor : anchor, insertionToSpeech(ins, castList));
    }
  }

  const result: ScriptUnit[] = [];
  const placed = new Set<string>();
  const place = (unit: ScriptUnit) => {
    if (placed.has(unit.id)) return; // two items that follow each other must not loop forever
    placed.add(unit.id);
    result.push(unit);
    followers.get(unit.id)?.forEach(place);
  };
  followers.get(top)?.forEach(place);
  units.forEach(place);
  return result;
}

/** All units of a scene for a cut, in order: split, broken around inline SDs, insertions placed. */
export function expandScene(units: ScriptUnit[], cut: Cut, castList: Character[]): ScriptUnit[] {
  return placeInserted(expandStageNotes(expandSplits(units, cut.speechSplits)), sceneTop(units), cut, castList);
}
