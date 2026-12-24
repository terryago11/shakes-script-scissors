import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import { characterNames, namedInText } from "./directionText";
import { wholeSpeechId } from "./expandUtils";
import { countOf } from "@/lib/ui/textUtils";
import { buildSceneView } from "./scriptView";

export interface DirectionPlace {
  id: string;
  actTitle: string;
  sceneTitle: string;
  text: string;
}

/** One character's part in a draft. A speech that directions or splits divide counts once. */
export interface CharacterPart {
  /** Speeches the play has for them */
  printed: number;
  /** Speeches they still have, their own and those given to them */
  speeches: number;
  /** How many of these they say together with others */
  shared: number;
  /** How many of these the director added */
  added: number;
  /** What became of the speeches that are no longer theirs */
  cut: number;
  given: Map<string, number>;
  /** Speeches they were taken out of, which the others in it still say */
  leftToOthers: number;
  /** Kept stage directions that list them */
  directions: DirectionPlace[];
  /** Kept stage directions, notes beside a name included, that do not list them but name them in their words */
  namedOnly: DirectionPlace[];
}

export const NO_PART: CharacterPart = {
  printed: 0, speeches: 0, shared: 0, added: 0, cut: 0, given: new Map(), leftToOthers: 0, directions: [], namedOnly: [],
};

/** What the cut leaves each character to do, by character id. */
export function characterParts(play: Play, cut: Cut): Map<string, CharacterPart> {
  const result = new Map<string, CharacterPart>();
  const of = (charId: string) => {
    if (!result.has(charId)) result.set(charId, { ...NO_PART, given: new Map(), directions: [], namedOnly: [] });
    return result.get(charId)!;
  };
  const names = characterNames(play, cut.characterAliases);

  for (const act of play.acts) {
    for (const scene of act.scenes) {
      const speaking = new Set(scene.units.flatMap((unit) => (unit.type === "speech" ? [unit.characterId] : [])));
      /** By speech: who has it in the play, and who still says some of it */
      const speeches = new Map<string, { printed: Set<string>; left: Set<string>; isAdded: boolean }>();
      const placeOf = (id: string, text: string): DirectionPlace => ({ id, actTitle: act.title, sceneTitle: scene.title, text });
      /** Of several with one name, those who speak in the scene or are `printed` in this direction can be meant. */
      const addNamed = (place: DirectionPlace, words: string, listed: string[], printed: string[] = []) => {
        for (const id of namedInText(words, names, (one) => speaking.has(one) || printed.includes(one))) {
          if (!listed.includes(id)) of(id).namedOnly.push(place);
        }
      };

      for (const item of buildSceneView(scene, cut, play.castList)) {
        if (item.type === "divider") continue;
        const { resolved } = item;
        if (item.type === "speech") {
          const { originalSpeakers, speakers, isInsertion } = item.resolved;
          const key = wholeSpeechId(item.id);
          const speech = speeches.get(key) ?? { printed: new Set(), left: new Set(), isAdded: isInsertion };
          speeches.set(key, speech);
          if (!isInsertion) originalSpeakers.forEach((id) => speech.printed.add(id));
          if (resolved.status === "cut") continue;
          speakers.forEach((id) => speech.left.add(id));
          if (item.deliveryNote) addNamed(placeOf(item.id, `${item.speaker} ${item.deliveryNote}`), item.deliveryNote, speakers);
        } else if (resolved.status === "kept") {
          const { characters } = item.resolved;
          const place = placeOf(item.id, item.text.trim());
          for (const id of characters) of(id).directions.push(place);
          addNamed(place, item.text, characters, item.resolved.unit.characters);
        }
      }

      for (const { printed, left, isAdded } of speeches.values()) {
        for (const id of left) {
          const part = of(id);
          part.speeches++;
          if (left.size > 1) part.shared++;
          if (isAdded) part.added++;
        }
        const newSpeakers = [...left].filter((id) => !printed.has(id));
        for (const id of printed) {
          const part = of(id);
          part.printed++;
          if (left.has(id)) continue;
          if (left.size === 0) part.cut++;
          else if (newSpeakers.length === 0) part.leftToOthers++;
          else newSpeakers.forEach((other) => part.given.set(other, (part.given.get(other) ?? 0) + 1));
        }
      }
    }
  }
  return result;
}

/** What became of the speeches they lost, for people: "12 speeches cut", "6 given to Dogberry". */
export function whatBecameOf(part: CharacterPart, nameOf: (characterId: string) => string): string[] {
  const speeches = (count: number) => (count === part.printed && count > 1 ? `all ${count} speeches` : countOf(count, "speech", "speeches"));
  return [
    ...(part.cut > 0 ? [`${speeches(part.cut)} cut`] : []),
    ...[...part.given].sort((a, b) => b[1] - a[1]).map(([id, count]) => `${speeches(count)} given to ${nameOf(id)}`),
    ...(part.leftToOthers > 0 ? [`${speeches(part.leftToOthers)} left to the others in ${part.leftToOthers === 1 ? "it" : "them"}`] : []),
  ];
}
