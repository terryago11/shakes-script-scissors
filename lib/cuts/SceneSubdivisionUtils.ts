import type { Character, Play, Scene, ScriptUnit } from "@/types/play";
import type { Cut, SubdivisionSplit } from "@/types/project";
import { expandScene } from "./expandUtils";
import { isResolvedSpeech, resolveScene } from "./sceneUnits";

/** All 26 part labels — first three (A/B/C) are the UI-enforced max; rest are safety backstop */
export const PART_LABELS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * A resolved scene entry — either a full scene (not subdivided) or one A/B/C part of a scene.
 * Used by CutEngine, StageTimeEngine, SceneList, DashboardMatrix, and RehearsalGroupings.
 */
export interface EffectiveSceneEntry {
  /**
   * The key used in byScene maps and matrix cells.
   * Format: "${realSceneId}:p${partIndex}" for subdivided parts, or just realSceneId if not subdivided.
   */
  id: string;
  /** The underlying real Scene.id from TEI */
  realSceneId: string;
  /** The real Scene object (never mutated) */
  scene: Scene;
  /**
   * The expanded ScriptUnit slice for this part — speechSplits, insertions, and stageNotes have
   * already been applied. This is the authoritative unit list for engine processing.
   */
  units: ScriptUnit[];
  /** 0-based index of this part within its scene (0=A, 1=B, 2=C) */
  partIndex: number;
  /** Total number of parts for this scene (1 if not subdivided) */
  partCount: number;
  /** "A", "B", "C", … or "" if partCount === 1 */
  label: string;
  /**
   * Display title:
   * - Not subdivided: scene.title (e.g. "A room in the castle")
   * - Subdivided: "${scene.title} A", "${scene.title} B", etc.
   */
  title: string;
}

/** Build a virtual sub-scene ID for part `partIndex` of `realSceneId` */
export function getSubSceneId(realSceneId: string, partIndex: number): string {
  return `${realSceneId}:p${partIndex}`;
}

/**
 * Parse a virtual sub-scene ID back into its components.
 * Returns null if the string is a plain real scene ID (no `:p<n>` suffix).
 */
export function parseSubSceneId(id: string): { realSceneId: string; partIndex: number } | null {
  const m = id.match(/^(.+):p(\d+)$/);
  if (!m) return null;
  return { realSceneId: m[1], partIndex: parseInt(m[2], 10) };
}

/**
 * A scene's split points in script order, whatever order they were added in. Splits whose
 * boundary no longer exists, or that repeat another one, are left out.
 */
export function getSortedSplits(expandedUnits: ScriptUnit[], splits: SubdivisionSplit[]): SubdivisionSplit[] {
  const position = new Map(expandedUnits.map((u, i) => [u.id, i]));
  const seen = new Set<string>();
  return splits
    .filter((s) => position.has(s.afterUnitId) && !seen.has(s.afterUnitId) && seen.add(s.afterUnitId))
    .sort((a, b) => position.get(a.afterUnitId)! - position.get(b.afterUnitId)!);
}

function partitionUnits(expandedUnits: ScriptUnit[], sortedSplits: SubdivisionSplit[]): ScriptUnit[][] {
  const ends = sortedSplits.map((s) => expandedUnits.findIndex((u) => u.id === s.afterUnitId) + 1);
  return [0, ...ends].map((start, i) => expandedUnits.slice(start, ends[i]));
}

/**
 * Build EffectiveSceneEntry[] for a single scene.
 * Returns one entry if the scene is not subdivided, or N+1 entries for N splits.
 */
export function buildSceneEntries(scene: Scene, cut: Cut, play: Play): EffectiveSceneEntry[] {
  const expandedUnits = expandScene(scene.units, cut, play.castList);
  const splits = getSortedSplits(expandedUnits, cut.sceneSubdivisions?.[scene.id] ?? []);
  const partCount = splits.length + 1;

  if (partCount === 1) {
    // Not subdivided — return a single entry using the real scene ID
    return [{
      id: scene.id,
      realSceneId: scene.id,
      scene,
      units: expandedUnits,
      partIndex: 0,
      partCount: 1,
      label: "",
      title: scene.title,
    }];
  }

  const slices = partitionUnits(expandedUnits, splits);

  return slices.map((slice, i) => {
    const label = PART_LABELS[i] ?? String(i + 1);
    return {
      id: getSubSceneId(scene.id, i),
      realSceneId: scene.id,
      scene,
      units: slice,
      partIndex: i,
      partCount,
      label,
      title: `${scene.title} ${label}`,
    };
  });
}

/**
 * Count scene-relative line numbers (1-based) to find which speech unit contains line N.
 * Speeches accumulate lineCount; stage directions are skipped (they don't contribute to line count).
 *
 * @param expandedUnits The expanded unit list for the full scene (or sub-scene slice)
 * @param lineNumber 1-based scene-relative line number
 * @returns The unit ID of the speech that contains lineNumber, or null if out of range
 */
export function findUnitAtLine(
  expandedUnits: ScriptUnit[],
  lineNumber: number,
): { unitId: string; linesBefore: number; totalLines: number } | null {
  let accumulated = 0;
  let totalLines = 0;
  for (const unit of expandedUnits) {
    if (unit.type !== "speech") continue;
    totalLines += unit.lineCount;
  }
  if (lineNumber < 1 || lineNumber > totalLines) return null;

  for (const unit of expandedUnits) {
    if (unit.type !== "speech") continue;
    const linesBefore = accumulated;
    accumulated += unit.lineCount;
    if (accumulated >= lineNumber) {
      return { unitId: unit.id, linesBefore, totalLines };
    }
  }
  return null;
}

/**
 * Return the afterUnitId for each split in a scene — these are the IDs of the last unit
 * in each non-final part. Used by SceneBlock and DiffView to insert divider markers.
 *
 * Returns an empty array if the scene has no subdivisions.
 */
export function getSplitUnitIds(scene: Scene, cut: Cut, castList: Character[]): string[] {
  const splits = cut.sceneSubdivisions?.[scene.id] ?? [];
  if (splits.length === 0) return [];
  return getSortedSplits(expandScene(scene.units, cut, castList), splits).map((s) => s.afterUnitId);
}

/**
 * Get the total number of lines in a scene's expanded units (speeches only).
 * Used by the split dialog to validate the line number input.
 */
export function getSceneLineCount(scene: Scene, cut: Cut, play: Play): number {
  return expandScene(scene.units, cut, play.castList).reduce((sum, u) => sum + (u.type === "speech" ? u.lineCount : 0), 0);
}

/** A sub-scene: a contiguous segment of a scene split at major entrances */
export interface SubScene {
  id: string;
  sceneId: string;
  partIdx: number;
  totalParts: number;
  charSet: Set<string>;
  wordCount: number;
  minutes: number;
  /** Last unitId of this segment — used to call onAddSceneSplit. Undefined for the final segment. */
  splitAfterUnitId?: string;
}

/**
 * Walk a scene's units and split into sub-scenes at major entrances (≥2 chars
 * entering at once after at least one speech in the current segment).
 *
 * Character sets include everyone onstage, not just speakers — needed for blocking.
 */
export function buildSubScenes(scene: Scene, cut: Cut, wpm: number, castList: Character[]): SubScene[] {
  const segments: Array<{ chars: Set<string>; words: number; lastUnitId?: string }> = [
    { chars: new Set(), words: 0 },
  ];

  const onstage = new Set<string>();

  for (const resolved of resolveScene(scene, cut, castList)) {
    if (resolved.status === "cut") continue;
    let current = segments[segments.length - 1];

    if (isResolvedSpeech(resolved)) {
      for (const cid of resolved.speakers) onstage.add(cid);
      for (const cid of onstage) current.chars.add(cid);
      current.words += resolved.keptWords;
    } else if (resolved.unit.stageType === "entrance") {
      for (const cid of resolved.characters) onstage.add(cid);
      if (resolved.characters.length >= 2 && current.words > 0) {
        current = { chars: new Set(onstage), words: 0 };
        segments.push(current);
        continue; // the entrance opens the next part
      }
      for (const cid of resolved.characters) current.chars.add(cid);
    } else if (resolved.unit.stageType === "exit") {
      for (const cid of resolved.characters) onstage.delete(cid);
    }
    current.lastUnitId = resolved.unit.id;
  }

  const valid = segments.filter((s) => s.words > 0);
  if (valid.length === 0) return [];

  return valid.map((seg, i, arr) => ({
    id: `${scene.id}::${i}`,
    sceneId: scene.id,
    partIdx: i,
    totalParts: arr.length,
    charSet: seg.chars,
    wordCount: seg.words,
    minutes: seg.words / wpm,
    splitAfterUnitId: i < arr.length - 1 ? seg.lastUnitId : undefined,
  }));
}
