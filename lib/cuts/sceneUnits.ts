import type { Character, Line, Scene, ScriptUnit, Speech, StageDirection } from "@/types/play";
import type { Cut } from "@/types/project";
import { applyEditsToLine, segmentsToText } from "./applyEdits";
import { continuedUnitId, expandScene } from "./expandUtils";

/**
 * What a cut leaves of each unit in a scene. This is the only place that reads `cutMap`,
 * `lineCutMap`, `speechEdits` and `speechReassignments`: counts, timing, casting, cue
 * scripts and exports all build on it, so they cannot disagree about what was cut.
 */

export interface KeptLine {
  line: Line;
  /** The line as it will be spoken: cut words removed, inserted words added */
  text: string;
  /** Minutes the director added to it as a song. Of a line in two halves, the first that is kept has them. */
  songMinutes: number;
}

export interface ResolvedSpeech {
  unit: Speech;
  status: "kept" | "cut";
  /** Lines with something left to say. Empty when the speech is cut, or has no words in the text either. */
  keptLines: KeptLine[];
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

/** Numbers the printed lines of a scene. A line that a direction or a split divides has one number. */
export class LineCounter {
  number = 0;
  private lineId = "";

  count(line: Line): number {
    const printedLine = line.id.replace(/(?::[ab])+$/, "");
    if (printedLine !== this.lineId) this.number++;
    this.lineId = printedLine;
    return this.number;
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

/** Whether the group name in the text ("ALL", "BOTH LORDS") still describes the speakers. */
export function isReassigned(cut: Cut, speech: Speech): boolean {
  const override = cut.speechReassignments?.[speech.id];
  return Boolean(override?.length && override[0] !== "__ALL__");
}

/** @param timedLines the lines that already have their song minutes, by id */
function resolveSpeech(speech: Speech, cut: Cut, timedLines: Set<string>): ResolvedSpeech {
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
      keptLines.push({ line, text, songMinutes: timedLines.has(line.id) ? 0 : lineSongMinutes(line, cut) });
      timedLines.add(line.id);
    }
  }
  return {
    unit: speech,
    status: isKept && (keptLines.length > 0 || !hasWords) ? "kept" : "cut",
    keptLines,
    keptWords: keptLines.reduce((sum, l) => sum + countWords(l.text), 0),
    originalWords: speech.lines.reduce((sum, l) => sum + countWords(l.text), 0),
    speakers: effectiveSpeakers(cut, speech),
    originalSpeakers: originalSpeakers(speech),
    deliveryNote: (cut.deliveryNoteEdits?.[speech.id] ?? speech.deliveryNote) || undefined,
    isInsertion: Boolean(cut.insertions?.[speech.id]),
  };
}

export function resolveUnits(units: ScriptUnit[], cut: Cut): ResolvedUnit[] {
  const timedLines = new Set<string>();
  const resolved = units.map((unit): ResolvedUnit =>
    unit.type === "speech"
      ? resolveSpeech(unit, cut, timedLines)
      : {
          unit,
          status: cut.cutMap[unit.id] === "cut" ? "cut" : "kept",
          characters: cut.stageDirectionEdits?.[unit.id] ?? unit.characters,
          isInsertion: Boolean(cut.insertedSDs?.[unit.id]),
        }
  );

  // An inline direction such as "[To the King.]" goes when nothing around it is left to
  // say, unless it was cut or restored on its own. Entrances and exits stay: they still happen.
  const keptSpeeches = new Set<string>();
  const inlineIn = new Set<string>();
  for (const r of resolved) {
    if (r.unit.type === "stage" && r.unit.inlineSpeechId) inlineIn.add(baseSpeechId(r.unit.inlineSpeechId));
    if (r.unit.type === "speech" && r.status === "kept") keptSpeeches.add(baseSpeechId(r.unit.id));
  }
  if (inlineIn.size === 0) return resolved;
  return resolved.map((r) => {
    if (r.unit.type !== "stage" || !r.unit.inlineSpeechId || cut.cutMap[r.unit.id]) return r;
    if (r.unit.stageType === "entrance" || r.unit.stageType === "exit") return r;
    return keptSpeeches.has(baseSpeechId(r.unit.inlineSpeechId)) ? r : { ...r, status: "cut" };
  });
}

/** The id shared by all parts of a speech that inline directions divide. */
function baseSpeechId(unitId: string): string {
  let id = unitId;
  for (let next = continuedUnitId(id); next; next = continuedUnitId(id)) id = next;
  return id;
}

export function resolveScene(scene: Scene, cut: Cut, castList: Character[]): ResolvedUnit[] {
  return resolveUnits(expandScene(scene.units, cut, castList), cut);
}
