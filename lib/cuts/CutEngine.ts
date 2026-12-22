import type { Play, ScriptUnit } from "@/types/play";
import type { Actor, ActorAssignment, Cut } from "@/types/project";
import type { CountPair, LineCounts, SceneCounts, ScriptUnitWithStatus, UnitCounts } from "@/types/cut";
import { buildSceneEntries } from "./SceneSubdivisionUtils";
import { isResolvedSpeech, resolveScene } from "./sceneUnits";

function emptyCounts(): SceneCounts {
  return { lines: { original: 0, afterCut: 0 }, words: { original: 0, afterCut: 0 } };
}

function addPair(target: CountPair, source: CountPair): void {
  target.original += source.original;
  target.afterCut += source.afterCut;
}

/**
 * Pure function: given a play, a cut, casting assignments, and actors,
 * compute the effective filtered units and line counts.
 */
export function computeCuts(
  play: Play,
  cut: Cut,
  assignments: ActorAssignment[],
  actors: Actor[]
): { unitsByScene: Map<string, ScriptUnitWithStatus[]>; lineCounts: LineCounts } {
  const unitsByScene = new Map<string, ScriptUnitWithStatus[]>();

  const charToActor = new Map(assignments.map((a) => [a.characterId, a.actorId]));

  const byCharacter: Record<string, SceneCounts> = {};
  for (const char of play.castList) byCharacter[char.id] = emptyCounts();
  const byActor: Record<string, SceneCounts> = {};
  for (const actor of actors) byActor[actor.id] = emptyCounts();

  const total = emptyCounts();
  const byScene: Record<string, SceneCounts> = {};
  const byAct: Record<string, SceneCounts> = {};
  const byCharacterByScene: Record<string, Record<string, SceneCounts>> = {};
  // The source of truth for any consumer that needs its own grouping
  const byUnit: Record<string, UnitCounts> = {};

  for (const act of play.acts) {
    byAct[act.id] = emptyCounts();
    for (const scene of act.scenes) {
      byScene[scene.id] = emptyCounts();
      const unitsWithStatus: ScriptUnitWithStatus[] = [];

      for (const resolved of resolveScene(scene, cut, play.castList)) {
        if (!isResolvedSpeech(resolved)) {
          unitsWithStatus.push({ unit: resolved.unit, status: resolved.status });
          continue;
        }
        const { unit, status, keptLines, speakers, originalSpeakers, isInsertion } = resolved;

        const counts: SceneCounts = {
          lines: { original: isInsertion ? 0 : unit.lineCount, afterCut: keptLines.length },
          words: { original: isInsertion ? 0 : resolved.originalWords, afterCut: resolved.keptWords },
        };
        for (const target of [total, byScene[scene.id], byAct[act.id]]) {
          addPair(target.lines, counts.lines);
          addPair(target.words, counts.words);
        }

        // Every co-speaker learns every line. Original counts stay with whoever the text
        // names; what is kept goes to whoever speaks it in this cut.
        for (const charId of new Set([...originalSpeakers, ...speakers])) {
          const share: SceneCounts = {
            lines: {
              original: originalSpeakers.includes(charId) ? counts.lines.original : 0,
              afterCut: speakers.includes(charId) ? counts.lines.afterCut : 0,
            },
            words: {
              original: originalSpeakers.includes(charId) ? counts.words.original : 0,
              afterCut: speakers.includes(charId) ? counts.words.afterCut : 0,
            },
          };
          byCharacter[charId] ??= emptyCounts();
          byCharacterByScene[charId] ??= {};
          byCharacterByScene[charId][scene.id] ??= emptyCounts();
          for (const target of [byCharacter[charId], byCharacterByScene[charId][scene.id]]) {
            addPair(target.lines, share.lines);
            addPair(target.words, share.words);
          }
        }

        // An actor who plays two of the speakers still says the speech once
        const actorIds = (chars: string[]) => new Set(chars.map((c) => charToActor.get(c)));
        for (const actorId of actorIds(originalSpeakers)) {
          if (!actorId || !byActor[actorId]) continue;
          byActor[actorId].lines.original += counts.lines.original;
          byActor[actorId].words.original += counts.words.original;
        }
        for (const actorId of actorIds(speakers)) {
          if (!actorId || !byActor[actorId]) continue;
          byActor[actorId].lines.afterCut += counts.lines.afterCut;
          byActor[actorId].words.afterCut += counts.words.afterCut;
        }

        byUnit[unit.id] = { ...counts, effectiveSpeakers: speakers, originalSpeakers };

        const hasLineCuts = status === "kept" && unit.lines.some((l) => cut.lineCutMap?.[l.id] === "cut");
        unitsWithStatus.push({
          unit,
          status,
          lineStatuses: hasLineCuts
            ? unit.lines.map((l) => ({ lineId: l.id, status: cut.lineCutMap?.[l.id] === "cut" ? "cut" : "kept" }))
            : undefined,
        });
      }

      unitsByScene.set(scene.id, unitsWithStatus);

      // A subdivided scene also gets one entry per part, next to its whole-scene entry
      if (cut.sceneSubdivisions?.[scene.id]?.length) {
        for (const entry of buildSceneEntries(scene, cut, play)) {
          if (entry.partCount === 1) continue;
          const part = emptyCounts();
          for (const unit of entry.units) {
            if (!byUnit[unit.id]) continue;
            addPair(part.lines, byUnit[unit.id].lines);
            addPair(part.words, byUnit[unit.id].words);
          }
          byScene[entry.id] = part;
        }
      }
    }
  }

  const pick = <T,>(counts: Record<string, SceneCounts>, get: (c: SceneCounts, id: string) => T): Record<string, T> =>
    Object.fromEntries(Object.entries(counts).map(([id, c]) => [id, get(c, id)]));
  const charactersOf = (actorId: string) =>
    assignments.filter((a) => a.actorId === actorId).map((a) => a.characterId);

  return {
    unitsByScene,
    lineCounts: {
      total: total.lines,
      byCharacter: pick(byCharacter, (c) => c.lines),
      byActor: pick(byActor, (c, id) => ({ characters: charactersOf(id), ...c.lines })),
      byScene,
      byAct,
      byCharacterByScene,
      byUnit,
      words: {
        total: total.words,
        byCharacter: pick(byCharacter, (c) => c.words),
        byActor: pick(byActor, (c, id) => ({ characters: charactersOf(id), ...c.words })),
      },
    },
  };
}

/** Get all ScriptUnits in order across the entire play */
export function getAllUnitsInOrder(play: Play): ScriptUnit[] {
  return play.acts.flatMap((act) => act.scenes.flatMap((scene) => scene.units));
}
