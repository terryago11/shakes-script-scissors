import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import { getEffectiveSceneOrder } from "@/lib/project/projectUtils";
import { labelScenes } from "./QuickChangeEngine";
import { isResolvedSpeech, resolveScene } from "./sceneUnits";

/** The scene where each character first speaks, in the order in which they do in this cut */
export function firstScenes(play: Play, cut: Cut): Map<string, string> {
  const scenes = new Map(play.acts.flatMap((act) => act.scenes.map((scene) => [scene.id, scene])));
  const first = new Map<string, string>();
  for (const sceneId of getEffectiveSceneOrder(play, cut)) {
    const scene = scenes.get(sceneId);
    if (!scene) continue;
    for (const resolved of resolveScene(scene, cut, play.castList)) {
      if (resolved.status === "cut" || !isResolvedSpeech(resolved)) continue;
      for (const charId of resolved.speakers) if (!first.has(charId)) first.set(charId, sceneId);
    }
  }
  return first;
}

/**
 * Where those first speak who share their name with another one, such as the two First Murderers of *Macbeth*:
 * "Act 3, scene 1" by character id, or "Act 3, scene 1 in the play" for somebody who says nothing in this cut: the
 * other one may have their speeches, and then speaks first in that same scene.
 * Give it everybody who is on the page, or the last of a name goes without.
 */
export function namesakeScenes(play: Play, cut: Cut, chars: Array<{ id: string; name: string }>): Map<string, string> {
  const labels = labelScenes(play);
  const count = new Map<string, number>();
  for (const { name } of chars) count.set(name, (count.get(name) ?? 0) + 1);
  const shared = new Set(chars.filter(({ name }) => count.get(name)! > 1).map((c) => c.id));
  if (shared.size === 0) return new Map();
  const first = firstScenes(play, cut);
  const firstPrinted = (id: string) => play.acts.flatMap((act) => act.scenes)
    .find((scene) => scene.units.some((unit) => unit.type === "speech" && (unit.characterIds ?? [unit.characterId]).includes(id)))?.id;
  return new Map([...shared].flatMap((id) => {
    const sceneId = first.get(id), printedId = sceneId ?? firstPrinted(id);
    return printedId ? [[id, `${labels.get(printedId)}${sceneId ? "" : " in the play"}`]] : [];
  }));
}
