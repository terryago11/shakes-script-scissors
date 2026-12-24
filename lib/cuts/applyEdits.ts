/**
 * What the word edits of a line leave of it. The screen, the counts, the exports, cue scripts, Find
 * and the props list all read the result, so this is the only place that puts words together.
 */

import type { AddedWords, EditOp } from "@/types/edit";

/** A run of the line that is shown in one way. `start`: where it begins in the uncut line. */
export type Segment =
  | { type: "kept"; text: string; start: number }
  | { type: "cut"; text: string; start: number }
  /** Words the director added, with the spaces they need. `op`: the edit that added them. */
  | { type: "insert"; text: string; op: AddedWords };

/** Words that begin like this follow the word before them without a space: "," or "’s" */
export const FOLLOWS = /^(?:[.,;:!?)\]”—…]|[’'](?:(?:s|d|ll|re|ve|m)\b|(?!\p{L})))/u;
/** Words that end like this have the next word right behind them: "(" */
const LEADS = /[“‘([]$/;

/** The start of a word, before the punctuation behind it ("nine|."), after an opening quote, on both sides of a dash, and the end */
const GAPS = /(?<!\S)(?=\S)|(?<=[\p{L}\p{N}’-])(?=[.,;:!?)\]”…—])|(?<=[“‘([—])(?=[\p{L}\p{N}’])|$/gu;

/** The characters of a line that words can be added before, and the end of the line */
const wordGaps = (text: string) => [...text.matchAll(GAPS)].map((gap) => gap.index);

/** The place for added words that is nearest to a click. In the middle between two, it is the second: "nine.| And" is before "And". */
export function nearestGap(text: string, clicked: number): number {
  return wordGaps(text).reduce((best, gap) => (Math.abs(gap - clicked) <= Math.abs(best - clicked) ? gap : best));
}

const isCutAt = (ops: EditOp[], at: number) => ops.some((op) => op.type === "cut" && op.start <= at && at < op.end);

/** Older versions saved added words with the spaces around them. Those read as they were saved. */
const hasOwnSpaces = (op: AddedWords) => op.text !== op.text.trim() || !op.text;

/** The words added to a line in the order they are read: by their place, and at one place as they were typed. */
export function addedWords(lineId: string, ops: EditOp[]): AddedWords[] {
  return ops.filter((op): op is AddedWords => op.type === "insert" && op.lineId === lineId).sort((a, b) => a.offset - b.offset);
}

export function applyEditsToLine(lineId: string, text: string, ops: EditOp[]): Segment[] {
  const edits = ops.filter((op) => op.lineId === lineId);
  if (edits.length === 0) return [{ type: "kept", text, start: 0 }];

  const segments: Segment[] = [];
  let next = 0;
  const addTextUntil = (end: number) => {
    while (next < Math.min(end, text.length)) {
      const start = next++;
      const isCut = isCutAt(edits, start);
      while (next < Math.min(end, text.length) && isCutAt(edits, next) === isCut) next++;
      segments.push({ type: isCut ? "cut" : "kept", text: text.slice(start, next), start });
    }
  };
  for (const op of addedWords(lineId, edits)) {
    addTextUntil(standsAt(op, text, edits));
    segments.push({ type: "insert", text: op.text, op });
  }
  addTextUntil(text.length);
  return withSpaces(keepOneSpace(segments), text, edits);
}

/** Words that took the place of a part of a word come after that word when it is whole again. */
function standsAt(op: AddedWords, text: string, edits: EditOp[]): number {
  if (wordGaps(text).includes(op.offset)) return op.offset;
  const at = Math.ceil(op.offset);
  const isInWord = /[^\s—]{2}/.test(text.slice(Math.max(at - 1, 0), at + 1)) && !isCutAt(edits, at - 1) && !isCutAt(edits, at);
  return isInWord && !hasOwnSpaces(op) ? at + text.slice(at).search(/\s|—|$/) : at;
}

/** A cut that takes whole words, or a comma, and the space after them leaves that space, or it would join the words around it. */
const TAKES_SPACE = /(?:^[^\s\p{L}\p{N}]|\s\S).*\s$/u;

function keepOneSpace(segments: Segment[]): Segment[] {
  return segments.flatMap((segment, i) => {
    const [before, after] = [segments[i - 1], segments[i + 1]];
    const joins = segment.type === "cut" && TAKES_SPACE.test(segment.text) && /\S$/.test(before?.text ?? "") && /^\S/.test(after?.text ?? "");
    if (!joins || (after.type === "insert" && !hasOwnSpaces(after.op))) return [segment];
    const last = segment.text.length - 1;
    return [
      { ...segment, text: segment.text.slice(0, last) },
      { type: "kept", text: segment.text.slice(last), start: segment.start + last },
    ];
  });
}

/** Give added words a space on each side that needs one. In the place of cut words they have the spaces of those. */
function withSpaces(segments: Segment[], text: string, edits: EditOp[]): Segment[] {
  const shown = segments.filter((s) => s.type !== "cut");
  /** Typed as words of their own, and not in the place of a cut part of a word */
  const isOwnWord = (segment: Segment) => segment.type === "insert" && Number.isInteger(segment.op.offset);
  const isApart = (left: Segment | undefined, right: Segment | undefined): boolean => {
    if (!left || !right || /\s$/.test(left.text) || /^\s/.test(right.text) || LEADS.test(left.text)) return false;
    if (right.type === "insert") {
      if (FOLLOWS.test(right.text)) return false;
      if (left.type === "insert") return true;
      const rest = text.slice(left.start + left.text.length);
      return /^(?:\s|$)/.test(rest) || FOLLOWS.test(rest) || (isOwnWord(right) && !/[—-]$/.test(left.text));
    }
    const before = text.charAt(right.start - 1);
    if (!before.trim()) return true;
    const continuesWord = isCutAt(edits, right.start - 1) && /[\p{L}\p{N}’'-]/u.test(before);
    return !FOLLOWS.test(right.text) && !left.text.endsWith("—") && (!continuesWord || isOwnWord(left));
  };
  return segments.map((segment) => {
    if (segment.type !== "insert" || hasOwnSpaces(segment.op)) return segment;
    const i = shown.indexOf(segment);
    const [before, after] = [shown[i - 1], shown[i + 1]];
    const isSpacedByNext = after?.type === "insert" && !hasOwnSpaces(after.op);
    return { ...segment, text: (isApart(before, segment) ? " " : "") + segment.text + (!isSpacedByNext && isApart(segment, after) ? " " : "") };
  });
}

/** Words typed on a struck character go to the end of that cut, but not past words that stand further on in it. */
export function endOfCut(ops: EditOp[], words: AddedWords[], at: number): number {
  const cut = ops.find((op) => op.type === "cut" && op.start <= at && at < op.end);
  if (cut?.type !== "cut" || Number.isInteger(at)) return at;
  const next = words.find((other) => other.offset > at);
  return Math.min(cut.end, Math.ceil(next?.offset ?? cut.end)) - 0.5;
}

/** Where words typed at `at` go: there, but a comma and the like go right after the words before, added or not. */
export function placeWords(text: string, ops: EditOp[], at: number, before: AddedWords | undefined, words: string): number {
  if (!FOLLOWS.test(words)) return at;
  const wordEnd = text.slice(0, Math.ceil(at)).split("").findLastIndex((char, i) => /\S/.test(char) && !isCutAt(ops, i)) + 1;
  const place = Math.min(Math.max(wordEnd, Math.ceil(before?.offset ?? 0)), at);
  // In the place of a struck mark of that word, it stays there, so that words can still be added before it
  return /\s/.test(text.slice(place, Math.ceil(at))) ? place : at;
}

/**
 * Where to divide a line so that its second part begins with the word at a character of the line as shown, with its
 * cut and added words. After a space, that is the next word. `start` is a word of the play, or the end of the line.
 * `added`: the second part begins with these, in the place of cut words or before that word. If the click was on a later
 * one of several words typed together, `from` is where it begins in them.
 */
export function wordAt(text: string, segments: Segment[], shownAt: number): { start: number; added?: AddedWords; from?: number } | null {
  let textEnd = 0;
  const chars = segments.flatMap((segment) =>
    segment.text.split("").map((char) => ({ char, segment, at: segment.type === "insert" ? textEnd : textEnd++ })));
  const clicked = chars.slice(shownAt).find(({ char }) => char.trim());
  if (!clicked) return null;
  // A struck letter belongs to a word of the play, and any other to a word that is left
  const hidden = clicked.segment.type === "cut" ? "insert" : "cut";
  const read = chars.filter(({ segment }) => segment.type !== hidden);
  const first = read.slice(0, read.indexOf(clicked) + 1).findLast((_, i, word) => !word[i - 1]?.char.trim())!;
  const { segment, at } = first;

  const wordStart = (place: number) => text.slice(0, place).search(/\S*$/);
  const skipSpaces = (place: number) => place + text.slice(place).search(/\S|$/);
  if (segment.type !== "insert") return { start: wordStart(at) };
  const before = segments[segments.indexOf(segment) - 1];
  const wordsBefore = read.slice(0, read.indexOf(first)).filter((char) => char.segment === segment).map(({ char }) => char).join("");
  if (wordsBefore.trim()) {
    const divided = { added: segment.op, from: wordsBefore.trimStart().length };
    const [from, to] = [wordStart(at), at + text.slice(at).search(/\s|$/)];
    if (from === at || to === at) return { start: skipSpaces(at), ...divided };
    // Typed inside a word of the play, which has to stay whole. What is struck of it can go to either part
    const isStruck = (start: number, end: number) =>
      chars.every((char) => char.at < start || char.at >= end || char.segment.type !== "kept");
    if (from > 0 && isStruck(from, at)) return { start: from, ...divided };
    if (to < text.length && isStruck(at, to)) return { start: skipSpaces(to), ...divided };
    return { start: from };
  }
  const isInItsPlace = before?.type === "cut" && !Number.isInteger(segment.op.offset);
  let start = isInItsPlace ? skipSpaces(before.start) : at;
  // In the middle of a word that is not all cut
  if (wordStart(start) !== start) start = skipSpaces(at);
  return { start: start < text.length ? wordStart(start) : start, added: segment.op };
}

/** The line as it will be spoken: cut words removed, added words included. */
export function segmentsToText(segments: Segment[]): string {
  return segments.filter((s) => s.type !== "cut").map((s) => s.text).join("");
}
