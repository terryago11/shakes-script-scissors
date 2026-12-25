import type { CountPair, LineCounts } from "@/types/cut";
import type { Character } from "@/types/play";
import type { Actor, ActorAssignment } from "@/types/project";
import type { EffectiveSceneEntry } from "@/lib/cuts/SceneSubdivisionUtils";
import type { StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import { formatMinutesSeconds } from "@/lib/ui/formatMinutes";
import type { Metric } from "@/lib/ui/MetricContext";

/** For the bars and numbers of a character without an actor */
export const UNCAST_COLOR = "#a8a29e";

/** The size of a scene, or part of one, in lines, words or minutes. A speech of two people counts once. */
export function measureScene(sceneId: string, metric: Metric, lineCounts: LineCounts, stageTime: StageTimeResult): CountPair {
  if (metric !== "time") return lineCounts.byScene[sceneId][metric];
  const { originalMinutes, minutes } = stageTime.byScene[sceneId];
  return { original: originalMinutes, afterCut: minutes };
}

export function formatMeasure(value: number, metric: Metric): string {
  return metric === "time" ? formatMinutesSeconds(value) : value.toLocaleString();
}

export interface ActorGroup {
  /** Null for the characters nobody plays yet */
  actor: Actor | null;
  charIds: string[];
}

/** Characters by the actor who plays them. The uncast come last, those that the cast list leaves out at the very end. */
export function groupByActor(
  charIds: Set<string>, castList: Character[], actors: Actor[], assignments: ActorAssignment[],
): ActorGroup[] {
  const cast = new Set(assignments.map((a) => a.characterId));
  const uncast = [...new Set([...castList.map((c) => c.id), ...charIds])].filter((id) => charIds.has(id) && !cast.has(id));
  const played = actors.map((actor) => ({
    actor,
    charIds: assignments.filter((a) => a.actorId === actor.id && charIds.has(a.characterId)).map((a) => a.characterId),
  }));
  return [...played, { actor: null, charIds: uncast }].filter((group) => group.charIds.length > 0);
}

/** The scenes a view is filtered by. They stay chosen in another draft, which may divide its scenes differently and lack some of them. */
export function scenesHere(chosenIds: Set<string>, sceneEntries: EffectiveSceneEntry[]): Set<string> {
  return new Set(sceneEntries.map((entry) => entry.id).filter((id) => chosenIds.has(id)));
}

/** The ids with these as well, or without them when all of these were among them */
export function toggled(ids: Set<string>, ...these: string[]): Set<string> {
  const hasAll = these.every((id) => ids.has(id));
  return new Set(hasAll ? [...ids].filter((id) => !these.includes(id)) : [...ids, ...these]);
}
