import type { Act, Play } from "@/types/play";
import type { LineCounts } from "@/types/cut";
import type { EffectiveSceneEntry } from "./SceneSubdivisionUtils";

/** One speech as a bar: where it stands, how long it was, and how much of it is left */
export interface SpeechBar {
  id: string;
  /** Who speaks it in this cut */
  charIds: string[];
  sceneLabel: string;
  /** How many lines come before it */
  start: number;
  lines: number;
  keptLines: number;
}

interface Presence {
  scenes: Array<{ id: string; label: string; lines: number; bars: SpeechBar[] }>;
  /** Neighbouring scenes of one act share a heading. A moved scene can give an act two headings. */
  acts: Array<{ act: Act; start: number; lines: number }>;
  totalLines: number;
}

/**
 * Where each speech stands in the play, for the Presence chart. Places are counted in lines from the
 * start, in the order this cut plays the scenes. The line numbers in the source are not in order everywhere.
 */
export function buildPresence(play: Play, entries: EffectiveSceneEntry[], byUnit: LineCounts["byUnit"]): Presence {
  const actOfScene = new Map(play.acts.flatMap((act) => act.scenes.map((scene) => [scene.id, act] as const)));
  const result: Presence = { scenes: [], acts: [], totalLines: 0 };
  for (const entry of entries) {
    const act = actOfScene.get(entry.realSceneId)!;
    const label = `${act.title} · ${entry.title}`;
    const start = result.totalLines;
    const bars: SpeechBar[] = [];
    for (const unit of entry.units) {
      if (unit.type !== "speech") continue;
      const { effectiveSpeakers, lines: { original, afterCut } } = byUnit[unit.id];
      // More are left than there were in an added speech, and in the rest of a line that somebody else has now
      const lines = Math.max(original, afterCut);
      if (lines === 0) continue;
      bars.push({ id: unit.id, charIds: effectiveSpeakers, sceneLabel: label, start: result.totalLines, lines, keptLines: afterCut });
      result.totalLines += lines;
    }
    if (bars.length === 0) continue;
    const lines = result.totalLines - start;
    result.scenes.push({ id: entry.id, label, lines, bars });
    const last = result.acts.at(-1);
    if (last?.act === act) last.lines += lines;
    else result.acts.push({ act, start, lines });
  }
  return result;
}
