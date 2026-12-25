import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import { fullyCutCharacters } from "./CastingUtils";
import { applyCuts, hasSameMembers, reassignSpeech, removeInserted, restoreUnits, setDirectionCharacters, uncutUnits, updateInsertedSD, updateInsertion } from "./editCut";
import { groupsOf, isSomeOf, StageTracker } from "./onStage";
import { isResolvedSpeech, resolveScene, savedStatus, type ResolvedUnit } from "./sceneUnits";

type Removal = NonNullable<Cut["removals"]>[number];

/** For a removal that is made again */
interface Again {
  /** What the director gave the character after the removal: it is left alone */
  isGivenSince: (r: ResolvedUnit) => boolean;
  /** What the removal changed the first time, if those who stand in come on and leave as they did then */
  changes?: Removal["changes"];
}

/** The speakers of a speech, or whom a direction lists */
const peopleOf = (r: ResolvedUnit) => (isResolvedSpeech(r) ? r.speakers : r.characters);

/** Themselves, or "some of the Attendants": those are no character of their own in the cast list and go with the Attendants */
const isOf = (play: Play, id: string, characterId: string) =>
  id === characterId || (isSomeOf(id) && groupsOf(id).includes(characterId) && !play.castList.some((c) => c.id === id));

function setPeople(cut: Cut, units: ResolvedUnit["unit"][], { unit }: ResolvedUnit, people: string[]): Cut {
  const { id } = unit;
  const speech = cut.insertions?.[id];
  const direction = cut.insertedSDs?.[id];
  if (speech) return people.length > 0 ? updateInsertion(cut, id, people[0], speech.lines) : cut;
  if (direction) return updateInsertedSD(cut, { ...direction, characters: people });
  if (unit.type === "stage") return setDirectionCharacters(cut, unit, people);
  const printed = unit.characterIds ?? [unit.characterId];
  return reassignSpeech(cut, units, id, hasSameMembers(people, printed) ? printed : people);
}

/**
 * Take a character out of a draft in one step: out of every speech and every list of a stage direction.
 * What only they say or do goes to the heir, or is cut. The words of a direction that names others too
 * stay as they are, because nobody but the director can reword "Enter Dogberry and his compartner Verges".
 *
 * The heir is on stage whenever one of the two would have been, and comes on and leaves for both. When a
 * group is removed, those of its members who are still in the draft come on and leave by name.
 */
export function removeCharacter(play: Play, cut: Cut, characterId: string, heirId: string | null, again?: Again): Cut {
  let next = cut;
  const changes: Removal["changes"] = {};
  const isOne = (id: string) => id === heirId || isOf(play, id, characterId);

  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    const resolved = resolveScene(scene, cut, play.castList);
    let units = resolved.map((r) => r.unit);
    const toCut: string[] = [];
    const toDelete: string[] = [];
    const stage = new StageTracker(resolved);

    for (const r of resolved) {
      const { id } = r.unit;
      if (r.status === "cut") continue;
      if (again?.isGivenSince(r)) {
        stage.step(r);
        continue;
      }
      const from = peopleOf(r);
      const wasOn = [...stage.onStage].some(isOne);
      const { entered, left } = stage.step(r);
      const isOn = [...stage.onStage].some(isOne);
      const isInIt = from.some(isOne); // speaks it, or is part of a dance

      let standIns: string[];
      const then = again?.changes?.[id];
      if (r.unit.type === "stage" && then) {
        standIns = then.to.filter((other) => other === heirId || !then.from.includes(other));
      } else {
        let isHeirIn = isInIt;
        if (r.unit.type === "stage" && !again?.changes) {
          if (r.unit.stageType === "entrance") isHeirIn = !wasOn && isOn;
          else if (r.unit.stageType === "exit") isHeirIn = wasOn && !isOn;
        }
        const members = again?.changes && !isInIt ? [] : [...entered, ...left].filter((other) => !isOne(other) && groupsOf(other).includes(characterId));
        standIns = [...members, ...(heirId !== null && isHeirIn ? [heirId] : [])];
      }
      const to = [...new Set([...from.filter((other) => !isOne(other) || standIns.includes(other)), ...standIns])];
      const isLeftOver = from.length === 0 && r.unit.type === "stage" && r.unit.characters.some(isOne); // the director took them out
      if (!isLeftOver && to.length === from.length && to.every((other) => from.includes(other))) continue;

      if (to.length > 0) next = setPeople(next, units, r, to);
      else if (next.insertions?.[id]) toDelete.push(id);
      else toCut.push(id);
      if (!toDelete.includes(id)) changes[id] = { from, to };
    }

    next = applyCuts(next, units, toCut);
    for (const id of toDelete) {
      next = removeInserted(next, units, id);
      units = units.filter((unit) => unit.id !== id);
    }
  }
  if (next === cut) return cut;
  return { ...next, removals: [...next.removals ?? [], { characterId, heirId, changes }] };
}

/** Whether they were removed and something of it still shows, although they have come back in part. */
export function isPartlyRemoved(play: Play, cut: Cut, characterId: string): boolean {
  const changes = cut.removals?.flatMap((removal) => (removal.characterId === characterId ? [removal.changes] : [])) ?? [];
  return changes.length > 0 && play.acts.flatMap((act) => act.scenes).some((scene) => resolveScene(scene, cut, play.castList).some((r) => (
    changes.some((of) => of[r.unit.id]?.from.includes(characterId)) && (r.status === "cut" || !peopleOf(r).includes(characterId))
  )));
}

/**
 * Put a character back where `removeCharacter` took them out, or else wherever the play has them. What has been
 * done since stays: other edits, and who else is no longer in the draft.
 */
export function bringBackCharacter(play: Play, cut: Cut, characterId: string): Cut {
  const goneBefore = fullyCutCharacters(play, cut);
  let next = withoutRemoval(play, cut, characterId);
  if (fullyCutCharacters(play, next).has(characterId)) next = putInAsPrinted(play, next, characterId);

  // Others who are gone may stand in what came back, such as an exit of the two together
  const gone = fullyCutCharacters(play, next);
  for (const other of goneBefore) {
    if (isOf(play, other, characterId) || gone.has(other)) continue;
    const { removals } = next;
    next = removeCharacter(play, next, other, null);
    if (!removals?.some((removal) => removal.characterId === other)) next = { ...next, removals }; // they were cut by hand
  }
  return next;
}

/**
 * The draft as if nobody had removed this character. Who stands in for whom depends on all the removals before,
 * so those since are taken back too, and made again. What the director changed meanwhile stays changed.
 */
function withoutRemoval(play: Play, cut: Cut, characterId: string): Cut {
  const first = cut.removals?.findIndex((removal) => removal.characterId === characterId) ?? -1;
  if (first === -1) return cut;
  const removals = cut.removals!.slice(first);
  const now: Removal["changes"] = {};
  const cutByHand = new Set<string>();
  const peopleNow = new Map<string, string[]>();

  /** Whom a unit had after the removal with this number, as far as is known: at the next one that changed it, or now */
  const peopleAfter = (i: number, id: string) => removals.slice(i + 1).find((later) => later.changes[id])?.changes[id].from ?? peopleNow.get(id);

  let next = editUnits(play, { ...cut, removals: first > 0 ? cut.removals!.slice(0, first) : undefined }, (r) => {
    const { id } = r.unit;
    if (r.status !== "cut") peopleNow.set(id, peopleOf(r));
    const steps = removals.flatMap(({ changes }) => changes[id] ?? []);
    if (steps.length === 0) return null;
    const isCut = savedStatus(cut, id) === "cut";
    const isCutByRemoval = steps.at(-1)!.to.length === 0;
    if (isCut && !isCutByRemoval) cutByHand.add(id);
    now[id] = { from: isCut && isCutByRemoval ? [] : peopleOf(r), to: [] };
    return { people: steps[0].from, status: "kept" };
  });

  /** As the removals left each unit. Where one of them, or the draft now, has it otherwise, that was the director. */
  const left = new Map<string, string[]>();
  /** Where the heirs of these come on and leave may depend on the removal that is taken back. All others do so where they did. */
  const involved: string[] = [];
  for (const [i, { characterId: other, heirId, changes }] of [...removals, { characterId, heirId: null, changes: now }].entries()) {
    next = editUnits(play, next, (r) => {
      const { id: unitId } = r.unit;
      const before = left.get(unitId);
      let after = changes[unitId]?.from;
      if (!after && before?.includes(other)) {
        // This removal did not find them there any more, so the director had taken them out before
        const since = peopleAfter(i, unitId);
        if (since && !since.includes(other)) left.set(unitId, after = since);
      }
      if (!before || !after || hasSameMembers(before, after)) return null;
      // A speech that nobody has any more who had it then was given to somebody, or brought back for them
      const isGiven = isResolvedSpeech(r) && !before.some((id) => after.includes(id));
      const kept = isGiven ? [] : peopleOf(r).filter((id) => after.includes(id) || !before.includes(id));
      return { people: [...new Set([...kept, ...after.filter((id) => isGiven || !before.includes(id))])], status: "kept" };
    });
    const pair = heirId === null ? [other] : [other, heirId];
    const isInvolved = other === characterId || pair.some((a) => involved.some((b) => a === b || groupsOf(a).includes(b) || groupsOf(b).includes(a)));
    if (isInvolved) involved.push(...pair);
    if (other !== characterId) next = removeCharacter(play, next, other, heirId, {
      isGivenSince: ({ unit: { id } }) => !changes[id] && !!peopleAfter(i, id)?.includes(other),
      changes: isInvolved ? undefined : changes,
    });
    for (const [id, { to }] of Object.entries(changes)) left.set(id, to);
  }
  return editUnits(play, next, (r) => (cutByHand.has(r.unit.id) ? { people: peopleOf(r), status: "cut" } : null));
}

/** Give units of the script to other people, and cut or keep them. `edit` gives null for what stays as it is. */
function editUnits(play: Play, cut: Cut, edit: (r: ResolvedUnit) => { people: string[]; status: "cut" | "kept" } | null): Cut {
  let next = cut;
  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    const resolved = resolveScene(scene, cut, play.castList);
    const units = resolved.map((r) => r.unit);
    const changed: Record<"cut" | "kept", string[]> = { cut: [], kept: [] };
    for (const r of resolved) {
      const wanted = edit(r);
      if (!wanted) continue;
      next = setPeople(next, units, r, wanted.people);
      if (savedStatus(cut, r.unit.id) !== wanted.status) changed[wanted.status].push(r.unit.id);
    }
    next = applyCuts(uncutUnits(next, units, changed.kept), units, changed.cut);
  }
  return next;
}

/**
 * For someone the director cut by hand: their own speeches come back whole, and they are listed again wherever the
 * play lists them. What was cut and also had others in it comes back with this character alone.
 */
function putInAsPrinted(play: Play, cut: Cut, characterId: string): Cut {
  let next = cut;
  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    const resolved = resolveScene(scene, cut, play.castList);
    const units = resolved.map((r) => r.unit);
    const toRestore: string[] = [];
    for (const r of resolved) {
      const now = peopleOf(r);
      const printed = r.isInsertion ? [] : isResolvedSpeech(r) ? r.originalSpeakers : r.unit.characters;
      const own = printed.filter((id) => isOf(play, id, characterId));
      const isTheirs = now.join() === characterId || (isResolvedSpeech(r) && printed.join() === characterId);
      if (own.length === 0 && !(isTheirs && r.status === "cut")) continue;
      // A direction inside a speech was only cut with the speech
      const isAlone = isTheirs || (r.status === "cut" && !(r.unit.type === "stage" && r.unit.inlineSpeechId));
      next = setPeople(next, units, r, isAlone ? (own.length > 0 ? own : [characterId]) : [...new Set([...now, ...own])]);
      if (r.status === "cut") toRestore.push(r.unit.id);
    }
    next = restoreUnits(next, units, toRestore);
  }
  return next;
}
