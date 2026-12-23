import type { CountPair, LineCounts, SceneCounts } from "@/types/cut";
import { parseSubSceneId } from "./SceneSubdivisionUtils";

export interface IntegrityDiscrepancy {
  /** A character, an actor, a scene that has parts, or "total" */
  id: string;
  field: "lines.original" | "lines.afterCut" | "words.original" | "words.afterCut";
  /** What was added up to compare with the count for `id` */
  source: "byCharacterByScene" | "byUnit" | "byScene" | "byAct" | "parts";
  expected: number;
  actual: number;
}

export interface IntegrityReport {
  ok: boolean;
  discrepancies: IntegrityDiscrepancy[];
  /** Char count the report visited — useful for sanity-checking the check itself ran. */
  charsChecked: number;
}

function emptyCounts(): SceneCounts {
  return { lines: { original: 0, afterCut: 0 }, words: { original: 0, afterCut: 0 } };
}

function add(target: SceneCounts, source: SceneCounts, field: keyof CountPair): void {
  target.lines[field] += source.lines[field];
  target.words[field] += source.words[field];
}

function sum(all: SceneCounts[]): SceneCounts {
  const result = emptyCounts();
  for (const counts of all) {
    add(result, counts, "original");
    add(result, counts, "afterCut");
  }
  return result;
}

/**
 * Cross-check that everything the engine counts adds up: characters by unit and by scene, actors by
 * unit, the total by unit, by scene and by act, and each divided scene by its parts. Should always
 * pass when the engine is the sole source of truth — fires only if a future change breaks the invariant.
 */
export function runCountIntegrityCheck(lineCounts: LineCounts): IntegrityReport {
  const discrepancies: IntegrityDiscrepancy[] = [];
  const compare = (id: string, source: IntegrityDiscrepancy["source"], expected: SceneCounts, actual: SceneCounts) => {
    for (const unit of ["lines", "words"] as const) {
      for (const field of ["original", "afterCut"] as const) {
        if (expected[unit][field] === actual[unit][field]) continue;
        discrepancies.push({ id, field: `${unit}.${field}`, source, expected: expected[unit][field], actual: actual[unit][field] });
      }
    }
  };
  const { total, byCharacter, byActor, byUnit, byScene, byAct, byCharacterByScene, words } = lineCounts;

  // Invert byUnit once, so the checks for each character and actor need not go through all units
  const actorOf = new Map(Object.entries(byActor).flatMap(([actorId, { characters }]) => characters.map((id) => [id, actorId] as const)));
  const byCharacterFromUnits = new Map<string, SceneCounts>();
  const byActorFromUnits = new Map<string, SceneCounts>();
  const addTo = (totals: Map<string, SceneCounts>, ids: Iterable<string | undefined>, unit: SceneCounts, field: keyof CountPair) => {
    for (const id of new Set(ids)) {
      if (id === undefined) continue;
      if (!totals.has(id)) totals.set(id, emptyCounts());
      add(totals.get(id)!, unit, field);
    }
  };
  for (const unit of Object.values(byUnit)) {
    for (const [speakers, field] of [[unit.originalSpeakers, "original"], [unit.effectiveSpeakers, "afterCut"]] as const) {
      addTo(byCharacterFromUnits, speakers, unit, field);
      addTo(byActorFromUnits, speakers.map((id) => actorOf.get(id)), unit, field);
    }
  }

  const charIds = [...new Set([...Object.keys(byCharacter), ...byCharacterFromUnits.keys()])];
  for (const charId of charIds) {
    const expected = byCharacter[charId] ? { lines: byCharacter[charId], words: words.byCharacter[charId] } : emptyCounts();
    compare(charId, "byCharacterByScene", expected, sum(Object.values(byCharacterByScene[charId] ?? {})));
    compare(charId, "byUnit", expected, byCharacterFromUnits.get(charId) ?? emptyCounts());
  }
  for (const actorId of Object.keys(byActor)) {
    compare(actorId, "byUnit", { lines: byActor[actorId], words: words.byActor[actorId] }, byActorFromUnits.get(actorId) ?? emptyCounts());
  }

  const wholePlay = { lines: total, words: words.total };
  const isPart = (id: string) => parseSubSceneId(id) !== null;
  compare("total", "byUnit", wholePlay, sum(Object.values(byUnit)));
  compare("total", "byAct", wholePlay, sum(Object.values(byAct)));
  compare("total", "byScene", wholePlay, sum(Object.keys(byScene).filter((id) => !isPart(id)).map((id) => byScene[id])));
  for (const sceneId of new Set(Object.keys(byScene).flatMap((id) => parseSubSceneId(id)?.realSceneId ?? []))) {
    const parts = Object.keys(byScene).filter((id) => parseSubSceneId(id)?.realSceneId === sceneId);
    compare(sceneId, "parts", byScene[sceneId], sum(parts.map((id) => byScene[id])));
  }

  return { ok: discrepancies.length === 0, discrepancies, charsChecked: charIds.length };
}
