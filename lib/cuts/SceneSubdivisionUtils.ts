import type { Character, Play, Scene, ScriptUnit } from "@/types/play";
import type { Cut, SubdivisionSplit } from "@/types/project";
import { expandScene } from "./expandUtils";
import type { ScriptItem } from "./scriptView";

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
  /** The split this part starts at. Undefined for the first part. */
  splitId?: string;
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
      splitId: splits[i - 1]?.id,
      title: `${scene.title} ${label}`,
    };
  });
}

/** Divide a scene after a unit. `sceneUnits`: the scene's expanded units. */
export function addSceneSplit(cut: Cut, sceneId: string, sceneUnits: ScriptUnit[], split: SubdivisionSplit): Cut {
  const before = getSortedSplits(sceneUnits, cut.sceneSubdivisions?.[sceneId] ?? []);
  const after = getSortedSplits(sceneUnits, [...before, split]);
  return after.length === before.length ? cut : replaceSplits(cut, sceneId, before, after);
}

/** Join a part to the one before it. The pause between those two goes; the others stay. */
export function removeSceneSplit(cut: Cut, sceneId: string, sceneUnits: ScriptUnit[], splitId: string): Cut {
  const before = getSortedSplits(sceneUnits, cut.sceneSubdivisions?.[sceneId] ?? []);
  return replaceSplits(cut, sceneId, before, before.filter((s) => s.id !== splitId));
}

/** Pauses are saved by the number of the part they follow, so renumber them with the splits. */
function replaceSplits(cut: Cut, sceneId: string, before: SubdivisionSplit[], after: SubdivisionSplit[]): Cut {
  const pauseKey = (partIndex: number) => `after:${getSubSceneId(sceneId, partIndex)}`;
  const pauses = Object.fromEntries(
    Object.entries(cut.pauses ?? {}).filter(([key]) => !key.startsWith(`after:${sceneId}:p`))
  );
  after.forEach((split, i) => {
    const pause = cut.pauses?.[pauseKey(before.indexOf(split))];
    if (pause) pauses[pauseKey(i)] = pause;
  });
  const subdivisions = { ...cut.sceneSubdivisions, [sceneId]: after };
  if (after.length === 0) delete subdivisions[sceneId];
  return {
    ...cut,
    sceneSubdivisions: Object.keys(subdivisions).length > 0 ? subdivisions : undefined,
    pauses: Object.keys(pauses).length > 0 ? pauses : undefined,
  };
}

/** The last speech that has a line with this number, counted as the script shows it. Null when there is none. */
export function findUnitAtLine(view: ScriptItem[], lineNumber: number): string | null {
  // An inline direction can divide a printed line between two units, so take the later one
  return view.reduce<string | null>(
    (found, item) => (item.type === "speech" && item.lines.some((l) => l.originalNumber === lineNumber) ? item.id : found),
    null
  );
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
