import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import { sceneLabel } from "./QuickChangeEngine";
import { buildSceneView } from "./scriptView";

interface FoundProp {
  /** The keyword it is listed under (lowercase, singular): "sceptre" for "scepter" */
  prop: string;
  /** The word in the text */
  word: string;
  /** Up to five words on either side of it, with "…" where the direction or line goes on */
  before: string;
  after: string;
}

export interface PropReference extends FoundProp {
  source: "sd" | "speech";
  /** High = action verb on same line; low = demonstrative context only. Undefined for SD refs. */
  confidence?: "high" | "low";
  characterName?: string;
  /** "Act 1, scene 2" */
  place: string;
  /** The number the script shows beside the line, or beside the last line before a direction */
  approxLine: number;
}

const PROP_KEYWORDS = [
  "sword", "swords",
  "dagger", "daggers",
  "knife", "knives",
  "torch", "torches",
  "candle", "candles",
  "taper", "tapers",
  "letter", "letters",
  "scroll", "scrolls",
  "paper", "papers",
  "ring", "rings",
  "crown", "crowns",
  "cup", "cups",
  "goblet", "goblets",
  "poison", "vial", "vials",
  "staff", "staves",
  "sceptre", "scepter",
  "wand",
  "handkerchief", "handkerchiefs",
  "glove", "gloves",
  "flower", "flowers",
  "herb", "herbs",
  "garland", "garlands",
  "book", "books",
  "lantern", "lanterns",
  "flag", "flags",
  "banner", "banners",
  "skull",
  "head",
  "body",
  "coffin",
  "bed",
  "throne",
  "bow", "bows",
  "arrow", "arrows",
  "spear", "spears",
  "axe", "axes",
  "shield", "shields",
  "key", "keys",
  "casket", "caskets",
  "purse",
  "coin", "coins",
  "wine",
  "food",
  "table",
];

// Deduplicate and build a single regex
const uniqueKeywords = [...new Set(PROP_KEYWORDS)];
const propPattern = new RegExp(
  `\\b(${uniqueKeywords.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`,
  "gi"
);

// Normalise a matched keyword to its singular canonical form for grouping
function canonicalize(word: string): string {
  if (word === "knives") return "knife";
  if (word === "staves") return "staff";
  if (word === "scepter") return "sceptre";
  // -es ending: try stem, then stem + e (e.g. torches→torch, axes→axe, gloves→glove)
  if (word.endsWith("es")) {
    const stem = word.slice(0, -2);
    if (uniqueKeywords.includes(stem)) return stem;
    if (uniqueKeywords.includes(stem + "e")) return stem + "e";
  }
  // -s ending: try stem (e.g. swords→sword, books→book)
  if (word.endsWith("s")) {
    const stem = word.slice(0, -1);
    if (uniqueKeywords.includes(stem)) return stem;
  }
  return word;
}

// Words excluded from speech scanning: body parts + large set pieces (SD-only props)
const SPEECH_EXCLUDED = new Set(["head", "body", "bed", "throne", "table", "coffin", "bow"]);

// Action verbs that imply a prop is physically present
const actionVerbPattern =
  /\b(give|gave|given|take|took|taken|draw|drew|drawn|hold|held|show|shows|showed|shown|read|reads|drink|drank|drunk|bring|brought|fetch|hand|handed|wear|wore|worn|bear|bore|borne|carry|carried|use|used|put|place|placed|set|lay|laid|throw|threw|thrown|strike|struck|stricken|stab|stabbed|sheathe|sheathed|open|opened|seal|sealed|light|lit|lights|cut|cuts|burn|burns|burned|burnt|seize|seized|seizes|raise|raised|drop|drops|dropped|thrust|thrusts|thrust)\b/i;

// Demonstrative/possessive immediately before the prop keyword (within 3 words)
function hasDemonstrativeContext(line: string, matchIndex: number): boolean {
  // Look at up to 30 chars before the match for demonstrative/possessive
  const before = line.slice(Math.max(0, matchIndex - 30), matchIndex);
  return /\b(this|the|thy|my|your|his|her|our|their|yon|yond)\s+\w*\s*$/i.test(before);
}

/** The words around the part of a text from `start` to `end` */
function wordsAround(text: string, start: number, end: number): Pick<FoundProp, "before" | "after"> {
  const [left, right] = [text.slice(0, start).trimStart(), text.slice(end).trimEnd()];
  const [before] = /(\S+\s+){0,5}\S*$/.exec(left)!;
  const [after] = /^\S*(\s+\S+){0,5}/.exec(right)!;
  return { before: before === left ? before : `…${before}`, after: after === right ? after : `${after}…` };
}

/** The props a text names, each where it first does, leaving out places that `accept` turns down. */
function findProps(text: string, accept: (prop: string, index: number) => boolean = () => true): FoundProp[] {
  return [...text.matchAll(propPattern)]
    .map(({ 0: word, index }) => ({ prop: canonicalize(word.toLowerCase()), word, index }))
    .filter(({ prop, index }) => accept(prop, index))
    .filter(({ prop }, i, found) => found.findIndex((other) => other.prop === prop) === i)
    .map(({ prop, word, index }) => ({ prop, word, ...wordsAround(text, index, index + word.length) }));
}

/** Props named in what is left of the play after the cut. */
export function scanProps(play: Play, cut: Cut): PropReference[] {
  const results: PropReference[] = [];

  for (const act of play.acts) {
    for (const scene of act.scenes) {
      const place = sceneLabel(act, scene);
      let approxLine = 0;

      for (const item of buildSceneView(scene, cut, play.castList)) {
        if (item.type === "speech") {
          for (const { text, originalNumber } of item.lines) {
            approxLine = originalNumber ?? approxLine;
            // Only include if there's a physical-use signal on the same line
            const hasVerb = actionVerbPattern.test(text);
            const props = findProps(text, (prop, index) =>
              !SPEECH_EXCLUDED.has(prop) && (hasVerb || hasDemonstrativeContext(text, index)));
            for (const found of props) {
              results.push({
                ...found, source: "speech", confidence: hasVerb ? "high" : "low",
                characterName: item.speaker, place, approxLine,
              });
            }
          }
        } else if (item.type === "stage" && item.resolved.status === "kept") {
          for (const found of findProps(item.text)) {
            results.push({ ...found, source: "sd", place, approxLine });
          }
        }
      }
    }
  }

  return results;
}
