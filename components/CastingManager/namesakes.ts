import { isResolvedSpeech, resolveScene } from "@/lib/cuts/sceneUnits";
import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";

/** The scene where each character first speaks, in the order in which they do */
export function firstScenes(play: Play, cut: Cut): Map<string, string> {
  const first = new Map<string, string>();
  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    for (const resolved of resolveScene(scene, cut, play.castList)) {
      if (resolved.status === "cut" || !isResolvedSpeech(resolved)) continue;
      for (const charId of resolved.speakers) if (!first.has(charId)) first.set(charId, scene.id);
    }
  }
  return first;
}

/** Those who share their name with another one, such as the two First Murderers of *Macbeth* */
export function namesakes(chars: Array<{ id: string; name: string }>): Set<string> {
  return new Set(chars.filter(({ id, name }) => chars.some((other) => other.id !== id && other.name === name)).map((c) => c.id));
}
