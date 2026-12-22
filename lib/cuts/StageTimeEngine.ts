import type { Play, StageDirection, ScriptUnit } from "@/types/play";
import type { Cut, ProjectSettings } from "@/types/project";
import { buildSceneEntries, parseSubSceneId } from "./SceneSubdivisionUtils";
import { isResolvedSpeech, resolveScene } from "./sceneUnits";
import { cutMinutes, DEFAULT_WPM, lineSongMinutes, speakersOffStage, StageTracker } from "./onStage";
import { getEffectiveSceneOrder } from "@/lib/project/projectUtils";

export interface SceneStageTime {
  sceneId: string;
  /** On-stage minutes in the cut script for this scene */
  minutes: number;
  /** On-stage minutes in the uncut script for this scene */
  originalMinutes: number;
}

export interface CharacterStageTime {
  characterId: string;
  /** On-stage minutes in the cut script */
  minutes: number;
  /** On-stage minutes in the uncut script */
  originalMinutes: number;
  /** Per-scene breakdown */
  scenes: SceneStageTime[];
}

export interface RunningTime {
  minutes: number;
  originalMinutes: number;
}

export interface StageTimeResult {
  byCharacter: Record<string, CharacterStageTime>;
  /** Running time of each scene, and of each part of a subdivided scene. Leaves out pauses. */
  byScene: Record<string, RunningTime>;
  totalMinutes: number;
  originalTotalMinutes: number;
  /** Total minutes added by pauses (already included in totalMinutes) */
  pauseMinutes: number;
  /** Characters who come on but never exit, never speak, or speak very little */
  warnings: Array<{
    characterId: string;
    type: "no-exit" | "entrance-only" | "few-lines";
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

function ensureChar(byChar: Record<string, CharacterStageTime>, charId: string): CharacterStageTime {
  if (!byChar[charId]) {
    byChar[charId] = { characterId: charId, minutes: 0, originalMinutes: 0, scenes: [] };
  }
  return byChar[charId];
}

export function computeStageTime(
  play: Play,
  cut: Cut,
  settings?: ProjectSettings
): StageTimeResult {
  const wpm = settings?.wordsPerMinute ?? DEFAULT_WPM;

  const byCharacter: Record<string, CharacterStageTime> = {};
  const show: RunningTime = { minutes: 0, originalMinutes: 0 };
  const byScene: Record<string, RunningTime> = {};

  // Per-scene minute accumulators: scene key → charId → minutes. The key is the real scene
  // id, or the part id ("{sceneId}:p0") when the scene is subdivided.
  const cutByScene: Record<string, Record<string, number>> = {};
  const originalByScene: Record<string, Record<string, number>> = {};

  function credit(sceneKey: string, chars: Set<string>, minutes: number, version: "cut" | "original") {
    const sceneTotals = version === "cut" ? cutByScene : originalByScene;
    sceneTotals[sceneKey] ??= {};
    for (const charId of chars) {
      const entry = ensureChar(byCharacter, charId);
      if (version === "cut") entry.minutes += minutes;
      else entry.originalMinutes += minutes;
      sceneTotals[sceneKey][charId] = (sceneTotals[sceneKey][charId] ?? 0) + minutes;
    }
  }

  // For the warnings: who enters, exits and speaks anywhere in the cut
  const exitedAnywhereChars = new Set<string>();
  const enteredAnywhereChars = new Set<string>();
  const speakingKeptChars = new Set<string>();
  const keptLinesByChar = new Map<string, number>();

  const sceneById = new Map(play.acts.flatMap((act) => act.scenes.map((scene) => [scene.id, scene])));
  const allSceneKeys: string[] = [];
  // Pauses can follow a whole scene or one of its parts
  const pauseSlots = new Set<string>();

  for (const sceneId of getEffectiveSceneOrder(play, cut)) {
    const scene = sceneById.get(sceneId);
    if (!scene) continue;
    pauseSlots.add(sceneId);

    // Who is on stage carries across the parts of a subdivided scene, and starts empty in
    // the next scene
    const stage = new StageTracker();
    const originalStage = new StageTracker("original");
    const resolvedById = new Map(resolveScene(scene, cut, play.castList).map((r) => [r.unit.id, r]));

    for (const part of buildSceneEntries(scene, cut, play)) {
      allSceneKeys.push(part.id);
      pauseSlots.add(part.id);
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
          credit(part.id, stage.onStage, resolved.keptWords / wpm, "cut");
          for (const charId of resolved.speakers) {
            if (!charId) continue; // some speeches in the source name no speaker
            speakingKeptChars.add(charId);
            keptLinesByChar.set(charId, (keptLinesByChar.get(charId) ?? 0) + resolved.keptLines.length);
          }
        }
        if (!resolved.isInsertion) {
          const spoken = resolved.originalWords / wpm;
          const songMinutes = resolved.unit.lines.reduce((sum, line) => sum + lineSongMinutes(line, cut), 0);
          running.forEach((time) => { time.originalMinutes += spoken + extra + songMinutes; });
          credit(part.id, originalStage.onStage, spoken, "original");
        }
      }
    }
    // Anyone still on stage is assumed to leave when the scene ends
  }

  for (const [charId, entry] of Object.entries(byCharacter)) {
    entry.scenes = allSceneKeys
      .map((key) => ({
        sceneId: key,
        minutes: cutByScene[key]?.[charId] ?? 0,
        originalMinutes: originalByScene[key]?.[charId] ?? 0,
      }))
      .filter((s) => s.minutes > 0 || s.originalMinutes > 0);
  }

  // Pauses add to the cut's running time only
  let pauseMinutes = 0;
  for (const [key, pause] of Object.entries(cut.pauses ?? {})) {
    if (pauseSlots.has(key.replace(/^after:/, ""))) pauseMinutes += pause.minutes;
  }

  const warnings: StageTimeResult["warnings"] = [];
  for (const charId of speakingKeptChars) {
    if (enteredAnywhereChars.has(charId) && !exitedAnywhereChars.has(charId)) {
      warnings.push({ characterId: charId, type: "no-exit" });
    }
  }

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

  return {
    byCharacter,
    byScene,
    totalMinutes: show.minutes + pauseMinutes,
    originalTotalMinutes: show.originalMinutes,
    pauseMinutes,
    warnings,
  };
}

/**
 * Characters who speak in a scene but have no stage time there, because no entrance brings them
 * on first. By scene id. Someone who calls from off stage before entering is not one of them.
 */
export function findMissingEntrances(play: Play, cut: Cut, stageTime: StageTimeResult): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  for (const [sceneId, speakers] of speakersOffStage(play, cut)) {
    const hasTime = (charId: string) => stageTime.byCharacter[charId]?.scenes.some(
      (s) => s.minutes > 0 && (parseSubSceneId(s.sceneId)?.realSceneId ?? s.sceneId) === sceneId
    );
    const missing = [...speakers].filter((charId) => charId && !hasTime(charId));
    if (missing.length > 0) result.set(sceneId, new Set(missing));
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
    const stage = new StageTracker();
    for (const resolved of resolveScene(scene, cut, play.castList)) {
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

/**
 * For each scene, and each part of a subdivided scene, the characters who are on stage at
 * any point in it. For this panel, unlike the timing, people stay on from one scene to the
 * next until they exit or the act ends.
 */
export function computeOnStageByScene(play: Play, cut: Cut): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  for (const act of play.acts) {
    const stage = new StageTracker();
    for (const scene of act.scenes) {
      const inScene = new Set<string>();
      const resolvedById = new Map(resolveScene(scene, cut, play.castList).map((r) => [r.unit.id, r]));
      for (const part of buildSceneEntries(scene, cut, play)) {
        const present = new Set(stage.onStage);
        for (const { id } of part.units) stage.step(resolvedById.get(id)!).entered.forEach((c) => present.add(c));
        result.set(part.id, present);
        present.forEach((c) => inScene.add(c));
      }
      result.set(scene.id, inScene);
    }
  }
  return result;
}
