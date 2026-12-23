import type { Play } from "@/types/play";
import type { Cut, ProjectSettings } from "@/types/project";
import { DEFAULT_WPM, speakersOffStage, stageMovements, StageTracker } from "./onStage";
import { DEFAULT_THRESHOLD_MINUTES } from "./QuickChangeEngine";
import { isResolvedSpeech, resolveScene } from "./sceneUnits";
import { computePairwiseSharedMinutes, getSharedMinutes } from "./StageTimeEngine";

/** Why two characters should not share an actor */
export interface DoublingLimit {
  /**
   * together: they are on stage at the same time.
   * unplaced: both speak in a scene where one of them speaks from off stage, so the text does
   * not say whether they meet.
   * quickChange: too little time to change from one into the other.
   */
  reason: "together" | "unplaced" | "quickChange";
  /** For "unplaced": the scenes where both speak */
  sceneIds: string[];
  /** How bad it is to double them anyway: minutes on stage together, or speaking in those scenes */
  minutes: number;
}

/** Symmetric: `get(a)?.get(b)` and `get(b)?.get(a)` are the same limit */
export type DoublingLimits = Map<string, Map<string, DoublingLimit>>;

export function computeDoublingLimits(play: Play, cut: Cut, settings?: ProjectSettings): DoublingLimits {
  const limits: DoublingLimits = new Map();
  const set = (a: string, b: string, limit: DoublingLimit) => {
    for (const [from, to] of [[a, b], [b, a]]) {
      if (!limits.has(from)) limits.set(from, new Map());
      limits.get(from)!.set(to, limit);
    }
  };

  // From the weakest reason to the strongest, which is the one to report
  for (const [a, b] of quickChangePairs(play, cut, settings)) {
    set(a, b, { reason: "quickChange", sceneIds: [], minutes: 0 });
  }

  const wpm = settings?.wordsPerMinute ?? DEFAULT_WPM;
  const offStage = speakersOffStage(play, cut);
  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    const unplaced = offStage.get(scene.id);
    if (!unplaced) continue;
    const spoken = new Map<string, number>();
    for (const resolved of resolveScene(scene, cut, play.castList)) {
      if (!isResolvedSpeech(resolved) || resolved.status === "cut") continue;
      for (const charId of resolved.speakers) {
        if (charId) spoken.set(charId, (spoken.get(charId) ?? 0) + resolved.keptWords / wpm);
      }
    }
    const speakers = [...spoken.keys()];
    speakers.forEach((a, i) => {
      for (const b of speakers.slice(i + 1)) {
        if (!unplaced.has(a) && !unplaced.has(b)) continue;
        const before = limits.get(a)?.get(b);
        const known = before?.reason === "unplaced" ? before : { sceneIds: [], minutes: 0 };
        set(a, b, {
          reason: "unplaced",
          sceneIds: [...known.sceneIds, scene.id],
          minutes: known.minutes + spoken.get(a)! + spoken.get(b)!,
        });
      }
    });
  }

  const shared = computePairwiseSharedMinutes(play, cut, settings);
  for (const [a, others] of simultaneousPairs(play, cut)) {
    for (const b of others) set(a, b, { reason: "together", sceneIds: [], minutes: getSharedMinutes(shared, a, b) });
  }
  return limits;
}

/** Pairs where one character enters less than the quick-change threshold after the other exits. */
function quickChangePairs(play: Play, cut: Cut, settings?: ProjectSettings): Array<[string, string]> {
  const threshold = settings?.quickChangeThresholdMinutes ?? DEFAULT_THRESHOLD_MINUTES;
  const lastExit = new Map<string, number>();
  const pairs: Array<[string, string]> = [];

  for (const move of stageMovements(play, cut, settings)) {
    if (move.type === "exit") {
      lastExit.set(move.charId, move.at);
      continue;
    }
    for (const [exited, at] of lastExit) {
      if (exited !== move.charId && move.at - at < threshold) pairs.push([exited, move.charId]);
    }
  }
  return pairs;
}

/** For each character, who is on stage with them. */
function simultaneousPairs(play: Play, cut: Cut): Map<string, Set<string>> {
  const together = new Map<string, Set<string>>();
  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    const units = resolveScene(scene, cut, play.castList);
    const stage = new StageTracker(units);
    const meet = (arrivals: Iterable<string>) => {
      for (const charId of arrivals) {
        if (!together.has(charId)) together.set(charId, new Set());
        for (const other of stage.onStage) if (other !== charId) together.get(charId)!.add(other);
      }
    };
    meet(stage.onStage);
    for (const resolved of units) meet(stage.step(resolved).entered);
  }
  return together;
}

export interface SuggestOptions {
  /** Lines per character in the cut, to share the work out evenly */
  lineCounts?: Record<string, number>;
  /** Characters who must share an actor, whatever the limits say */
  links?: Array<[string, string]>;
  /**
   * How many new actors to use. Below the minimum, the parts that share least time are doubled
   * anyway; above it, the actors with most parts give some up.
   */
  desiredActorCount?: number;
  /** Who already has an actor (character → actor), when suggesting only for the rest */
  alreadyCast?: Record<string, string>;
}

export interface SuggestResult {
  /** The parts of each new actor, most lines first */
  groups: string[][];
  /** Characters who must share an actor with someone already cast */
  joins: Array<{ charId: string; actorId: string }>;
  /** Everyone doubled in this suggestion although they meet, or may meet, worst first */
  conflicts: Array<{ charA: string; charB: string; limit: DoublingLimit }>;
  /** The number of new actors needed to avoid all limits */
  naturalMinimum: number;
}

/** Characters who go to one actor whatever happens */
interface Part {
  charIds: string[];
  lines: number;
}

/** How many placements to try when looking for a cast with one actor fewer */
const MAX_PLACEMENTS = 1000;

/**
 * Graph colouring (DSATUR): the part that can go to the fewest of the actors so far is placed
 * next, with the actor who has the fewest lines among those it can be doubled with, or with a new
 * actor. While there may be a cast with one actor fewer, it is looked for by stepping back and
 * trying the other actors.
 */
export function suggestMinimumCast(
  chars: Array<{ id: string; name: string }>,
  limits: DoublingLimits,
  { lineCounts = {}, links = [], desiredActorCount, alreadyCast = {} }: SuggestOptions = {},
): SuggestResult {
  const limitsBetween = (a: Iterable<string>, b: Iterable<string>) =>
    [...a].flatMap((charA) => {
      const others = limits.get(charA);
      return others ? [...b].flatMap((charB) => others.get(charB) ?? []) : [];
    });

  const linked = new Map<string, Set<string>>();
  const groupOf = (charId: string) => linked.get(charId) ?? new Set([charId]);
  const link = (a: string, b: string) => {
    const group = new Set([...groupOf(a), ...groupOf(b)]);
    for (const charId of group) linked.set(charId, group);
  };
  const firstPart: Record<string, string> = {};
  for (const [charId, actorId] of Object.entries(alreadyCast)) link((firstPart[actorId] ??= charId), charId);
  for (const [a, b] of links) link(a, b);
  const mustDouble = new Map(linked);
  // The source lists some characters more than once under one name, such as a messenger in two
  // acts. They go to one actor too, but only where that breaks no limit and costs no extra actor.
  chars.forEach(({ id, name }, i) => {
    const twin = chars.slice(0, i).find((other) =>
      other.name === name && limitsBetween(groupOf(other.id), groupOf(id)).length === 0);
    if (twin) link(twin.id, id);
  });

  const partOf = (charIds: string[]): Part =>
    ({ charIds, lines: charIds.reduce((sum, id) => sum + (lineCounts[id] ?? 0), 0) });
  const parts: Part[] = [];
  const joins: SuggestResult["joins"] = [];
  for (const group of new Set(chars.map(({ id }) => linked.get(id) ?? id))) {
    const members = typeof group === "string" ? [group] : chars.map((c) => c.id).filter((id) => group.has(id));
    const castMember = typeof group === "string" ? undefined : [...group].find((id) => alreadyCast[id]);
    if (castMember) joins.push(...members.map((charId) => ({ charId, actorId: alreadyCast[castMember] })));
    else parts.push(partOf(members));
  }
  const byLines = (a: Part, b: Part) => b.lines - a.lines;
  const separateNames = parts.flatMap(({ charIds }) =>
    [...new Set(charIds.map((id) => mustDouble.get(id) ?? id))]
      .map((group) => partOf(typeof group === "string" ? [group] : charIds.filter((id) => group.has(id)))));

  const linesOf = (group: Part[]) => group.reduce((sum, part) => sum + part.lines, 0);
  const charsOf = (group: Part[]) => group.flatMap((part) => part.charIds);

  const shareOut = (parts: Part[], mostActors: number): Part[][] | null => {
    const clashes = new Map(parts.map((part) =>
      [part, new Set(parts.filter((other) => limitsBetween(part.charIds, other.charIds).length > 0))]));
    const groups: Part[][] = [];
    let placements = 0;
    const place = (waiting: Part[]): boolean => {
      if (waiting.length === 0) return true;
      if (placements++ > MAX_PLACEMENTS) return false;
      const [next] = waiting
        .map((part) => ({ part, open: groups.filter((group) => !group.some((other) => clashes.get(part)!.has(other))) }))
        .sort((a, b) => a.open.length - b.open.length || clashes.get(b.part)!.size - clashes.get(a.part)!.size);
      const rest = waiting.filter((part) => part !== next.part);
      const tryWith = (group: Part[]) => {
        group.push(next.part);
        if (place(rest)) return true;
        group.pop();
        return false;
      };
      if (next.open.sort((a, b) => linesOf(a) - linesOf(b)).some(tryWith)) return true;
      if (groups.length >= mostActors) return false;
      const newActor: Part[] = [];
      groups.push(newActor);
      if (tryWith(newActor)) return true;
      groups.pop();
      return false;
    };
    return place(parts) ? groups : null;
  };
  let groups = shareOut(parts, Infinity)!;
  while (groups.length > 1) {
    const fewer = shareOut(parts, groups.length - 1) ?? shareOut(separateNames, groups.length - 1);
    if (!fewer) break;
    groups = fewer;
  }
  const naturalMinimum = groups.length;

  const target = Math.max(1, desiredActorCount ?? naturalMinimum);
  while (groups.length > target) {
    let best = { i: 0, j: 1, minutes: Infinity, count: Infinity };
    groups.forEach((a, i) => groups.slice(i + 1).forEach((b, offset) => {
      const between = limitsBetween(charsOf(a), charsOf(b));
      const minutes = between.reduce((sum, limit) => sum + limit.minutes, 0);
      if (minutes < best.minutes || (minutes === best.minutes && between.length < best.count)) {
        best = { i, j: i + 1 + offset, minutes, count: between.length };
      }
    }));
    groups[best.i].push(...groups[best.j]);
    groups.splice(best.j, 1);
  }
  while (groups.length < target) {
    const [busiest] = [...groups].sort((a, b) => b.length - a.length || linesOf(b) - linesOf(a));
    if (!busiest || busiest.length < 2) break; // everyone has one part
    groups.push(busiest.sort(byLines).splice(1, 1)); // their second largest part
  }
  groups.sort((a, b) => linesOf(b) - linesOf(a));

  const conflicts: SuggestResult["conflicts"] = [];
  const result = groups.map((group) => charsOf(group.sort(byLines)));
  const addConflicts = (charIdsOfActor: string[], isNew: (charId: string) => boolean) => {
    charIdsOfActor.forEach((charA, i) => {
      for (const charB of charIdsOfActor.slice(i + 1)) {
        const limit = limits.get(charA)?.get(charB);
        if (!limit || limit.reason === "quickChange" || !(isNew(charA) || isNew(charB))) continue;
        conflicts.push({ charA, charB, limit });
      }
    });
  };
  result.forEach((group) => addConflicts(group, () => true));
  for (const actorId of new Set(joins.map((join) => join.actorId))) {
    const joined = joins.filter((join) => join.actorId === actorId).map((join) => join.charId);
    const had = Object.keys(alreadyCast).filter((charId) => alreadyCast[charId] === actorId);
    addConflicts([...had, ...joined], (charId) => joined.includes(charId));
  }
  conflicts.sort((a, b) => b.limit.minutes - a.limit.minutes);

  return { groups: result, joins, conflicts, naturalMinimum };
}

/**
 * Characters with nothing left to do in the cut: no words to say, their own or given to them,
 * and no entrance or exit. Every page and export that leaves characters out asks here.
 */
export function fullyCutCharacters(play: Play, cut: Cut, linesLeft: Record<string, { afterCut: number }>): Set<string> {
  const moved = new Set<string>();
  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    for (const resolved of resolveScene(scene, cut, play.castList)) {
      if (isResolvedSpeech(resolved) || resolved.status === "cut") continue;
      const { stageType } = resolved.unit;
      if (stageType === "entrance" || stageType === "exit") resolved.characters.forEach((id) => moved.add(id));
    }
  }
  return new Set(Object.keys(linesLeft).filter((id) => !moved.has(id) && linesLeft[id].afterCut === 0));
}
