import type { Play } from "@/types/play";
import type { Cut, ActorAssignment, ProjectSettings } from "@/types/project";
import { stageMovements, type StageMovement } from "./onStage";

export const DEFAULT_THRESHOLD_MINUTES = 2.0;

export interface QuickChangeWarning {
  actorId: string;
  exitCharacterId: string;
  enterCharacterId: string;
  /** Scene where the exit happened */
  exitSceneId: string;
  /** Act number (1-based) of the exit scene */
  exitActNum: number;
  /** Scene number (1-based, within its act) of the exit scene */
  exitSceneNum: number;
  /** Approximate scene-relative line number (original/uncut) of the exit */
  exitApproxLine: number;
  /** Scene where the entrance happens */
  enterSceneId: string;
  /** Act number (1-based) of the entrance scene */
  enterActNum: number;
  /** Scene number (1-based, within its act) of the entrance scene */
  enterSceneNum: number;
  /** Approximate scene-relative line number (original/uncut) of the entrance */
  enterApproxLine: number;
  /** Gap in minutes between the exit and the entrance */
  gapMinutes: number;
}

export interface QuickChangeResult {
  warnings: QuickChangeWarning[];
}

export function computeQuickChanges(
  play: Play,
  cut: Cut,
  assignments: ActorAssignment[],
  settings?: ProjectSettings,
): QuickChangeResult {
  const threshold = settings?.quickChangeThresholdMinutes ?? DEFAULT_THRESHOLD_MINUTES;
  const charToActor = new Map(assignments.map((a) => [a.characterId, a.actorId]));

  // The numbers printed in the text: a prologue or induction does not make Act 1 "Act 2"
  const location = new Map(
    play.acts.flatMap((act) => act.scenes.map((s) => [s.id, { actNum: act.number ?? 0, sceneNum: s.number ?? 0 }]))
  );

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
      const from = location.get(exit.sceneId)!;
      const to = location.get(move.sceneId)!;
      warnings.push({
        actorId,
        exitCharacterId: exit.charId,
        enterCharacterId: move.charId,
        exitSceneId: exit.sceneId,
        exitActNum: from.actNum,
        exitSceneNum: from.sceneNum,
        exitApproxLine: exit.approxLine,
        enterSceneId: move.sceneId,
        enterActNum: to.actNum,
        enterSceneNum: to.sceneNum,
        enterApproxLine: move.approxLine,
        gapMinutes,
      });
    }
  }

  return { warnings };
}
