import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import { getEffectiveSceneOrder } from "@/lib/project/projectUtils";
import { sceneLabel } from "./QuickChangeEngine";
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
 * "Act 3, scene 1" by character id. Give it everybody who is on the page, or the last of a name goes without.
 */
export function namesakeScenes(play: Play, cut: Cut, chars: Array<{ id: string; name: string }>): Map<string, string> {
  const labels = new Map(play.acts.flatMap((act) => act.scenes.map((scene) => [scene.id, sceneLabel(act, scene)])));
  const count = new Map<string, number>();
  for (const { name } of chars) count.set(name, (count.get(name) ?? 0) + 1);
  const shared = new Set(chars.filter(({ name }) => count.get(name)! > 1).map((c) => c.id));
  return new Map([...firstScenes(play, cut)].filter(([id]) => shared.has(id)).map(([id, sceneId]) => [id, labels.get(sceneId)!]));
}
