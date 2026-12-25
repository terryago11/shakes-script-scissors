import type { Play, Scene } from "@/types/play";
import type { InsertedSD } from "@/types/insertedsd";
import { characterIdToName } from "@/lib/folger/TeiParser";
import { wordsIn } from "@/lib/import/alignWords";

/** What a stage direction does, going by its words: "Enter Brutus", "Re-enter Ghost", "They exit", "Exeunt" */
export function stageTypeInText(text: string): NonNullable<InsertedSD["stageType"]> {
  // Not "begins to exit" or "blocks the exit"
  const verb = /(?<!\b(?:to|an|the|his|her|their) )\b(?:re-?)?(enter|exit|exeunt)s?\b/i.exec(text)?.[1].toLowerCase();
  if (!verb) return "business";
  return verb === "enter" ? "entrance" : "exit";
}

/**
 * Who may be meant by a name, as lower-case words: "brutus" and "marcus brutus" are both Marcus Brutus. `true`: it is
 * what the play or the director calls them. `false`: it only stands above their speeches, as "KING" can for several.
 */
export type CharacterNames = Map<string, Map<string, boolean>>;

const asKey = (name: string) => wordsIn(name).map((word) => word.text).join(" ");

/** Stand above some speeches, but are nobody's name in a direction */
const NOT_A_NAME = new Set(["all", "both", "one", "other", "others", "another", "man"]);

const TITLES = new Set(["king", "queen", "prince", "princess", "duke", "duchess", "earl", "count", "countess", "lord", "lady", "master", "mistress"]);

/** All that the play and this cut call its characters: in the cast list, in the directions, and above their speeches. */
export function characterNames(play: Play, aliases: Record<string, string> = {}): CharacterNames {
  const names: CharacterNames = new Map();
  const add = (name: string, id: string, isTheirName: boolean) => {
    const owners = names.get(asKey(name)) ?? new Map<string, boolean>();
    names.set(asKey(name), owners.set(id, isTheirName || owners.get(id) === true));
  };
  const castNames = new Map(play.castList.map((c) => [c.id, asKey(c.name).split(" ")]));
  for (const { id, name } of play.castList) add(name, id, true);
  for (const [id, name] of Object.entries(aliases)) add(name, id, true);
  for (const unit of play.acts.flatMap((act) => act.scenes).flatMap((scene) => scene.units)) {
    if (unit.type === "speech") {
      const heading = asKey(unit.speakerTag);
      if (unit.characterIds || NOT_A_NAME.has(heading)) continue;
      const ownName = castNames.get(unit.characterId);
      // "EXETER" is the Duke of Exeter anywhere, "KING" the King of France only where he speaks
      add(heading, unit.characterId, !TITLES.has(heading) && heading.split(" ").every((word) => ownName?.includes(word)));
    } else {
      // The Headsman never speaks and is not in the cast list. "ATTENDANTS" in an id is no name.
      for (const id of unit.characters) if (!castNames.has(id) && /[a-z]\w*_[^_]*$/.test(id)) add(characterIdToName(id, play.castList), id, true);
    }
  }
  return names;
}

/** The characters that a new direction names. A name that several have means the one who speaks in the scene. */
export function charactersInText(text: string, names: CharacterNames, scene: Scene): string[] {
  if (/\b(but|except|remains?)\b/i.test(text)) return []; // "Exeunt all but Brutus"
  const speaking = new Set(scene.units.flatMap((unit) => (unit.type === "speech" ? [unit.characterId] : [])));
  return namedInText(text, names, (id) => speaking.has(id));
}

/** The characters whose names stand in a text. `canMean`: which of those who share a name can be meant. */
export function namedInText(text: string, names: CharacterNames, canMean: (id: string) => boolean): string[] {
  const words = wordsIn(text).map((word) => word.text);
  const found = new Set<string>();
  for (let start = 0; start < words.length; start++) {
    // The longest name first: "Lady Macbeth" is not Macbeth
    for (let end = words.length; end > start; end--) {
      const owners = names.get(words.slice(start, end).join(" "));
      if (!owners) continue;
      const [[first, isTheirName], ...others] = owners;
      const meant = isTheirName && others.length === 0 ? [first] : [...owners.keys()].filter(canMean);
      if (meant.length === 1 && !isSomebodyElse(words, start, end, names, owners.get(meant[0])!)) found.add(meant[0]);
      start = end - 1;
      break;
    }
  }
  return [...found];
}

function isSomebodyElse(words: string[], start: number, end: number, names: CharacterNames, isTheirName: boolean): boolean {
  const before = words[start - 1];
  const asAt = before === "the" ? start - 2 : start - 1;
  const beforeAs = words[asAt - 1];
  // "[as Balthazar]", "Tranio as Lucentio", but not "As Casca strikes, the others rise"
  const isRole = words[asAt] === "as" && (beforeAs === undefined
    ? end === words.length || words[end] === "to"
    : names.has(beforeAs) || beforeAs === "disguised" || beforeAs === "speaking");
  return isRole
    || words[end] === "s" // "Siward's son"
    || (words[end] === "of" && !isTheirName) // "the King of England" is not the King of France
    || (before === "sir" && names.has(words[end])); // "Sir John Falstaff" is not the servant John
}
