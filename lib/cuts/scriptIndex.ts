import type { Cut } from "@/types/project";
import type { EditTool } from "@/lib/ui/EditModeContext";
import { hasSameMembers } from "./editCut";
import type { ScriptItem } from "./scriptView";
import { isReassigned } from "./sceneUnits";

/** Selector for a unit on screen, or for one of its lines. Parts of a speech can share a line id. */
export function scriptSelector(unitId: string, lineId?: string): string {
  const unit = `[data-unit-id=${JSON.stringify(unitId)}]`;
  return lineId ? `${unit}[data-line-id=${JSON.stringify(lineId)}]` : unit;
}

export interface SearchEntry {
  text: string;
  unitId: string;
  selector: string;
}

/** Everything on screen that Find can match, in reading order. */
export function buildSearchIndex(items: ScriptItem[], cut: Cut, isClean: boolean): SearchEntry[] {
  return items.flatMap((item): SearchEntry[] => {
    if (item.type === "divider" || (isClean && item.resolved.status === "cut")) return [];
    const heading = { unitId: item.id, selector: scriptSelector(item.id) };
    if (item.type === "stage") return [{ ...heading, text: item.text }];

    // An added speech is one block on screen
    const lineSelector = (lineId: string) => (cut.insertions?.[item.id] ? heading.selector : scriptSelector(item.id, lineId));
    return [
      { ...heading, text: [item.isContinuation ? "" : item.speaker, item.deliveryNote].filter(Boolean).join(" ") },
      ...item.lines.map(({ line, text, segments }) => ({
        unitId: item.id,
        selector: lineSelector(line.id),
        text: isClean ? text : segments.map((s) => s.text).join(""),
      })),
    ].filter((entry) => entry.text);
  });
}

/**
 * A pattern for the printed words, from words as anybody types them: "'tis" finds "’Tis", and "unimproved" finds
 * "unimprovèd". The texts have a space after an opening quotation mark or bracket ("“ keeping"), which nobody types.
 * It is for text in NFD, where an accent stands behind its letter. Null when there is nothing to find.
 */
function wordsPattern(query: string): string | null {
  const straight = query.normalize("NFD").replace(/\p{M}/gu, "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  const chars = [...straight.trim().replace(/(?<=["'([])\s+/g, "")];
  const asPrinted = (char: string) =>
    char === "'" ? "['‘’]" : char === '"' ? '["“”]' : `${char.replace(/[\\^$.*+?()[\]{}|/]/, "\\$&")}\\p{M}*`;
  const isAfterOpening = (i: number) => i > 0 && /["'([]/.test(chars[i - 1]);
  return chars.map((char, i) => (isAfterOpening(i) ? "\\s*" : "") + asPrinted(char)).join("") || null;
}

/** The texts that have these words. */
export function findInScript<T extends { text: string }>(index: T[], query: string): T[] {
  const pattern = wordsPattern(query);
  if (!pattern) return [];
  const words = new RegExp(pattern, "iu");
  return index.filter((entry) => words.test(entry.text.normalize("NFD")));
}

/** A text divided at the words that Find looks for: they are the second part, the fourth, and so on. */
export function splitAtMatches(text: string, query: string): string[] {
  const pattern = wordsPattern(query);
  return pattern ? text.normalize("NFD").split(new RegExp(`(${pattern})`, "iu")).map((part) => part.normalize("NFC")) : [text];
}

/** The units that a tool has changed, in reading order. Restore lists the changes of every tool. */
export function buildEditIndex(items: ScriptItem[], cut: Cut, tool: EditTool): string[] {
  if (tool === "none") return [];
  const isChanged = (item: ScriptItem, by: Exclude<EditTool, "none" | "restore">): boolean => {
    if (item.type === "divider") return false;
    const { id } = item;
    const lines = item.type === "speech" ? item.lines : [];
    const hasOp = (type: "cut" | "insert") => cut.speechEdits?.[id]?.ops.some((op) => op.type === type) ?? false;
    switch (by) {
      case "cut":
        // A direction inside a cut speech goes with the speech
        return cut.cutMap[id] === "cut" || hasOp("cut") ||
          (item.type === "speech" && (item.resolved.status === "cut" || lines.some((l) => cut.lineCutMap?.[l.line.id] === "cut")));
      case "insert":
        return Boolean(cut.insertions?.[id]) || hasOp("insert");
      case "edit-sds":
        return Boolean(cut.insertedSDs?.[id]) || [cut.sdTextEdits, cut.deliveryNoteEdits].some((edits) => edits?.[id] !== undefined) ||
          (item.type === "stage" && !hasSameMembers(item.resolved.characters, item.resolved.unit.characters));
      case "reassign":
        // Old projects have "__ALL__" for a speech that is headed "ALL" and keeps its speakers
        return item.type === "speech" && (cut.speechReassignments?.[id]?.[0] === "__ALL__" || isReassigned(cut, item.resolved.unit));
      case "split":
        // Indents, songs and dances are compared with the play: older projects can have saved what is the same
        return cut.speechSplits?.[id] !== undefined || lines.some(({ line }) => (
          (cut.partIndentOverrides?.[line.id] ?? Boolean(line.partIndent)) !== Boolean(line.partIndent)
        ));
      case "song-dance":
        if (item.type === "stage") return item.isSong !== Boolean(item.resolved.unit.isSong) || item.isDance !== Boolean(item.resolved.unit.isDance);
        return lines.some((l) => l.isSong !== Boolean(l.line.isSong));
    }
  };
  const tools = tool === "restore" ? (["cut", "insert", "edit-sds", "reassign", "split", "song-dance"] as const) : [tool];
  return items.filter((item) => tools.some((by) => isChanged(item, by))).map((item) => item.id);
}
