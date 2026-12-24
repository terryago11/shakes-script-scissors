import type { Play, Scene } from "@/types/play";
import type { InsertedSD } from "@/types/insertedsd";
import { wordsIn } from "@/lib/import/alignWords";

/** What a stage direction does, going by its words: "Enter Brutus", "Re-enter Ghost", "They exit", "Exeunt" */
export function stageTypeInText(text: string): NonNullable<InsertedSD["stageType"]> {
  // Not "begins to exit" or "blocks the exit"
  const verb = /(?<!\b(?:to|an|the|his|her|their) )\b(?:re-?)?(enter|exit|exeunt)s?\b/i.exec(text)?.[1].toLowerCase();
  if (!verb) return "business";
  return verb === "enter" ? "entrance" : "exit";
}

/** Who may be meant by a name, as lower-case words: "brutus" and "marcus brutus" are both Marcus Brutus */
export type CharacterNames = Map<string, Set<string>>;

const asKey = (name: string) => wordsIn(name).map((word) => word.text).join(" ");

/** All that the play and this cut call its characters: in the cast list, and above their speeches. */
export function characterNames(play: Play, aliases: Record<string, string> = {}): CharacterNames {
  const names: CharacterNames = new Map();
  const add = (name: string, id: string) => names.set(asKey(name), (names.get(asKey(name)) ?? new Set()).add(id));
  for (const { id, name } of play.castList) add(name, id);
  for (const [id, name] of Object.entries(aliases)) add(name, id);
  for (const unit of play.acts.flatMap((act) => act.scenes).flatMap((scene) => scene.units)) {
    if (unit.type === "speech" && !unit.characterIds) add(unit.speakerTag, unit.characterId);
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
      const ids = [...(names.get(words.slice(start, end).join(" ")) ?? [])];
      if (ids.length === 0) continue;
      const meant = ids.length === 1 ? ids : ids.filter(canMean);
      if (meant.length === 1 && words[end] !== "s") found.add(meant[0]); // not "Siward's son"
      start = end - 1;
      break;
    }
  }
  return [...found];
}
