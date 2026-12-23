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
const FOLLOWS = /^(?:[.,;:!?)\]”—…]|[’'](?:(?:s|d|ll|re|ve|m)\b|(?!\p{L})))/u;
/** Words that end like this have the next word right behind them: "(" */
const LEADS = /[“‘([]$/;

const isCutAt = (ops: EditOp[], at: number) => ops.some((op) => op.type === "cut" && op.start <= at && at < op.end);

/** Older versions saved added words with the spaces around them. Those read as they were saved. */
const hasOwnSpaces = (op: AddedWords) => op.text !== op.text.trim() || !op.text;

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
  const added = edits.filter((op) => op.type === "insert").map((op) => ({ op, at: standsAt(op, text, edits) }));
  for (const { op, at } of added.sort((a, b) => a.at - b.at)) {
    addTextUntil(at);
    segments.push({ type: "insert", text: op.text, op });
  }
  addTextUntil(text.length);
  return withSpaces(keepOneSpace(segments), text, edits);
}

/** Words that took the place of a part of a word come after that word when it is whole again. */
function standsAt(op: AddedWords, text: string, edits: EditOp[]): number {
  const at = op.offset;
  const isInWord = /\S\S/.test(text.slice(Math.max(at - 1, 0), at + 1)) && !isCutAt(edits, at - 1) && !isCutAt(edits, at);
  return isInWord && !hasOwnSpaces(op) ? at + text.slice(at).search(/\s|—|$/) : at;
}

/** A cut that takes the spaces on both sides of its words leaves the last one, or it would join the words around it. */
function keepOneSpace(segments: Segment[]): Segment[] {
  return segments.flatMap((segment, i) => {
    const [before, after] = [segments[i - 1], segments[i + 1]];
    const joins = segment.type === "cut" && /^\s+\S.*\s$/.test(segment.text) && /\S$/.test(before?.text ?? "") && /^\S/.test(after?.text ?? "");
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
  const isApart = (left: Segment | undefined, right: Segment | undefined): boolean => {
    if (!left || !right || /\s$/.test(left.text) || /^\s/.test(right.text) || LEADS.test(left.text)) return false;
    if (right.type === "insert") {
      if (FOLLOWS.test(right.text)) return false;
      if (left.type === "insert") return true;
      const end = left.start + left.text.length;
      return !isCutAt(edits, end) || /^\s/.test(text.slice(end)) || FOLLOWS.test(text.slice(end));
    }
    const before = text.charAt(right.start - 1);
    if (!before.trim()) return true;
    return !FOLLOWS.test(right.text) && !(isCutAt(edits, right.start - 1) && /[\p{L}\p{N}’'-]/u.test(before));
  };
  return segments.map((segment) => {
    if (segment.type !== "insert" || hasOwnSpaces(segment.op)) return segment;
    const i = shown.indexOf(segment);
    const [before, after] = [shown[i - 1], shown[i + 1]];
    const isSpacedByNext = after?.type === "insert" && !hasOwnSpaces(after.op);
    return { ...segment, text: (isApart(before, segment) ? " " : "") + segment.text + (!isSpacedByNext && isApart(segment, after) ? " " : "") };
  });
}

/** The cut that a click at `at` was on ends here: what is typed there comes in its place. */
export function afterCut(ops: EditOp[], at: number): number {
  const cut = ops.find((op) => op.type === "cut" && op.start <= at && at < op.end);
  return cut?.type === "cut" ? cut.end : at;
}

/** Where words typed at `at` go: there, but a comma and the like go right after the words before. */
export function placeWords(text: string, ops: EditOp[], at: number, words: string): number {
  if (!FOLLOWS.test(words)) return at;
  const wordEnd = text.slice(0, at).split("").findLastIndex((char, i) => /\S/.test(char) && !isCutAt(ops, i)) + 1;
  return Math.max(wordEnd, ...ops.map((op) => (op.type === "insert" && op.offset <= at ? op.offset : 0)));
}

/** The line as it will be spoken: cut words removed, added words included. */
export function segmentsToText(segments: Segment[]): string {
  return segments.filter((s) => s.type !== "cut").map((s) => s.text).join("");
}
