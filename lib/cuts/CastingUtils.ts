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
   * How many actors to use in all. With fewer than it takes, parts are doubled anyway, so that they
   * share little time on stage; with more, the actors with most parts give some up.
   */
  desiredActorCount?: number;
  /** Who already has an actor (character → actor). They stay with that actor. */
  alreadyCast?: Record<string, string>;
}

export interface SuggestResult {
  /** The parts of each new actor, most lines first */
  groups: string[][];
  /** The parts that go to actors who are already cast */
  joins: Array<{ charId: string; actorId: string }>;
  /** Everyone doubled in this suggestion although they meet, or may meet, worst first */
  conflicts: Array<{ charA: string; charB: string; limit: DoublingLimit }>;
  /** The smallest number of actors, in all, that was found to avoid the limits */
  fewestActors: number;
}

/** Characters who go to one actor whatever happens */
interface Part {
  charIds: string[];
  lines: number;
  /** Their actor, when they are already cast */
  actorId?: string;
}

const linesOf = (group: Part[]) => group.reduce((sum, part) => sum + part.lines, 0);
const charsOf = (group: Part[]) => group.flatMap((part) => part.charIds);
const isCast = (group: Part[]) => group.some((part) => part.actorId);

/** How many times a search looks for the actors who are free for a part before it gives up */
const MAX_LOOKS = 10_000;

/**
 * Share the parts out among at most `mostActors`, or null when no way was found. Next is always
 * the part that can go to the fewest of the actors so far. It goes to one of them or to a new
 * actor. When nobody can take a part, step back to the last one that is in its way and try another
 * actor for that one.
 */
function shareOut(parts: Part[], mostActors: number, clash: (a: Part, b: Part) => boolean): Part[][] | null {
  const clashes = new Map(parts.map((part) => [part, new Set(parts.filter((other) => other !== part && clash(part, other)))]));
  let groups: Part[][] = [];
  const openTo = (part: Part) => groups.filter((group) => !group.some((other) => clashes.get(part)!.has(other)));

  // A part that clashes with fewer others than there are actors always finds a place, so it can
  // wait until those others have theirs. That leaves few parts to search with.
  const hard = parts.filter((part) => !part.actorId);
  const easy: Part[] = [];
  const isEasy = (part: Part) => [...clashes.get(part)!].filter((other) => !easy.includes(other)).length < mostActors;
  for (let next = hard.find(isEasy); next; next = hard.find(isEasy)) {
    hard.splice(hard.indexOf(next), 1);
    easy.unshift(next);
  }

  let looks = 0;
  /**
   * Returns null when all have a place, and otherwise the parts that are in the way. After too
   * many looks it returns none, so that every step before gives up too.
   */
  const place = (waiting: Part[], order: (a: Part[], b: Part[]) => number): Set<Part> | null => {
    if (waiting.length === 0) return null;
    looks += waiting.length;
    if (looks > MAX_LOOKS) return new Set();
    const [{ part, open }] = waiting
      .map((part) => ({ part, open: openTo(part) }))
      .sort((a, b) => a.open.length - b.open.length || clashes.get(b.part)!.size - clashes.get(a.part)!.size);
    const others = waiting.filter((other) => other !== part);
    const inTheWay = new Set(groups.flat().filter((other) => clashes.get(part)!.has(other)));
    open.sort(order);
    if (groups.length < mostActors) open.push([]);
    for (const group of open) {
      const isNew = group.length === 0;
      if (isNew) groups.push(group);
      group.push(part);
      const blocking = place(others, order);
      if (!blocking) return null;
      group.pop();
      if (isNew) groups.pop();
      if (!blocking.has(part)) return blocking; // another actor for this part would not help
      blocking.forEach((other) => other !== part && inTheWay.add(other));
    }
    return inTheWay;
  };

  // The actor with the fewest lines first gives the better cast, but now and then only the other order finds one
  for (const order of [(a: Part[], b: Part[]) => linesOf(a) - linesOf(b), () => 0]) {
    looks = 0;
    groups = parts.filter((part) => part.actorId).map((part) => [part]);
    if (groups.length > mostActors) return null;
    if (!place(hard, order)) {
      for (const part of easy) {
        const [group] = openTo(part).sort(order);
        if (group) group.push(part);
        else groups.push([part]);
      }
      return groups;
    }
    if (looks <= MAX_LOOKS) return null; // everything was tried
  }
  return null;
}

/**
 * Who could play whom, with as few actors as it finds. This is graph colouring: `shareOut` tries
 * one actor fewer each time, until it finds no way. `chars` is everyone in the cast, also those in
 * `alreadyCast`.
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

  const together = new Map(chars.map(({ id }) => [id, new Set([id])]));
  const actorOf = (charIds: Iterable<string>) => [...charIds].map((id) => alreadyCast[id]).find(Boolean);
  const link = (a: string, b: string) => {
    const [groupA, groupB] = [together.get(a), together.get(b)];
    if (!groupA || !groupB) return;
    const [actorA, actorB] = [actorOf(groupA), actorOf(groupB)];
    if (actorA && actorB && actorA !== actorB) return; // cast apart, and that stays as it is
    const group = new Set([...groupA, ...groupB]);
    for (const charId of group) together.set(charId, group);
  };
  const partsNow = () => [...new Set(together.values())].map((group): Part => ({
    charIds: [...group],
    lines: [...group].reduce((sum, id) => sum + (lineCounts[id] ?? 0), 0),
    actorId: actorOf(group),
  }));

  const firstPart: Record<string, string> = {};
  for (const { id } of chars) if (alreadyCast[id]) link((firstPart[alreadyCast[id]] ??= id), id);
  for (const [a, b] of links) link(a, b);
  const separateNames = partsNow();
  // The source lists some characters more than once under one name, such as a messenger in two
  // acts. They go to one actor too, but only where that breaks no limit and costs no extra actor.
  chars.forEach(({ id, name }, i) => {
    const twin = chars.slice(0, i).find((other) =>
      other.name === name && limitsBetween(together.get(other.id)!, together.get(id)!).length === 0);
    if (twin) link(twin.id, id);
  });
  const parts = partsNow();

  const clash = (a: Part, b: Part) => limitsBetween(a.charIds, b.charIds).length > 0;
  let groups = shareOut(parts, Infinity, clash)!;
  for (;;) {
    const fewer = shareOut(parts, groups.length - 1, clash) ?? shareOut(separateNames, groups.length - 1, clash);
    if (!fewer) break;
    groups = fewer;
  }
  const fewestActors = groups.length;

  const target = desiredActorCount ?? fewestActors;
  /** What it costs when these share an actor: their minutes together and, where that is equal, the number of limits */
  const costOf = (a: Part[], b: Part[]) =>
    limitsBetween(charsOf(a), charsOf(b)).reduce((sum, limit) => sum + limit.minutes + 1e-6, 0);
  while (groups.length > target) {
    const pairs = groups.flatMap((a, i) => groups.slice(i + 1).flatMap((b) => (
      isCast(a) && isCast(b) ? [] : [{ a, b, cost: costOf(a, b) }]
    )));
    if (pairs.length === 0) break; // only actors who are already cast are left
    const { a, b } = pairs.reduce((best, pair) => (pair.cost < best.cost ? pair : best));
    a.push(...b);
    groups.splice(groups.indexOf(b), 1);
  }
  // That joined whole groups. Now move one part at a time to another actor, for as long as that costs less.
  for (;;) {
    let best: { part: Part; from: Part[]; to: Part[]; saved: number } | undefined;
    for (const from of groups) {
      for (const part of from) {
        if (part.actorId || from.length === 1) continue; // they stay, or the actor would have nothing to play
        const cost = costOf([part], from.filter((other) => other !== part));
        for (const to of groups) {
          const saved = to === from ? 0 : cost - costOf([part], to);
          if (saved > (best?.saved ?? 1e-9)) best = { part, from, to, saved };
        }
      }
    }
    if (!best) break;
    best.from.splice(best.from.indexOf(best.part), 1);
    best.to.push(best.part);
  }
  // What an actor plays already comes first, and stays with them
  const byLines = (a: Part, b: Part) => Number(Boolean(b.actorId)) - Number(Boolean(a.actorId)) || b.lines - a.lines;
  const splitUp = () => {
    while (groups.length < target) {
      const [busiest] = groups.filter((group) => group.length > 1)
        .sort((a, b) => charsOf(b).length - charsOf(a).length || linesOf(b) - linesOf(a));
      if (!busiest) break; // everyone has one part
      groups.push(busiest.sort(byLines).splice(1, 1)); // their second largest part
    }
  };
  splitUp();
  if (groups.length < target) {
    // Enough actors for one each, so characters with the same name go to different ones too
    groups = groups.map((group) => separateNames.filter((part) => charsOf(group).includes(part.charIds[0])));
    splitUp();
  }
  groups.sort((a, b) => linesOf(b) - linesOf(a));
  groups.forEach((group) => group.sort(byLines));

  const conflicts = groups.map(charsOf).flatMap((charIds) =>
    charIds.flatMap((charA, i) => charIds.slice(i + 1).flatMap((charB) => {
      const limit = limits.get(charA)?.get(charB);
      const isNew = !alreadyCast[charA] || !alreadyCast[charB];
      return limit && limit.reason !== "quickChange" && isNew ? [{ charA, charB, limit }] : [];
    })));
  conflicts.sort((a, b) => b.limit.minutes - a.limit.minutes);

  return {
    groups: groups.filter((group) => !isCast(group)).map(charsOf),
    joins: groups.flatMap((group) => {
      const actorId = actorOf(charsOf(group));
      return actorId ? charsOf(group).filter((id) => !alreadyCast[id]).map((charId) => ({ charId, actorId })) : [];
    }),
    conflicts,
    fewestActors,
  };
}

/** Whether a character has a card on the Casting page: something to say, in the play or in this cut */
export const hasLines = (lines: { original: number; afterCut: number }) => lines.original > 0 || lines.afterCut > 0;

/** Who needs no actor in this cut: whoever is no longer in it, or is marked for removal */
export function needNoActor(play: Play, cut: Cut): Set<string> {
  return new Set([...fullyCutCharacters(play, cut), ...(cut.markedForRemoval ?? [])]);
}

/** Who needs an actor in this cut: everyone else with something to say */
export function charactersToCast(play: Play, cut: Cut, lines: Record<string, { original: number; afterCut: number }>): Set<string> {
  const leftOut = needNoActor(play, cut);
  return new Set(play.castList.filter((c) => hasLines(lines[c.id]) && !leftOut.has(c.id)).map((c) => c.id));
}

/**
 * Characters who are no longer in the draft: the play has a speech, entrance or exit for them, and the cut has none
 * left, not even one given to them. Every page and export that leaves characters out asks here.
 */
export function fullyCutCharacters(play: Play, cut: Cut): Set<string> {
  const gone = new Set<string>();
  const left = new Set<string>();
  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    for (const resolved of resolveScene(scene, cut, play.castList)) {
      const isSpeech = isResolvedSpeech(resolved);
      if (!isSpeech && resolved.unit.stageType !== "entrance" && resolved.unit.stageType !== "exit") continue;
      if (!resolved.isInsertion) (isSpeech ? resolved.originalSpeakers : resolved.unit.characters).forEach((id) => gone.add(id));
      if (resolved.status === "kept") (isSpeech ? resolved.speakers : resolved.characters).forEach((id) => left.add(id));
    }
  }
  left.forEach((id) => gone.delete(id));
  return gone;
}
