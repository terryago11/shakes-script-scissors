import type { Play, StageDirection, ScriptUnit } from "@/types/play";
import type { ActorAssignment, Cut, ProjectSettings } from "@/types/project";
import { buildSceneEntries } from "./SceneSubdivisionUtils";
import { isResolvedSpeech, lineSongMinutes, resolveScene } from "./sceneUnits";
import { cutMinutes, DEFAULT_WPM, StageTracker } from "./onStage";
import { getEffectiveSceneOrder } from "@/lib/project/projectUtils";

export interface SceneStageTime {
  sceneId: string;
  /** On-stage minutes in the cut script for this scene */
  minutes: number;
  /** On-stage minutes in the uncut script for this scene */
  originalMinutes: number;
}

export interface StageTime {
  /** On-stage minutes in the cut script */
  minutes: number;
  /** On-stage minutes in the uncut script */
  originalMinutes: number;
  /** Per-scene breakdown */
  scenes: SceneStageTime[];
}

export interface CharacterStageTime extends StageTime {
  characterId: string;
}

export interface RunningTime {
  minutes: number;
  originalMinutes: number;
}

/** One speech, in the cut or in the uncut script, and everyone on stage during it */
interface Moment extends RunningTime {
  /** The scene, or the part of a subdivided scene */
  sceneId: string;
  characters: string[];
}

export interface StageTimeResult {
  byCharacter: Record<string, CharacterStageTime>;
  /** What `byCharacter` is added up from, in playing order. For actors use `computeActorTime`. */
  moments: Moment[];
  /** Running time of each scene, and of each part of a subdivided scene. Leaves out pauses. */
  byScene: Record<string, RunningTime>;
  totalMinutes: number;
  originalTotalMinutes: number;
  /** Total minutes added by pauses (already included in totalMinutes) */
  pauseMinutes: number;
  /** Characters who come on but never exit, never speak, or speak very little */
  warnings: Array<{
    characterId: string;
    type: "entrance-only" | "few-lines";
    lineCount?: number;
  }>;
}

/** Returns the effective character list for an SD, applying any overrides from the cut. */
export function getEffectiveCharacters(sd: StageDirection, edits?: Record<string, string[]>): string[] {
  return edits?.[sd.id] ?? sd.characters;
}

/**
 * Compute the set of characters on stage immediately before `sceneUnits[targetIndex]`.
 * Walks raw TEI units (cut-independent) so entrances/exits are tracked regardless of cut status.
 * Used by StageDirectionBlock to pre-fill the SD character chip editor for exit SDs.
 */
export function getOnStageAtUnit(
  sceneUnits: ScriptUnit[],
  targetIndex: number,
  edits?: Record<string, string[]>
): Set<string> {
  const onStage = new Set<string>();
  for (let i = 0; i < targetIndex; i++) {
    const unit = sceneUnits[i];
    if (unit.type !== "stage") continue;
    if (unit.stageType === "entrance") {
      for (const charId of getEffectiveCharacters(unit, edits)) {
        onStage.add(charId);
      }
    } else if (unit.stageType === "exit") {
      for (const charId of getEffectiveCharacters(unit, edits)) {
        onStage.delete(charId);
      }
    }
  }
  return onStage;
}

/**
 * Returns characters expected to enter at sceneUnits[targetIndex] (an entrance SD):
 * chars who appear in exit SDs later in the scene but have no prior entrance SD before targetIndex.
 * Purely entrance/exit SD tracking — does not look at speakers.
 */
export function getExpectedEntrantsAtUnit(
  sceneUnits: ScriptUnit[],
  targetIndex: number,
  edits?: Record<string, string[]>
): Set<string> {
  // Collect chars who entered before targetIndex
  const alreadyEntered = new Set<string>();
  for (let i = 0; i < targetIndex; i++) {
    const unit = sceneUnits[i];
    if (unit.type === "stage" && unit.stageType === "entrance") {
      for (const charId of getEffectiveCharacters(unit, edits)) {
        alreadyEntered.add(charId);
      }
    }
  }
  // Collect chars who exit after targetIndex
  const exitLater = new Set<string>();
  for (let i = targetIndex + 1; i < sceneUnits.length; i++) {
    const unit = sceneUnits[i];
    if (unit.type === "stage" && unit.stageType === "exit") {
      for (const charId of getEffectiveCharacters(unit, edits)) {
        exitLater.add(charId);
      }
    }
  }
  // Suggest chars who exit later but haven't entered yet
  const suggestions = new Set<string>();
  for (const charId of exitLater) {
    if (!alreadyEntered.has(charId)) suggestions.add(charId);
  }
  return suggestions;
}

/** Adds the moments up for each id. A moment counts once, however many of its characters share the id. */
function timeOnStage(moments: Moment[], idOf: (charId: string) => string | undefined): Record<string, StageTime> {
  const result: Record<string, StageTime> = {};
  for (const { sceneId, characters, minutes, originalMinutes } of moments) {
    for (const id of new Set(characters.map(idOf))) {
      if (id === undefined) continue;
      const total = (result[id] ??= { minutes: 0, originalMinutes: 0, scenes: [] });
      if (total.scenes.at(-1)?.sceneId !== sceneId) total.scenes.push({ sceneId, minutes: 0, originalMinutes: 0 });
      for (const time of [total, total.scenes.at(-1)!]) {
        time.minutes += minutes;
        time.originalMinutes += originalMinutes;
      }
    }
  }
  return result;
}

export function computeStageTime(
  play: Play,
  cut: Cut,
  settings?: ProjectSettings
): StageTimeResult {
  const wpm = settings?.wordsPerMinute ?? DEFAULT_WPM;

  const moments: Moment[] = [];
  const show: RunningTime = { minutes: 0, originalMinutes: 0 };
  const byScene: Record<string, RunningTime> = {};

  // For the warnings: who enters, exits and speaks anywhere in the cut
  const exitedAnywhereChars = new Set<string>();
  const enteredAnywhereChars = new Set<string>();
  const speakingKeptChars = new Set<string>();
  const keptLinesByChar = new Map<string, number>();

  const sceneById = new Map(play.acts.flatMap((act) => act.scenes.map((scene) => [scene.id, scene])));
  // Pauses can follow a whole scene or one of its parts. They add to the cut's running time only.
  let pauseMinutes = 0;

  for (const sceneId of getEffectiveSceneOrder(play, cut)) {
    const scene = sceneById.get(sceneId);
    if (!scene) continue;
    pauseMinutes += cut.pauses?.[`after:${sceneId}`]?.minutes ?? 0;

    // Who is on stage carries across the parts of a subdivided scene, not to the next scene
    const units = resolveScene(scene, cut, play.castList);
    const stage = new StageTracker(units);
    const originalStage = new StageTracker(units, "original");
    const resolvedById = new Map(units.map((r) => [r.unit.id, r]));

    for (const part of buildSceneEntries(scene, cut, play)) {
      pauseMinutes += part.pause?.minutes ?? 0;
      for (const id of [sceneId, part.id]) byScene[id] ??= { minutes: 0, originalMinutes: 0 };
      const running = new Set([show, byScene[sceneId], byScene[part.id]]);

      for (const { id } of part.units) {
        const resolved = resolvedById.get(id)!;
        const kept = resolved.status === "kept";
        const extra = Math.max(0, cut.stageDurations?.[id] ?? 0);
        stage.step(resolved);
        originalStage.step(resolved);
        const minutes = cutMinutes(resolved, cut, wpm);
        running.forEach((time) => { time.minutes += minutes; });

        if (!isResolvedSpeech(resolved)) {
          if (kept && resolved.unit.stageType === "entrance") resolved.characters.forEach((c) => enteredAnywhereChars.add(c));
          if (kept && resolved.unit.stageType === "exit") resolved.characters.forEach((c) => exitedAnywhereChars.add(c));
          if (!resolved.isInsertion) running.forEach((time) => { time.originalMinutes += extra; });
          continue;
        }

        // Minutes added for songs and dances count towards the show, not towards characters
        if (kept) {
          moments.push({ sceneId: part.id, characters: [...stage.onStage], minutes: resolved.keptWords / wpm, originalMinutes: 0 });
          for (const charId of resolved.speakers) {
            if (!charId) continue; // some speeches in the source name no speaker
            speakingKeptChars.add(charId);
            keptLinesByChar.set(charId, (keptLinesByChar.get(charId) ?? 0) + resolved.keptLines.length);
          }
        }
        if (!resolved.isInsertion) {
          const spoken = resolved.originalWords / wpm;
          const songMinutes = resolved.unit.lines.reduce((sum, line) => sum + (line.isSecondHalf ? 0 : lineSongMinutes(line, cut)), 0);
          running.forEach((time) => { time.originalMinutes += spoken + extra + songMinutes; });
          moments.push({ sceneId: part.id, characters: [...originalStage.onStage], minutes: 0, originalMinutes: spoken });
        }
      }
    }
    // Anyone still on stage is assumed to leave when the scene ends
  }

  const warnings: StageTimeResult["warnings"] = [];
  // Presence-only: appear in kept SDs but have no kept speeches
  const sdChars = new Set([...enteredAnywhereChars, ...exitedAnywhereChars]);
  for (const charId of sdChars) {
    if (!speakingKeptChars.has(charId)) {
      warnings.push({ characterId: charId, type: "entrance-only" });
    }
  }

  // Few lines: kept speeches but fewer than 10 kept lines total
  for (const charId of speakingKeptChars) {
    const count = keptLinesByChar.get(charId) ?? 0;
    if (count < 10) {
      warnings.push({ characterId: charId, type: "few-lines", lineCount: count });
    }
  }

  const byCharacter = Object.fromEntries(
    Object.entries(timeOnStage(moments, (charId) => charId)).map(([characterId, time]) => [characterId, { characterId, ...time }])
  );

  return {
    byCharacter,
    moments,
    byScene,
    totalMinutes: show.minutes + pauseMinutes,
    originalTotalMinutes: show.originalMinutes,
    pauseMinutes,
    warnings,
  };
}

/** Stage time of each actor, by actor id. While two of their characters are on stage together, it counts once. */
export function computeActorTime(stageTime: StageTimeResult, assignments: ActorAssignment[]): Record<string, StageTime> {
  const actorOf = new Map(assignments.map((a) => [a.characterId, a.actorId]));
  return timeOnStage(stageTime.moments, (charId) => actorOf.get(charId));
}

/** Whose entrance or exit is not written in a scene */
export interface MissingDirections {
  /** No entrance at all: counted as there from the start */
  entrance: string[];
  /** No exit after their last entrance: counted as there until the end */
  exit: string[];
  /** Speaks after leaving or before coming on, with no note such as "[within]": counted as off stage */
  offStage: string[];
}

/** By scene id. Each is something the director should check, and perhaps settle by adding a direction. */
export function findMissingDirections(play: Play, cut: Cut): Map<string, MissingDirections> {
  const result = new Map<string, MissingDirections>();
  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    const units = resolveScene(scene, cut, play.castList);
    const stage = new StageTracker(units);
    const entrance = [...stage.onStage];
    const offStage = new Set<string>();
    for (const resolved of units) {
      stage.step(resolved);
      if (isResolvedSpeech(resolved) && resolved.status === "kept") stage.unannounced(resolved).forEach((id) => offStage.add(id));
    }
    const exit = [...stage.onStage];
    if (entrance.length + exit.length + offStage.size > 0) result.set(scene.id, { entrance, exit, offStage: [...offStage] });
  }
  return result;
}

/**
 * Returns a symmetric map of pairwise shared on-stage minutes:
 * for each pair of characters (a, b) that are ever simultaneously on stage
 * during a kept speech, accumulates the duration of that speech.
 * Keys are stored with min(a,b) as outer key for consistency.
 * Use getSharedMinutes(map, a, b) for direction-independent lookup.
 */
export function computePairwiseSharedMinutes(
  play: Play,
  cut: Cut,
  settings?: ProjectSettings,
): Map<string, Map<string, number>> {
  const wpm = settings?.wordsPerMinute ?? DEFAULT_WPM;
  const shared = new Map<string, Map<string, number>>();

  function addShared(a: string, b: string, minutes: number) {
    const [lo, hi] = a < b ? [a, b] : [b, a];
    if (!shared.has(lo)) shared.set(lo, new Map());
    const inner = shared.get(lo)!;
    inner.set(hi, (inner.get(hi) ?? 0) + minutes);
  }

  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    const units = resolveScene(scene, cut, play.castList);
    const stage = new StageTracker(units);
    for (const resolved of units) {
      stage.step(resolved);
      if (!isResolvedSpeech(resolved) || resolved.status === "cut") continue;
      const minutes = resolved.keptWords / wpm;
      const list = Array.from(stage.onStage);
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) addShared(list[i], list[j], minutes);
      }
    }
  }

  return shared;
}

export function getSharedMinutes(
  map: Map<string, Map<string, number>>,
  a: string,
  b: string,
): number {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  return map.get(lo)?.get(hi) ?? 0;
}

/** For each scene, and each part of a divided scene, the characters who are on stage at any point in it. */
export function computeOnStageByScene(play: Play, cut: Cut): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    const units = resolveScene(scene, cut, play.castList);
    const stage = new StageTracker(units);
    const inScene = new Set<string>();
    const resolvedById = new Map(units.map((r) => [r.unit.id, r]));
    for (const part of buildSceneEntries(scene, cut, play)) {
      const present = new Set(stage.onStage);
      for (const { id } of part.units) stage.step(resolvedById.get(id)!).entered.forEach((c) => present.add(c));
      result.set(part.id, present);
      present.forEach((c) => inScene.add(c));
    }
    result.set(scene.id, inScene);
  }
  return result;
}
