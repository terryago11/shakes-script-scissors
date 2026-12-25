import type { Act, Play, Scene } from "@/types/play";
import type { Cut, ActorAssignment, ProjectSettings } from "@/types/project";
import { stageMovements, type StageMovement } from "./onStage";

export const DEFAULT_THRESHOLD_MINUTES = 2.0;

export interface QuickChangeWarning {
  actorId: string;
  exitCharacterId: string;
  enterCharacterId: string;
  /** Where in the uncut text, e.g. "Act 1, scene 2: ~l.47" */
  exitLocation: string;
  enterLocation: string;
  /** Gap in minutes between the exit and the entrance */
  gapMinutes: number;
}

export interface QuickChangeResult {
  warnings: QuickChangeWarning[];
}

const HEADINGS: Record<string, string> = {
  prologue: "Prologue", epilogue: "Epilogue", induction: "Induction", chorus: "Chorus",
};

/** "Act 2, scene 1", with the heading in the text where there is no number: "Prologue", "Act 2, Chorus" */
export function sceneLabel(act: Act, scene: Scene): string {
  const heading = HEADINGS[act.divType ?? ""] ?? (act.number > 0 ? null : act.title);
  if (heading && act.scenes.length === 1) return heading;
  return `${heading ?? `Act ${act.number}`}, ${HEADINGS[scene.sceneType ?? ""] ?? `scene ${scene.number}`}`;
}

/** The label of every scene, by its id */
export function labelScenes(play: Play): Map<string, string> {
  return new Map(play.acts.flatMap((act) => act.scenes.map((scene) => [scene.id, sceneLabel(act, scene)])));
}

/** "Act 2, scene 1: ~l.47", from the label of the scene */
export function placeLabel(scene: string, approxLine: number): string {
  return `${scene}: ${approxLine === 0 ? "at the start" : `~l.${approxLine}`}`;
}

export function computeQuickChanges(
  play: Play,
  cut: Cut,
  assignments: ActorAssignment[],
  settings?: ProjectSettings,
): QuickChangeResult {
  const threshold = settings?.quickChangeThresholdMinutes ?? DEFAULT_THRESHOLD_MINUTES;
  const charToActor = new Map(assignments.map((a) => [a.characterId, a.actorId]));

  const labels = labelScenes(play);
  const location = (move: StageMovement) => placeLabel(labels.get(move.sceneId)!, move.approxLine);

  const warnings: QuickChangeWarning[] = [];
  // By actor: the characters they have on stage, and the exit that took them all off it
  const onStage = new Map<string, Set<string>>();
  const lastExits = new Map<string, StageMovement>();

  for (const move of stageMovements(play, cut, settings)) {
    const actorId = charToActor.get(move.charId);
    if (!actorId) continue;
    let playing = onStage.get(actorId);
    if (!playing) onStage.set(actorId, (playing = new Set()));

    if (move.type === "exit") {
      playing.delete(move.charId);
      if (playing.size === 0) lastExits.set(actorId, move);
      continue;
    }
    playing.add(move.charId);
    const exit = lastExits.get(actorId);
    lastExits.delete(actorId);
    if (!exit || exit.charId === move.charId || move.at - exit.at >= threshold) continue;
    warnings.push({
      actorId,
      exitCharacterId: exit.charId,
      enterCharacterId: move.charId,
      exitLocation: location(exit),
      enterLocation: location(move),
      gapMinutes: move.at - exit.at,
    });
  }

  return { warnings };
}
