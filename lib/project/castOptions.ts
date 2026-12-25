import type { Actor, ActorAssignment, CastOption, Project } from "@/types/project";
import { defaultColors, generateId } from "./projectUtils";

/**
 * How the cast and the saved options fit together.
 *
 * The cast (`project.assignments`) is what the production uses. The chosen option
 * (`activeCastOptionId`) is its saved copy, so changes on the Casting page go to both.
 * Auditions work on a draft of a saved option. A draft reaches its option with Update Option,
 * and the cast only with Choose; leaving drops it. After Update Option on the chosen option,
 * that option is ahead of the cast until it is chosen again, or until the two are the same.
 *
 * The must-double pairs belong to the cast too. They are saved with each draft of the script
 * (`Cut.characterLinks`), so whatever changes them changes them in every draft.
 */

type Links = Array<[string, string]>;

export function sameAssignments(a: ActorAssignment[], b: ActorAssignment[]): boolean {
  const actorOf = new Map(a.map((x) => [x.characterId, x.actorId]));
  return a.length === b.length && b.every((x) => actorOf.get(x.characterId) === x.actorId);
}

export function sameLinks(a: Links = [], b: Links = []): boolean {
  const keys = (links: Links) => links.map((pair) => pair.join()).sort().join("|");
  return keys(a) === keys(b);
}

/** A must-double pair as it is stored, whichever of the two comes first */
const pairOf = (charIdA: string, charIdB: string) => [charIdA, charIdB].sort() as Links[number];

export function isLinked(links: Links = [], charIdA: string, charIdB: string): boolean {
  return links.some((pair) => pair.join() === pairOf(charIdA, charIdB).join());
}

/** Link two characters, or take their link away. */
export function toggleLink(links: Links = [], charIdA: string, charIdB: string): Links {
  const pair = pairOf(charIdA, charIdB);
  return isLinked(links, charIdA, charIdB) ? links.filter((other) => other.join() !== pair.join()) : [...links, pair];
}

/**
 * The parts of actors who are still there: the same list when nobody is gone. Another tab can remove an
 * actor who has parts in a draft here.
 */
export function partsOf(actors: Actor[], assignments: ActorAssignment[]): ActorAssignment[] {
  const isThere = ({ actorId }: ActorAssignment) => actors.some((actor) => actor.id === actorId);
  return assignments.every(isThere) ? assignments : assignments.filter(isThere);
}

/** Take the parts of actors who are gone out of the cast and out of every option. */
export function dropPartsOfGone(project: Project): Project {
  const known = <T extends { assignments: ActorAssignment[] }>(from: T): T =>
    ({ ...from, assignments: partsOf(project.actors, from.assignments) });
  return { ...known(project), castOptions: project.castOptions?.map(known) };
}

/** The option the cast was chosen from, or null when the cast is not saved as an option. */
export function chosenOption(project: Project): CastOption | null {
  const options = project.castOptions ?? [];
  const active = options.find((o) => o.id === project.activeCastOptionId);
  if (active?.aheadOfCast) return active;
  // Older versions let the active option go stale, or never marked one: go by what it holds
  const holdsCast = (o: CastOption) => sameAssignments(o.assignments, project.assignments);
  return active && holdsCast(active) ? active : options.find(holdsCast) ?? null;
}

/** The option that every change to the cast goes to as well. One whose parts are ahead of the cast keeps them. */
export function followingOption(project: Project): CastOption | null {
  const chosen = chosenOption(project);
  return chosen && sameAssignments(chosen.assignments, project.assignments) ? chosen : null;
}

/** Whether two options hold the same. One without pairs of its own has those of the cut. */
export function sameOption(a: CastOption, b: CastOption, cutLinks?: Links): boolean {
  return sameAssignments(a.assignments, b.assignments) && a.desiredActorCount === b.desiredActorCount
    && sameLinks(a.characterLinks ?? cutLinks, b.characterLinks ?? cutLinks);
}

/**
 * Version 1 kept a copy of the must-double pairs in the option the cast came from, and left it as it was
 * when pairs were added to the cast. The option gets those too, or choosing it again would remove them.
 */
export function addCastPairsToChosen(project: Project): Project {
  const chosen = chosenOption(project);
  if (!chosen?.characterLinks) return project;
  const castLinks = (project.cuts.find((c) => c.id === project.activeCutId) ?? project.cuts[0]).characterLinks ?? [];
  const all = [...chosen.characterLinks, ...castLinks.filter(([a, b]) => !isLinked(chosen.characterLinks, a, b))];
  const characterLinks = sameLinks(all, castLinks) ? undefined : all;
  return { ...project, castOptions: project.castOptions!.map((o) => (o === chosen ? { ...o, characterLinks } : o)) };
}

/** The number that the next option gets */
export const nextOrder = (options: CastOption[]) => Math.max(0, ...options.map((o) => o.order)) + 1;

export function addCastOption(project: Project, option: Omit<CastOption, "order" | "createdAt">): Project {
  const options = project.castOptions ?? [];
  return { ...project, castOptions: [...options, { ...option, order: nextOrder(options), createdAt: new Date().toISOString() }] };
}

/** Before the pairs of the cuts change: the options that use them get a copy of their own, except `changing`. */
export function keepPairs(project: Project, cutLinks: Links = [], changing?: CastOption | null): Project {
  return {
    ...project,
    castOptions: project.castOptions?.map((o) => (o === changing || o.characterLinks ? o : { ...o, characterLinks: cutLinks })),
  };
}

/** Mark an option as the one the cast is, or none when the cast is no longer any of them. */
export function markChosen(project: Project, optionId: string | undefined): Project {
  return {
    ...project,
    activeCastOptionId: optionId,
    castOptions: project.castOptions?.map((o) => (o.aheadOfCast ? { ...o, aheadOfCast: undefined } : o)),
  };
}

/** Change a saved option. The chosen one is then ahead of the cast, unless the two are still the same. */
export function updateCastOption(project: Project, optionId: string, changes: Partial<CastOption>, cutLinks?: Links): Project {
  const isChosen = optionId === project.activeCastOptionId;
  return checkAhead(dropPartsOfGone({
    ...project,
    castOptions: project.castOptions?.map((o) => (o.id === optionId ? { ...o, ...changes, aheadOfCast: isChosen || undefined } : o)),
  }), cutLinks);
}

/** After a change to the cast or to the option ahead of it: when both are the same, the option is no longer ahead. */
export function checkAhead(project: Project, cutLinks?: Links): Project {
  const isSame = (o: CastOption) =>
    sameAssignments(o.assignments, project.assignments) && (!o.characterLinks || sameLinks(o.characterLinks, cutLinks));
  return {
    ...project,
    castOptions: project.castOptions?.map((o) =>
      o.aheadOfCast && isSame(o) ? { ...o, aheadOfCast: undefined, characterLinks: undefined } : o),
  };
}

/** Save the cast as an option of its own, and mark it as chosen. */
export function addCastAsOption(project: Project, optionId = generateId()): Project {
  const name = project.castOptions?.length ? "Working cast" : "Default";
  return markChosen(addCastOption(project, { id: optionId, name, assignments: project.assignments }), optionId);
}

/** Change the cast. The chosen option follows, unless it is ahead: then the cast is no longer that option. */
export function setCast(project: Project, assignments: ActorAssignment[], actors: Actor[] = project.actors): Project {
  if (sameAssignments(assignments, project.assignments)) return { ...project, actors };
  const following = followingOption(project);
  if (!following) return { ...markChosen(project, undefined), actors, assignments };
  return {
    ...project,
    actors,
    assignments,
    activeCastOptionId: following.id,
    castOptions: project.castOptions!.map((o) => (o === following ? { ...o, assignments } : o)),
  };
}

/**
 * A cast with these parts given out anew. Everyone else keeps their actor, because the cast is for all drafts and
 * a suggestion only has the characters of the open one. But whoever is not in it goes with the other of a must-double pair.
 */
export function recast(
  assignments: ActorAssignment[], parts: ActorAssignment[], links: Array<[string, string]> = [], inDraft = new Set<string>()
): ActorAssignment[] {
  const actorOf = new Map(parts.map((a) => [a.characterId, a.actorId]));
  const pairs = links.flatMap(([a, b]) => [[a, b], [b, a]]);
  const mayFollow = (charId: string) => !actorOf.has(charId) && !inDraft.has(charId) && assignments.some((a) => a.characterId === charId);
  // This also visits those it adds, because a pair can lead on to another one
  for (const [charId, actorId] of actorOf) {
    for (const [one, other] of pairs) if (one === charId && mayFollow(other)) actorOf.set(other, actorId);
  }
  return [
    ...assignments.filter((a) => !actorOf.has(a.characterId)),
    ...[...actorOf].map(([characterId, actorId]) => ({ characterId, actorId })),
  ];
}

/** Put a new cast in place of the old one, as a new option. The old cast stays as an option too. The same cast adds none. */
export function replaceCast(project: Project, assignments: ActorAssignment[], actors: Actor[], name: string): Project {
  if (project.assignments.length === 0 || sameAssignments(assignments, project.assignments)) return setCast(project, assignments, actors);
  const id = generateId();
  return {
    ...markChosen(addCastOption(followingOption(project) ? project : addCastAsOption(project), { id, name, assignments }), id),
    actors,
    assignments,
  };
}

/** More actors, named "Actor 05" and so on after the ones there are, never using a name twice. */
export function newActors(count: number, existing: Actor[]): Actor[] {
  const all = [...existing];
  const digits = Math.max(2, String(existing.length + count).length);
  for (let n = existing.length + 1; all.length < existing.length + count; n++) {
    const name = `Actor ${String(n).padStart(digits, "0")}`;
    if (all.some((a) => a.name === name)) continue;
    const color = defaultColors.find((c) => !all.some((a) => a.color === c)) ?? defaultColors[all.length % defaultColors.length];
    all.push({ id: generateId(), name, color });
  }
  return all.slice(existing.length);
}
