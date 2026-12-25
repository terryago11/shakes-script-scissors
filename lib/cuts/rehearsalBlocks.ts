import type { Character, Scene } from "@/types/play";
import type { Cut } from "@/types/project";
import { cutMinutes, StageTracker } from "./onStage";
import { getSplitUnitIds, getSubSceneId } from "./SceneSubdivisionUtils";
import { isResolvedSpeech, LineCounter, resolveScene, type ResolvedUnit } from "./sceneUnits";

/** A scene, or a run of it, that is rehearsed in one go */
export interface SubScene {
  id: string;
  sceneId: string;
  partIdx: number;
  totalParts: number;
  /** Everyone needed: on stage while something happens, coming on, or speaking from off stage */
  charSet: Set<string>;
  minutes: number;
  /** Where a part after the first begins: "After line 82: Enter Olivia, and Maria" */
  begins?: string;
  /** The unit to divide the scene after, to make the next part start where it does here */
  splitAfterUnitId?: string;
}

/** Nobody rehearses less than this by itself */
const MIN_PART_MINUTES = 1;

/** The line numbers are those of the script page */
function describeBeginning(first: ResolvedUnit, linesBefore: number, cut: Cut): string {
  const words = isResolvedSpeech(first)
    ? first.keptLines.length > 0 && `“${first.keptLines[0].text}”`
    : cut.sdTextEdits?.[first.unit.id] ?? first.unit.text;
  return [linesBefore > 0 && `After line ${linesBefore}`, words].filter(Boolean).join(": ");
}

/**
 * The parts of a scene that have something to rehearse. `divideAt`:
 *   "entrances"  wherever two or more characters enter together, with at least a minute on either side
 *   "splits"     where the director divided the scene
 *   "none"       the whole scene
 */
export function buildSubScenes(
  scene: Scene,
  cut: Cut,
  wpm: number,
  castList: Character[],
  divideAt: "entrances" | "splits" | "none" = "entrances",
): SubScene[] {
  const splits = divideAt === "splits" ? getSplitUnitIds(scene, cut, castList) : [];
  const units = resolveScene(scene, cut, castList);
  const stage = new StageTracker(units);
  const lines = new LineCounter();
  const parts: Array<{ charSet: Set<string>; minutes: number; begins?: string; lastUnitId?: string }> = [];
  const startPart = () => parts[parts.push({ charSet: new Set(), minutes: 0 }) - 1];

  let part = startPart();
  let minutesLeft = units.reduce((sum, resolved) => sum + cutMinutes(resolved, cut, wpm), 0);
  for (const resolved of units) {
    const minutes = cutMinutes(resolved, cut, wpm);
    const { entered } = stage.step(resolved);
    const isMajorEntrance = !isResolvedSpeech(resolved) && resolved.status === "kept" &&
      resolved.unit.stageType === "entrance" && resolved.characters.length >= 2;
    if (divideAt === "entrances" && isMajorEntrance && Math.min(part.minutes, minutesLeft) >= MIN_PART_MINUTES) part = startPart();
    if (parts.length > 1 && resolved.status === "kept") part.begins ??= describeBeginning(resolved, lines.number, cut);

    entered.forEach((id) => part.charSet.add(id));
    if (minutes > 0) {
      part.minutes += minutes;
      stage.onStage.forEach((id) => part.charSet.add(id));
      if (isResolvedSpeech(resolved)) resolved.speakers.filter(Boolean).forEach((id) => part.charSet.add(id));
    }
    if (isResolvedSpeech(resolved) && !resolved.isInsertion) resolved.unit.lines.forEach((line) => lines.count(line));
    minutesLeft -= minutes;
    part.lastUnitId = resolved.unit.id;
    if (splits.includes(resolved.unit.id)) part = startPart();
  }

  return parts.flatMap(({ lastUnitId, ...rest }, i) => rest.minutes > 0 ? [{
    ...rest,
    id: parts.length > 1 ? getSubSceneId(scene.id, i) : scene.id,
    sceneId: scene.id,
    partIdx: i,
    totalParts: parts.length,
    splitAfterUnitId: i < parts.length - 1 ? lastUnitId : undefined,
  }] : []);
}

export interface RehearsalBlock {
  subScenes: SubScene[];
  totalMinutes: number;
}

/**
 * The people a set of characters needs: their actors, and one more for each part that still has to be cast.
 * Groups that never speak, such as Attendants, have no card on the Casting page and count for nobody.
 */
export function peopleNeeded(charSet: Set<string>, actorOf: Map<string, string>, toCast: Set<string>): Set<string> {
  return new Set([...charSet].flatMap((charId) => actorOf.get(charId) ?? (toCast.has(charId) ? charId : [])));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  const shared = [...a].filter((id) => b.has(id)).length;
  const union = a.size + b.size - shared;
  return union === 0 ? 0 : shared / union;
}

/** Two groups only merge when every pair of sub-scenes across them shares this much of its cast */
const MIN_CAST_OVERLAP = 0.33;

/**
 * Group sub-scenes with a similar cast into blocks of two or more scenes, each between
 * `minMinutes` and `maxMinutes` long. `subScenes` are in playing order.
 */
export function buildRehearsalBlocks(
  subScenes: SubScene[],
  { minMinutes, maxMinutes, castOf = (s) => s.charSet }: {
    minMinutes: number;
    maxMinutes: number;
    /** What to compare: characters, or the actors who play them */
    castOf?: (subScene: SubScene) => Set<string>;
  },
): RehearsalBlock[] {
  const casts = subScenes.map(castOf);
  const overlap = casts.map((a) => casts.map((b) => jaccard(a, b)));
  const clusters = subScenes.map((_, i) => [i]);

  while (clusters.length > 1) {
    let best = -1, first = -1, second = -1;
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const similarity = Math.min(...clusters[i].flatMap((a) => clusters[j].map((b) => overlap[a][b])));
        if (similarity > best) { best = similarity; first = i; second = j; }
      }
    }
    if (best < MIN_CAST_OVERLAP) break;
    clusters[first].push(...clusters[second]);
    clusters.splice(second, 1);
  }

  const blocks: RehearsalBlock[] = [];
  const countScenes = (items: SubScene[]) => new Set(items.map((s) => s.sceneId)).size;
  const addBlock = (items: SubScene[]) => {
    const totalMinutes = items.reduce((sum, s) => sum + s.minutes, 0);
    if (countScenes(items) >= 2 && totalMinutes >= minMinutes) blocks.push({ subScenes: items, totalMinutes });
  };
  for (const cluster of clusters) {
    let current: SubScene[] = [];
    let minutes = 0;
    for (const index of cluster.sort((a, b) => a - b)) {
      const next = subScenes[index];
      if (current.length > 0 && minutes + next.minutes > maxMinutes) {
        addBlock(current);
        current = [];
        minutes = 0;
      }
      current.push(next);
      minutes += next.minutes;
    }
    addBlock(current);
  }
  return blocks.sort((a, b) => countScenes(b.subScenes) - countScenes(a.subScenes));
}
