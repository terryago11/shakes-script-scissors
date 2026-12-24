import type { CountPair } from "@/types/cut";
import type { Character, Line, Scene, ScriptUnit, Speech, StageDirection } from "@/types/play";
import type { Cut } from "@/types/project";
import { applyEditsToLine, segmentsToText } from "./applyEdits";
import { continuedUnitId, expandScene, wholeSpeechId } from "./expandUtils";

/**
 * What a cut leaves of each unit in a scene. This is the only place that reads `cutMap`,
 * `lineCutMap`, `speechEdits` and `speechReassignments`: counts, timing, casting, cue
 * scripts and exports all build on it, so they cannot disagree about what was cut.
 */

export interface KeptLine {
  line: Line;
  /** The line as it will be spoken: cut words removed, inserted words added */
  text: string;
  /** Its number among the lines still spoken in the scene */
  number: number;
  /** Minutes the director added to it as a song. Of a line in two halves, the first that is kept has them. */
  songMinutes: number;
}

export interface ResolvedSpeech {
  unit: Speech;
  status: "kept" | "cut";
  /** Lines with something left to say. Empty when the speech is cut, or has no words in the text either. */
  keptLines: KeptLine[];
  /** The printed lines that begin here. The rest of a line that began in the speech before is not one more. */
  lineCounts: CountPair;
  keptWords: number;
  originalWords: number;
  /** Who speaks it in this cut */
  speakers: string[];
  /** Who speaks it in the uncut play */
  originalSpeakers: string[];
  /** The note to print, such as "[aside]", after the director's edits */
  deliveryNote?: string;
  /** Added by the director, so it has no "original" */
  isInsertion: boolean;
}

export interface ResolvedStage {
  unit: StageDirection;
  status: "kept" | "cut";
  /** Who it moves in this cut, after the director's edits */
  characters: string[];
  isInsertion: boolean;
}

export type ResolvedUnit = ResolvedSpeech | ResolvedStage;

export function isResolvedSpeech(resolved: ResolvedUnit): resolved is ResolvedSpeech {
  return resolved.unit.type === "speech";
}

/** The texts have a space after some opening quotation marks and brackets. Those are not words. */
export function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

/** Minutes added to a line that is sung. */
export function lineSongMinutes(line: Line, cut: Cut): number {
  const isSong = cut.lineSongOverrides?.[line.id] ?? line.isSong;
  return isSong ? Math.max(0, cut.stageDurations?.[line.id] ?? 0) : 0;
}

/**
 * Numbers the printed lines of a scene. A line that a direction or a split divides has one number, except
 * where its parts are given different `speakers`: then each has a line, as people who share a verse line do.
 */
export class LineCounter {
  number = 0;
  private numbers = new Map<string, number>();

  count(line: Line, speakers: string[] = []): number {
    const key = [line.id.replace(/(?::[ab])+$/, ""), ...[...speakers].sort()].join(" ");
    if (!this.numbers.has(key)) this.numbers.set(key, ++this.number);
    return this.numbers.get(key)!;
  }
}

/**
 * The speech-level status saved for a unit. A part after an inline direction follows the
 * speech it continues, unless it was cut or restored on its own.
 */
export function savedStatus(cut: Cut, unitId: string): "kept" | "cut" {
  for (let id: string | null = unitId; id; id = continuedUnitId(id)) {
    const status = cut.cutMap[id];
    if (status) return status;
  }
  return "kept";
}

export function originalSpeakers(speech: Speech): string[] {
  return speech.characterIds ?? [speech.characterId];
}

export function effectiveSpeakers(cut: Cut, speech: Speech): string[] {
  const override = cut.speechReassignments?.[speech.id];
  // "__ALL__" comes from old projects and means "everyone listed in the text"
  if (!override?.length || override[0] === "__ALL__") return originalSpeakers(speech);
  return override;
}

/** Whether others speak it than in the play. Old projects can hold an override with the speakers of the play. */
export function isReassigned(cut: Cut, speech: Speech): boolean {
  return effectiveSpeakers(cut, speech).join() !== originalSpeakers(speech).join();
}

/** What the units of a scene have so far, as each printed line counts once */
interface LinesSoFar {
  original: LineCounter;
  kept: LineCounter;
  /** The lines that already have their song minutes, by id */
  timed: Set<string>;
}

function resolveSpeech(speech: Speech, cut: Cut, soFar: LinesSoFar): ResolvedSpeech {
  const isInsertion = Boolean(cut.insertions?.[speech.id]);
  const speakers = effectiveSpeakers(cut, speech);
  const before = { original: soFar.original.number, afterCut: soFar.kept.number };
  if (!isInsertion) speech.lines.forEach((line) => soFar.original.count(line));

  const allOps = cut.speechEdits?.[speech.id]?.ops ?? [];
  const keptLines: KeptLine[] = [];
  const isKept = savedStatus(cut, speech.id) === "kept";
  // "MARINA [sings]" has no words in the text, so none can be missing
  const hasWords = speech.lines.some((line) => line.text.trim());
  if (isKept) {
    for (const line of speech.lines) {
      if (cut.lineCutMap?.[line.id] === "cut") continue;
      const ops = allOps.filter((op) => op.lineId === line.id);
      const text = ops.length > 0 ? segmentsToText(applyEditsToLine(line.id, line.text, ops)) : line.text;
      // A full stop that is all a cut leaves of a line goes with its words
      const isLeftover = countWords(text) === 0 && countWords(line.text) > 0 && ops.every((op) => op.type === "cut");
      if (!text.trim() || isLeftover) continue;
      const songMinutes = soFar.timed.has(line.id) ? 0 : lineSongMinutes(line, cut);
      keptLines.push({ line, text, number: soFar.kept.count(line, speakers), songMinutes });
      soFar.timed.add(line.id);
    }
  }
  return {
    unit: speech,
    status: isKept && (keptLines.length > 0 || !hasWords) ? "kept" : "cut",
    keptLines,
    lineCounts: { original: soFar.original.number - before.original, afterCut: soFar.kept.number - before.afterCut },
    keptWords: keptLines.reduce((sum, l) => sum + countWords(l.text), 0),
    originalWords: speech.lines.reduce((sum, l) => sum + countWords(l.text), 0),
    speakers,
    originalSpeakers: originalSpeakers(speech),
    deliveryNote: (cut.deliveryNoteEdits?.[speech.id] ?? speech.deliveryNote) || undefined,
    isInsertion,
  };
}

export function resolveUnits(units: ScriptUnit[], cut: Cut): ResolvedUnit[] {
  const soFar: LinesSoFar = { original: new LineCounter(), kept: new LineCounter(), timed: new Set() };
  const resolved = units.map((unit): ResolvedUnit =>
    unit.type === "speech"
      ? resolveSpeech(unit, cut, soFar)
      : {
          unit,
          status: cut.cutMap[unit.id] === "cut" ? "cut" : "kept",
          characters: cut.stageDirectionEdits?.[unit.id] ?? unit.characters,
          isInsertion: Boolean(cut.insertedSDs?.[unit.id]),
        }
  );

  // An inline direction such as "[To the King.]" goes when nothing around it is left to
  // say, unless it was cut or restored on its own. Entrances and exits stay: they still happen.
  // A heading such as "Song." goes with the whole song, which can be the rest of the speech it is in.
  const keptIds = resolved.flatMap((r) => (isResolvedSpeech(r) && r.status === "kept" ? [r.unit.id] : []));
  const keptParts = new Set(keptIds.map(baseSpeechId));
  const keptSpeeches = new Set(keptIds.map(wholeSpeechId));
  const isRestKept = (speechId: string, at: number) =>
    resolved.slice(at + 1).some((r) => isResolvedSpeech(r) && r.status === "kept" && wholeSpeechId(r.unit.id) === wholeSpeechId(speechId));
  return resolved.map((r, at) => {
    if (r.unit.type !== "stage" || cut.cutMap[r.unit.id]) return r;
    const { heads, inlineSpeechId, stageType } = r.unit;
    if (stageType === "entrance" || stageType === "exit") return r;
    let isKept = true;
    if (heads) isKept = heads.some((id) => keptSpeeches.has(id));
    else if (inlineSpeechId) {
      const isHeading = stageType === "business";
      isKept = isHeading ? isRestKept(inlineSpeechId, at) : keptParts.has(baseSpeechId(inlineSpeechId));
    }
    return isKept ? r : { ...r, status: "cut" };
  });
}

/** The id shared by all parts of a speech that inline directions divide. */
function baseSpeechId(unitId: string): string {
  let id = unitId;
  for (let next = continuedUnitId(id); next; next = continuedUnitId(id)) id = next;
  return id;
}

let latest: { cut: Cut; castList: Character[]; scenes: Map<Scene, readonly ResolvedUnit[]> } | null = null;

/**
 * The scene as the cut leaves it. It remembers the scenes of the last cut, because one page asks for each
 * of them several times. So never change a cut in place, nor what this gives: every edit makes a new cut.
 */
export function resolveScene(scene: Scene, cut: Cut, castList: Character[]): readonly ResolvedUnit[] {
  if (latest?.cut !== cut || latest.castList !== castList) latest = { cut, castList, scenes: new Map() };
  const units = latest.scenes.get(scene) ?? resolveUnits(expandScene(scene.units, cut, castList), cut);
  latest.scenes.set(scene, units);
  return units;
}
