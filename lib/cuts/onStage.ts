import type { Play } from "@/types/play";
import type { Cut, ProjectSettings } from "@/types/project";
import { getEffectiveSceneOrder } from "@/lib/project/projectUtils";
import { buildSceneEntries } from "./SceneSubdivisionUtils";
import { isResolvedSpeech, resolveScene, type ResolvedUnit } from "./sceneUnits";

export const DEFAULT_WPM = 135;

/**
 * Who is on stage, in one version of the script.
 *
 * Only entrance and exit directions decide this; speaking does not put anyone on stage (see
 * "Stage Time Engine" in docs/architecture.md). Where the text leaves an entrance out, the
 * director adds the character to a direction.
 */
export class StageTracker {
  readonly onStage = new Set<string>();

  /** "cut" follows the director's edits; "original" follows the uncut text */
  constructor(private readonly version: "cut" | "original" = "cut") {}

  /** Apply the next unit of the script. Returns who came on and who left because of it. */
  step(resolved: ResolvedUnit): { entered: string[]; left: string[] } {
    const original = this.version === "original";
    if (isResolvedSpeech(resolved)) return { entered: [], left: [] };
    if (original ? resolved.isInsertion : resolved.status === "cut") return { entered: [], left: [] };

    const characters = original ? resolved.unit.characters : resolved.characters;
    if (resolved.unit.stageType === "entrance") {
      const entered = characters.filter((c) => !this.onStage.has(c));
      entered.forEach((c) => this.onStage.add(c));
      return { entered, left: [] };
    }
    if (resolved.unit.stageType === "exit") {
      return { entered: [], left: characters.filter((c) => this.onStage.delete(c)) };
    }
    return { entered: [], left: [] };
  }
}

/** Minutes a unit adds to the cut's running time: its words, plus any time added for song or dance. */
export function cutMinutes(resolved: ResolvedUnit, cut: Cut, wpm: number): number {
  if (resolved.status === "cut") return 0;
  let minutes = Math.max(0, cut.stageDurations?.[resolved.unit.id] ?? 0);
  if (isResolvedSpeech(resolved)) {
    minutes += resolved.keptWords / wpm;
    for (const { line } of resolved.keptLines) minutes += lineSongMinutes(line, cut);
  }
  return minutes;
}

export function lineSongMinutes(line: { id: string; isSong?: boolean }, cut: Cut): number {
  const isSong = cut.lineSongOverrides?.[line.id] ?? line.isSong;
  return isSong ? Math.max(0, cut.stageDurations?.[line.id] ?? 0) : 0;
}

export interface StageMovement {
  type: "enter" | "exit";
  charId: string;
  sceneId: string;
  /** Minutes into the show, in the cut's scene order, pauses included */
  at: number;
  /** Lines of the uncut scene spoken before this point */
  approxLine: number;
}

/**
 * Every entrance and exit of the cut show, in playing order. Anyone still on stage when a
 * scene ends exits there. Quick changes and doubling limits are both read from this.
 */
export function stageMovements(play: Play, cut: Cut, settings?: ProjectSettings): StageMovement[] {
  const wpm = settings?.wordsPerMinute ?? DEFAULT_WPM;
  const sceneById = new Map(play.acts.flatMap((act) => act.scenes.map((scene) => [scene.id, scene])));
  const movements: StageMovement[] = [];
  let at = 0;

  for (const sceneId of getEffectiveSceneOrder(play, cut)) {
    const scene = sceneById.get(sceneId);
    if (!scene) continue;
    const tracker = new StageTracker();
    let approxLine = 0;
    const record = (type: StageMovement["type"], charIds: Iterable<string>) => {
      for (const charId of charIds) movements.push({ type, charId, sceneId, at, approxLine });
    };

    const resolvedById = new Map(resolveScene(scene, cut, play.castList).map((r) => [r.unit.id, r]));
    const parts = buildSceneEntries(scene, cut, play);
    for (const part of parts) {
      for (const { id } of part.units) {
        const resolved = resolvedById.get(id)!;
        const { entered, left } = tracker.step(resolved);
        record("enter", entered);
        record("exit", left);
        if (isResolvedSpeech(resolved) && !resolved.isInsertion) approxLine += resolved.unit.lineCount;
        at += cutMinutes(resolved, cut, wpm);
      }
      // A pause can fall between two parts of a scene
      if (parts.length > 1) at += cut.pauses?.[`after:${part.id}`]?.minutes ?? 0;
    }

    record("exit", tracker.onStage);
    at += cut.pauses?.[`after:${sceneId}`]?.minutes ?? 0;
  }
  return movements;
}
