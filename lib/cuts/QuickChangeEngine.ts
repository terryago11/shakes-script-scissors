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

export function computeQuickChanges(
  play: Play,
  cut: Cut,
  assignments: ActorAssignment[],
  settings?: ProjectSettings,
): QuickChangeResult {
  const threshold = settings?.quickChangeThresholdMinutes ?? DEFAULT_THRESHOLD_MINUTES;
  const charToActor = new Map(assignments.map((a) => [a.characterId, a.actorId]));

  const labels = new Map(play.acts.flatMap((act) => act.scenes.map((scene) => [scene.id, sceneLabel(act, scene)])));
  const location = (move: StageMovement) => `${labels.get(move.sceneId)}: ~l.${move.approxLine}`;

  const warnings: QuickChangeWarning[] = [];
  // actorId → charId → that character's latest exit
  const lastExits = new Map<string, Map<string, StageMovement>>();

  for (const move of stageMovements(play, cut, settings)) {
    const actorId = charToActor.get(move.charId);
    if (!actorId) continue;
    let exits = lastExits.get(actorId);
    if (!exits) lastExits.set(actorId, (exits = new Map()));

    if (move.type === "exit") {
      exits.set(move.charId, move);
      continue;
    }
    for (const exit of exits.values()) {
      const gapMinutes = move.at - exit.at;
      if (exit.charId === move.charId || gapMinutes >= threshold) continue;
      warnings.push({
        actorId,
        exitCharacterId: exit.charId,
        enterCharacterId: move.charId,
        exitLocation: location(exit),
        enterLocation: location(move),
        gapMinutes,
      });
    }
  }

  return { warnings };
}
