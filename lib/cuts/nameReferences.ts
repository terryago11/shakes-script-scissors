// Pronouns and collective words used in SDs to refer to characters
const SINGULAR = new Set(["he", "she", "his", "her", "him", "it", "its"]);
const SD_PRONOUNS = new Set([...SINGULAR, "they", "them", "their", "all", "both", "others", "some"]);
// Words to ignore when building name stems
const SD_STOP_WORDS = new Set([
  "the", "and", "for", "of", "in", "a", "an", "to", "from", "with", "by",
  "at", "as", "on", "but", "not", "or", "so", "if", "up", "out", "are",
  "is", "was", "were", "be", "do", "does", "did", "into", "no",
  "two", "three", "four", "five", "six", "this", "that", "then",
  "after", "before", "enter", "exit", "exeunt", "aside",
]);

/** A stage direction and where it stands */
export interface DirectionPlace {
  text: string;
  /** How many characters it names */
  named: number;
  actTitle: string;
  sceneTitle: string;
  approxLine: number;
}

export interface NameReference {
  token: string;
  locations: DirectionPlace[];
}

/**
 * The words that stand for a character in the stage directions that list them in who=, for the Integrity tab.
 * "Her" in a direction with several people can be any of them, so it counts only where one is named.
 * "They" counts everywhere, because many characters are groups: "They exit" is said of the Soldiers.
 */
export function nameReferences(
  charId: string,
  castName: string | null,
  idNorm: string,
  speakerTagSet: Set<string> | undefined,
  sdEntries: DirectionPlace[],
): NameReference[] {
  const nameStems = new Set<string>();

  const addWords = (name: string, filterPossessives = false) => {
    // Detect possessor words ("Gravedigger" in "Gravedigger's companion") so we
    // don't end up matching the other character's name in SD texts.
    const excluded = new Set<string>();
    if (filterPossessives) {
      // (?!\w) handles both "Gravedigger's" and "Laertes'" (trailing apostrophe, no s)
      const possRe = /(\w+)['\u2019]s?(?!\w)/gi;
      let m;
      while ((m = possRe.exec(name)) !== null) excluded.add(m[1].toLowerCase());
    }
    name
      .toLowerCase()
      .split(/[\s\u2019''',.\-()]+/)
      .forEach((w) => {
        const clean = w.replace(/[^a-z]/g, "");
        if (
          clean.length > 1 &&
          !SD_STOP_WORDS.has(clean) &&
          !SD_PRONOUNS.has(clean) &&
          !excluded.has(clean)
        ) {
          nameStems.add(clean);
        }
      });
  };

  // ID first segment: "#ATTENDANTS.2_Ham" → "ATTENDANTS"; "#PlayerKing_Ham" → "PlayerKing"
  const idStem = charId.replace(/^#/, "").split(/[._]/)[0];
  // Qualified IDs like SOLDIERS.FORTINBRAS use another character's name as a qualifier.
  // Skip idNorm ("Fortinbras' Soldier") for those; rely on the first segment only.
  const hasQualifier = charId.replace(/^#/, "").split("_")[0].includes(".");

  if (castName) {
    // castName is authoritative; filter possessives to avoid matching other chars
    addWords(castName, true);
  } else if (!hasQualifier) {
    // No cast entry, simple ID → idNorm gives useful camelCase splits ("Player King")
    addWords(idNorm);
  }
  addWords(idStem);
  if (speakerTagSet) for (const tag of speakerTagSet) addWords(tag);

  // Walk SD entries collecting per-token location lists
  const nameTokenMap = new Map<string, { display: string; locs: DirectionPlace[] }>();
  const pronounTokenMap = new Map<string, DirectionPlace[]>();
  let isPerhapsMeant = false;

  for (const entry of sdEntries) {
    const seenName = new Set<string>();
    const seenPronoun = new Set<string>();
    for (const word of entry.text.split(/\W+/).filter(Boolean)) {
      const lower = word.toLowerCase();
      const display = word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      if (nameStems.has(lower)) {
        if (!nameTokenMap.has(lower)) nameTokenMap.set(lower, { display, locs: [] });
        if (!seenName.has(lower)) { nameTokenMap.get(lower)!.locs.push(entry); seenName.add(lower); }
      } else if (SINGULAR.has(lower) && entry.named > 1) {
        isPerhapsMeant = true;
      } else if (SD_PRONOUNS.has(lower)) {
        if (!pronounTokenMap.has(display)) pronounTokenMap.set(display, []);
        if (!seenPronoun.has(display)) { pronounTokenMap.get(display)!.push(entry); seenPronoun.add(display); }
      }
    }
  }

  // Fallback for SD-only characters: grab the first meaningful word from any SD.
  // Skip this for cast-listed characters — their SDs may never name them directly
  // (e.g. "Gravedigger's companion" SDs say "Enter the Gravediggers"), and grabbing
  // another character's name from the prose would be misleading. The same goes for
  // directions with a "his" that may be this character's or somebody else's.
  if (!castName && !isPerhapsMeant && nameTokenMap.size === 0 && pronounTokenMap.size === 0) {
    outer: for (const entry of sdEntries) {
      for (const word of entry.text.split(/\W+/).filter(Boolean)) {
        const lower = word.toLowerCase();
        if (!SD_STOP_WORDS.has(lower) && lower.length > 1) {
          const display = word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
          nameTokenMap.set(lower, { display, locs: [entry] });
          break outer;
        }
      }
    }
  }

  return [
    ...[...nameTokenMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => ({ token: v.display, locations: v.locs })),
    ...[...pronounTokenMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([t, locs]) => ({ token: t, locations: locs })),
  ];
}
