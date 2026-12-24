import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import { characterParts } from "./characterPart";
import { applyCuts, reassignSpeech, removeInserted, restoreUnits, setDirectionCharacters, updateInsertedSD, updateInsertion } from "./editCut";
import { StageTracker } from "./onStage";
import { isResolvedSpeech, resolveScene } from "./sceneUnits";

/**
 * Take a character out of a draft in one step: out of every speech and every list of a stage direction.
 * What only they say or do goes to the heir, or is cut. The words of a direction that names others too
 * stay as they are, because nobody but the director can reword "Enter Dogberry and his partner Verges".
 *
 * The heir comes on and leaves in their place, except where the heir is on stage already.
 */
export function removeCharacter(play: Play, cut: Cut, characterId: string, heirId: string | null): Cut {
  let next = cut;
  const without = (ids: string[]) => ids.filter((id) => id !== characterId);
  const withHeir = (ids: string[]) =>
    heirId === null ? without(ids) : [...new Set(ids.map((id) => (id === characterId ? heirId : id)))];

  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    const resolved = resolveScene(scene, cut, play.castList);
    let units = resolved.map((r) => r.unit);
    const toCut: string[] = [];
    const toDelete: string[] = [];
    const stage = new StageTracker(resolved);
    /** The heir is on stage only because the character would be */
    let isStandIn = heirId !== null && stage.onStage.has(characterId) && !stage.onStage.has(heirId);

    for (const r of resolved) {
      const { id } = r.unit;
      if (r.status === "cut") continue;
      if (isResolvedSpeech(r)) {
        if (!r.speakers.includes(characterId)) continue;
        const speakers = withHeir(r.speakers);
        const added = next.insertions?.[id];
        if (added) {
          if (speakers.length > 0) next = updateInsertion(next, id, speakers[0], added.lines);
          else toDelete.push(id);
        } else if (speakers.length > 0) next = reassignSpeech(next, units, id, speakers);
        else toCut.push(id);
        continue;
      }

      const { stageType } = r.unit;
      const isHeirOn = isStandIn || (heirId !== null && stage.onStage.has(heirId));
      const { entered, left } = stage.step(r);
      if (heirId !== null && r.characters.includes(heirId)) isStandIn = false; // from here on it is the heir's own part
      const isNamed = r.characters.includes(characterId);
      // A Citizen also comes on and leaves with "the Citizens"
      if (!isNamed && !entered.includes(characterId) && !left.includes(characterId)) continue;

      const isHeirToo = stageType === "entrance" ? !isHeirOn : stageType === "exit" ? isStandIn : true;
      if (stageType === "entrance") isStandIn ||= heirId !== null && isHeirToo && !r.characters.includes(heirId);
      if (stageType === "exit") isStandIn = false;
      const characters = [...new Set([...without(r.characters), ...(heirId !== null && isHeirToo ? [heirId] : [])])];
      const added = next.insertedSDs?.[id];
      if (characters.length === 0) toCut.push(id);
      else next = added ? updateInsertedSD(next, { ...added, characters }) : setDirectionCharacters(next, r.unit, characters);
    }

    next = applyCuts(next, units, toCut);
    for (const id of toDelete) {
      next = removeInserted(next, units, id);
      units = units.filter((unit) => unit.id !== id);
    }
  }
  return next;
}

/**
 * Give a character back what the play has for them: the speeches that were cut or given to others, and their
 * place in the stage directions, where whoever got their speeches stood in for them. Speeches given to them
 * that were cut come back too.
 */
export function bringBackCharacter(play: Play, cut: Cut, characterId: string): Cut {
  let next = cut;
  const heirs = new Set(characterParts(play, cut).get(characterId)?.given.keys());
  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    const resolved = resolveScene(scene, cut, play.castList);
    const units = resolved.map((r) => r.unit);
    const toRestore: string[] = [];
    const stage = new StageTracker(resolved, "original");
    for (const r of resolved) {
      const { id } = r.unit;
      if (isResolvedSpeech(r)) {
        const isTheirs = r.speakers.includes(characterId);
        if (!isTheirs && !r.originalSpeakers.includes(characterId)) continue;
        if (r.status === "cut") toRestore.push(id);
        if (!isTheirs) next = reassignSpeech(next, units, id, null);
        continue;
      }
      const { entered, left } = stage.step(r);
      const { characters: printed } = r.unit;
      const isNamed = printed.includes(characterId) && !r.isInsertion;
      if (!isNamed && !entered.includes(characterId) && !left.includes(characterId)) continue;
      if (isNamed && cut.cutMap[id] === "cut") toRestore.push(id);
      const added = r.characters.filter((other) => !printed.includes(other));
      // An heir who shared every speech with them already got none, but took their place here
      const isInTheirPlace = isNamed && !r.characters.includes(characterId) && added.length === 1;
      const others = r.characters.filter((other) => other !== characterId && !(added.includes(other) && (heirs.has(other) || isInTheirPlace)));
      next = setDirectionCharacters(next, r.unit, isNamed || r.characters.includes(characterId) ? [...others, characterId] : others);
    }
    next = restoreUnits(next, units, toRestore);
  }
  return next;
}
