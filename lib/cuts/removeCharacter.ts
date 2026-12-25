import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import { fullyCutCharacters } from "./CastingUtils";
import { applyCuts, hasSameMembers, patch, reassignSpeech, removeInserted, restoreUnits, setDirectionCharacters, uncutUnits, updateInsertedSD, updateInsertion } from "./editCut";
import { groupsOf, isSomeOf, StageTracker } from "./onStage";
import { isResolvedSpeech, resolveScene, type ResolvedUnit } from "./sceneUnits";

type Removals = NonNullable<Cut["removals"]>;

/** The speakers of a speech, or whom a direction lists */
const peopleOf = (r: ResolvedUnit) => (isResolvedSpeech(r) ? r.speakers : r.characters);

/** Themselves, or "some of the Attendants": those are no character of their own in the cast list and go with the Attendants */
const isOf = (play: Play, id: string, characterId: string) =>
  id === characterId || (isSomeOf(id) && groupsOf(id).includes(characterId) && !play.castList.some((c) => c.id === id));

function setPeople(cut: Cut, units: ResolvedUnit["unit"][], { unit }: ResolvedUnit, people: string[]): Cut {
  const { id } = unit;
  const speech = cut.insertions?.[id];
  const direction = cut.insertedSDs?.[id];
  if (speech) return updateInsertion(cut, id, people[0], speech.lines);
  if (direction) return updateInsertedSD(cut, { ...direction, characters: people });
  if (unit.type === "stage") return setDirectionCharacters(cut, unit, people);
  const printed = unit.characterIds ?? [unit.characterId];
  return reassignSpeech(cut, units, id, [...printed.filter((p) => people.includes(p)), ...people.filter((p) => !printed.includes(p))]);
}

/**
 * Take a character out of a draft in one step: out of every speech and every list of a stage direction.
 * What only they say or do goes to the heir, or is cut. The words of a direction that names others too
 * stay as they are, because nobody but the director can reword "Enter Dogberry and his partner Verges".
 *
 * The heir is on stage whenever one of the two would have been, and comes on and leaves for both. When a
 * group is removed, those of its members who are still in the draft come on and leave by name.
 */
export function removeCharacter(play: Play, cut: Cut, characterId: string, heirId: string | null): Cut {
  let next = cut;
  const changes: Removals[string] = {};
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
      const from = peopleOf(r);
      const others = from.filter((other) => !isOne(other));
      const wasOn = [...stage.onStage].some(isOne);
      const { entered, left } = stage.step(r);
      const isOn = [...stage.onStage].some(isOne);
      const members = [...entered, ...left].filter((other) => !isOne(other) && !from.includes(other) && groupsOf(other).includes(characterId));

      let isHeirIn = from.some(isOne); // speaks it, or is part of a dance
      if (r.unit.type === "stage" && heirId !== null) {
        if (r.unit.stageType === "entrance") isHeirIn = !wasOn && isOn;
        if (r.unit.stageType === "exit") isHeirIn = wasOn && !isOn;
      }
      const to = [...others, ...members, ...(heirId !== null && isHeirIn ? [heirId] : [])];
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
  return { ...next, removals: { ...cut.removals, [characterId]: { ...cut.removals?.[characterId], ...changes } } };
}

/**
 * Put a character back where `removeCharacter` took them out, or else wherever the play has them. What has been
 * done since stays: other edits, and who else is no longer in the draft.
 */
export function bringBackCharacter(play: Play, cut: Cut, characterId: string): Cut {
  const goneBefore = fullyCutCharacters(play, cut);
  let next = cut.removals?.[characterId] ? undoRemoval(play, cut, characterId, cut.removals) : cut;
  if (fullyCutCharacters(play, next).has(characterId)) next = putInAsPrinted(play, next, characterId);

  // Others who are gone may stand in what came back, such as an exit of the two together
  const gone = fullyCutCharacters(play, next);
  for (const other of goneBefore) {
    if (!isOf(play, other, characterId) && (next.removals?.[other] || !gone.has(other))) next = removeCharacter(play, next, other, null);
  }
  return next;
}

function undoRemoval(play: Play, cut: Cut, characterId: string, removals: Removals): Cut {
  const { [characterId]: changes, ...later } = removals;
  let next = cut;
  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    const resolved = resolveScene(scene, cut, play.castList);
    const units = resolved.map((r) => r.unit);
    const toUncut: string[] = [];
    for (const r of resolved) {
      const { id } = r.unit;
      const change = changes[id];
      if (!change) continue;
      // Whoever came in their place may have been removed too, and somebody else came in place of them
      const standIns = new Set(change.to.filter((other) => !change.from.includes(other)));
      const isCutByRemoval = r.status === "cut" && Object.values(removals).some((changed) => changed[id]?.to.length === 0);
      for (const standIn of standIns) {
        const theirs = later[standIn]?.[id];
        if (!theirs) continue;
        theirs.to.filter((other) => !theirs.from.includes(other)).forEach((other) => standIns.add(other));
        later[standIn] = patch(later[standIn], { [id]: undefined }) ?? {};
      }
      const others = peopleOf(r).filter((other) => !standIns.has(other));
      const people = [...new Set([...others, ...change.from.filter((other) => !change.to.includes(other))])];
      next = setPeople(next, units, r, hasSameMembers(people, change.from) ? change.from : people); // in the same order
      if (isCutByRemoval) toUncut.push(id);
    }
    next = uncutUnits(next, units, toUncut);
  }
  return { ...next, removals: Object.keys(later).length > 0 ? later : undefined };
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
