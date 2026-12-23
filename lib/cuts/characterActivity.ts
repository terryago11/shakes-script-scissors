import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import { continuedUnitId } from "./expandUtils";
import { buildSceneView } from "./scriptView";

export interface DirectionMention {
  actTitle: string;
  sceneTitle: string;
  text: string;
  type: "entrance" | "exit" | "other";
}

export interface CharacterActivity {
  /** Speaks somewhere in the uncut play */
  speaksInOriginal: boolean;
  /** Speeches they still have. A speech that inline directions divide counts once. */
  speeches: number;
  /** Kept stage directions that name them */
  directions: DirectionMention[];
}

/** What the cut leaves each character to do, by character id. */
export function characterActivity(play: Play, cut: Cut): Map<string, CharacterActivity> {
  const result = new Map<string, CharacterActivity>();
  const of = (charId: string) => {
    if (!result.has(charId)) result.set(charId, { speaksInOriginal: false, speeches: 0, directions: [] });
    return result.get(charId)!;
  };

  for (const act of play.acts) {
    for (const scene of act.scenes) {
      const place = { actTitle: act.title, sceneTitle: scene.title };
      const speechesByChar = new Map<string, Set<string>>();

      for (const item of buildSceneView(scene, cut, play.castList)) {
        if (item.type === "divider") continue;
        if (item.type === "speech") {
          const { resolved } = item;
          if (!resolved.isInsertion) resolved.originalSpeakers.forEach((id) => { of(id).speaksInOriginal = true; });
          if (resolved.status === "cut") continue;
          let speechId = item.id;
          for (let id = continuedUnitId(speechId); id; id = continuedUnitId(id)) speechId = id;
          for (const charId of resolved.speakers) {
            speechesByChar.set(charId, (speechesByChar.get(charId) ?? new Set()).add(speechId));
          }
        } else if (item.resolved.status === "kept") {
          const { stageType } = item.resolved.unit;
          const type = stageType === "entrance" || stageType === "exit" ? stageType : "other";
          for (const charId of item.resolved.characters) of(charId).directions.push({ ...place, text: item.text.trim(), type });
        }
      }

      for (const [charId, speeches] of speechesByChar) {
        of(charId).speeches += speeches.size;
      }
    }
  }
  return result;
}
