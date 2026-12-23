/**
 * Turns the highlighting in a Word document into cuts.
 *
 * The document's words are paired with the play's words (alignWords.ts), and each highlighted
 * word cuts the word it is paired with. Speaker names and stage directions are paired too, so
 * that they are recognised and left alone. Highlighted text that has no place in the play is
 * reported to the user.
 */

import type { Line, Play, ScriptUnit } from "@/types/play";
import type { Cut } from "@/types/project";
import type { EditOp } from "@/types/edit";
import { applyCuts } from "@/lib/cuts/editCut";
import { expandScene } from "@/lib/cuts/expandUtils";
import { alignWords, findGaps, wordsIn, type Word } from "./alignWords";
import type { DocxParagraph } from "./DocxHighlightExtractor";

export interface WordImportResult {
  cuts: Pick<Cut, "cutMap" | "speechEdits">;
  /** Share of the document's words that are in the play, 0..1 */
  matchRate: number;
  speechesCut: number;
  /** Whole lines cut in speeches that are otherwise kept */
  linesCut: number;
  linesPartlyCut: number;
  /** Highlighted text that could not be placed in the play */
  unplaced: string[];
}

export interface WordImportError {
  code: "LOW_MATCH";
  matchRate: number;
}

const MIN_MATCH_RATE = 0.4;
/** "THE EARL OF GLOUCESTER" where the play has only "GLOUCESTER" */
const MAX_LABEL_WORDS = 5;

/** A line of the play, or the part of one before or after an inline direction. */
interface ScriptLine {
  speechId: string;
  /** The speech, or the part of it that the line is shown in */
  unitId: string;
  line: Line;
  /** For each character of the line, whether it is cut */
  cut: boolean[];
}

interface ScriptWord extends Word {
  /** Undefined for speaker names and stage directions, which cannot be cut from a document */
  line?: ScriptLine;
  /** Part of the speaker's name before a speech */
  isLabel?: boolean;
}

export function parseWordCuts(paragraphs: DocxParagraph[], play: Play): WordImportResult | WordImportError {
  const doc = readDocument(paragraphs);
  const script = readPlay(play);
  const alignment = alignWords(
    doc.words.map((w) => w.text),
    script.words.map((w) => w.text),
    script.words.map((w, i, all) => Boolean(w.isLabel && !all[i - 1]?.isLabel)),
    doc.words.map((w, i) => i === 0 || doc.text.slice(doc.words[i - 1].end, w.start).includes("\n"))
  );

  const matched = alignment.toPlay.filter((j) => j !== -1).length;
  const matchRate = doc.words.length > 0 ? matched / doc.words.length : 0;
  if (matchRate < MIN_MATCH_RATE) return { code: "LOW_MATCH", matchRate };

  const names = new Set(play.castList.map(({ name }) => name.toUpperCase()));
  // The name the app gives a speaker can have no word in common with the printed one, or none may be printed
  const isNames = (paragraph: string) => paragraph.replace(/♪|\[[^\]]*\]/g, "").split("&").every((name) => names.has(name.trim().toUpperCase()));
  const unplaced = transferHighlights(doc, script.words, alignment)
    .filter(({ paragraphs }) => !paragraphs.every(isNames))
    .map(({ text }) => text);
  return { matchRate, unplaced, ...collectCuts(script.units, script.lines) };
}

// ---------- Reading both texts ----------

interface DocumentWord extends Word {
  /** How many words come before it in its paragraph */
  position: number;
}

interface HighlightedText {
  text: string;
  /** For each character of the text */
  highlighted: boolean[];
  words: DocumentWord[];
}

function readDocument(paragraphs: DocxParagraph[]): HighlightedText {
  let text = "";
  const highlighted: boolean[] = [];
  const words: DocumentWord[] = [];
  for (const paragraph of paragraphs) {
    const start = text.length;
    for (const run of paragraph) {
      text += run.text;
      for (let i = 0; i < run.text.length; i++) highlighted.push(run.isHighlighted);
    }
    const paragraphText = text.slice(start);
    if (!isHeading(paragraphText)) {
      words.push(...wordsIn(paragraphText).map((w, position) => ({
        ...w, start: start + w.start, end: start + w.end, position,
      })));
    }
    text += "\n";
    highlighted.push(false);
  }
  return { text, highlighted, words };
}

const NUMBER = "(?:[ivxlc]+|\\d+|one|two|three|four|five|six|seven|eight|nine|ten)";
const HEADING = new RegExp(
  `^\\W*(?:(?:act|scene)\\W+${NUMBER}\\b|(?:prologue|epilogue|induction|chorus)\\W*(?:scene\\W+)?${NUMBER}?\\W*$)`, "i"
);

function isHeading(text: string): boolean {
  return HEADING.test(text) && text.trim().split(/\s+/).length <= 6;
}

const NOTHING_CUT: Cut = { id: "", name: "", createdAt: "", cutMap: {} };

function readPlay(play: Play) {
  const units: ScriptUnit[] = [];
  const lines: ScriptLine[] = [];
  const words: ScriptWord[] = [];
  for (const source of play.acts.flatMap((act) => act.scenes.flatMap((scene) => scene.units))) {
    if (source.type === "speech") {
      const label = `${source.speakerTag} ${source.deliveryNote ?? ""}`;
      words.push(...wordsIn(label).map((w) => ({ ...w, isLabel: true })));
    }
    for (const unit of expandScene([source], NOTHING_CUT, play.castList)) {
      units.push(unit);
      if (unit.type === "stage") {
        words.push(...wordsIn(unit.text));
        continue;
      }
      for (const line of unit.lines) {
        const scriptLine: ScriptLine = {
          speechId: source.id, unitId: unit.id, line, cut: Array(line.text.length).fill(false),
        };
        const lineWords = wordsIn(line.text).map((w) => ({ ...w, line: scriptLine }));
        if (lineWords.length > 0) lines.push(scriptLine);
        words.push(...lineWords);
      }
    }
  }
  return { units, lines, words };
}

// ---------- Carrying the highlighting over ----------

interface Unplaced {
  text: string;
  /** The whole paragraphs that `text` is in */
  paragraphs: string[];
}

/** Mark what is cut in the lines of the play. Returns the highlighted text that has no place there. */
function transferHighlights(
  doc: HighlightedText,
  play: ScriptWord[],
  alignment: ReturnType<typeof alignWords>
): Unplaced[] {
  const { toPlay, toDocument } = alignment;
  const highlightedWord = doc.words.map(
    ({ start, end }) => doc.highlighted.slice(start, end).filter(Boolean).length * 2 > end - start
  );
  const cutWord = (word: ScriptWord) => word.line?.cut.fill(true, word.start, word.end);

  play.forEach((word, j) => {
    const i = toDocument[j];
    if (i === -1 || !word.line) return;
    const { start, end } = doc.words[i];
    if (end - start !== word.end - word.start) {
      if (highlightedWord[i]) cutWord(word);
      return;
    }
    for (let k = 0; k < end - start; k++) word.line.cut[word.start + k] = doc.highlighted[start + k];
  });

  // Words that the document lacks or spells differently go with the words around them
  for (let start = 0; start < play.length; start++) {
    if (toDocument[start] !== -1) continue;
    let end = start;
    while (end < play.length && toDocument[end] === -1) end++;
    for (const word of play.slice(start, end)) {
      const neighbours = ([[start - 1, 1], [end, -1]] as const).filter(
        ([j]) => word.line && play[j]?.line?.unitId === word.line.unitId
      );
      const isHighlighted = neighbours.every(([j, towardsGap]) => {
        const beside = toDocument[j] + towardsGap;
        return highlightedWord[toDocument[j]] && (toPlay[beside] !== -1 || highlightedWord[beside]);
      });
      if (neighbours.length > 0 && isHighlighted) cutWord(word);
    }
    start = end;
  }

  const unplaced: Unplaced[] = [];
  for (const { start, end, near } of findGaps(alignment)) {
    const isHighlighted = highlightedWord.slice(start, end);
    if (!isHighlighted.includes(true)) continue;

    // Other words in the same place are another edition's text
    if (near.length === isHighlighted.length) {
      near.forEach((j, k) => isHighlighted[k] && cutWord(play[j]));
      continue;
    }
    const [shorter, longer] = [near.length, isHighlighted.length].sort((a, b) => a - b);
    if (!isHighlighted.includes(false) && longer <= 3 * shorter) {
      near.forEach((j) => cutWord(play[j]));
      continue;
    }
    // Extra words inside a passage that is cut from end to end: nothing was missed
    const isEnclosed = highlightedWord[start - 1] && highlightedWord[end];
    if (isEnclosed && near.every((j) => play[j].line?.cut[play[j].start] ?? true)) continue;

    for (let i = start; i < end; i++) {
      if (!highlightedWord[i]) continue;
      const first = i;
      while (i + 1 < end && highlightedWord[i + 1]) i++;
      let last = i;
      const next = toPlay[i + 1];
      const { position } = doc.words[i];
      if (position < MAX_LABEL_WORDS && (play[next]?.isLabel || play[next - 1]?.isLabel)) last -= position + 1;
      if (last < first) continue;
      const [from, to] = [doc.words[first].start, doc.words[last].end];
      unplaced.push({
        text: doc.text.slice(from, to).replace(/\s+/g, " "),
        paragraphs: doc.text.slice(doc.text.lastIndexOf("\n", from) + 1, doc.text.indexOf("\n", to)).split("\n").filter((p) => p.trim()),
      });
    }
  }
  return unplaced;
}

// ---------- Writing the cuts ----------

/** The parts of a line to cut, or "all". A cut word takes its punctuation and the space after it along. */
function cutRanges({ line: { text }, cut }: ScriptLine): "all" | Array<{ start: number; end: number }> {
  const letters = new Set(wordsIn(text).flatMap(({ start, end }) => Array.from({ length: end - start }, (_, k) => start + k)));
  // One character for each of the text: x cut, k kept, "." punctuation, or a space
  const marks = [...Array(text.length).keys()]
    .map((i) => (letters.has(i) ? (cut[i] ? "x" : "k") : /\s/.test(text[i]) ? " " : "."))
    .join("");
  if (!marks.includes("x")) return [];
  if (!marks.includes("k")) return "all";
  const fill = (match: string) => "x".repeat(match.length);
  const whole = marks
    .replace(/\S+/g, (chunk) => (chunk.includes("x") && !chunk.includes("k") ? fill(chunk) : chunk))
    .replace(/x[ .]+(?=x)/g, fill)
    .replace(/x +/g, fill);
  return [...whole.matchAll(/x+/g)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
}

function groupBy<T>(items: T[], key: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return [...groups.values()];
}

function collectCuts(units: ScriptUnit[], lines: ScriptLine[]) {
  const ranges = new Map(lines.map((line) => [line, cutRanges(line)]));
  const isCut = (line: ScriptLine) => ranges.get(line) === "all";

  const unitsCut: string[] = [];
  const ops: Array<{ unitId: string; op: EditOp }> = [];
  for (const unitLines of groupBy(lines, (l) => l.unitId)) {
    const { unitId } = unitLines[0];
    if (unitLines.every(isCut)) {
      unitsCut.push(unitId);
      continue;
    }
    for (const line of unitLines) {
      const { id: lineId, text } = line.line;
      const lineRanges = ranges.get(line)!;
      for (const range of lineRanges === "all" ? [{ start: 0, end: text.length }] : lineRanges) {
        ops.push({ unitId, op: { type: "cut", lineId, ...range } });
      }
    }
  }
  const { cutMap, speechEdits } = applyCuts(NOTHING_CUT, units, unitsCut, ops);

  let speechesCut = 0;
  let linesCut = 0;
  let linesPartlyCut = 0;
  for (const speechLines of groupBy(lines, (l) => l.speechId)) {
    if (speechLines.every(isCut)) {
      speechesCut++;
      continue;
    }
    // A line that an inline direction interrupts is in two parts
    for (const parts of groupBy(speechLines, (l) => l.line.id)) {
      if (parts.every(isCut)) linesCut++;
      else if (parts.some((part) => ranges.get(part)!.length > 0)) linesPartlyCut++;
    }
  }
  return { cuts: { cutMap, speechEdits }, speechesCut, linesCut, linesPartlyCut };
}
