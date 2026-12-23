import type { Cut } from "@/types/project";
import type { EditTool } from "@/lib/ui/EditModeContext";
import { hasSameMembers } from "./editCut";
import type { ScriptItem } from "./scriptView";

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

/** The texts have a space after an opening quotation mark or bracket ("“ keeping"), which nobody types. */
const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/(?<=["'([])\s+/g, "").toLowerCase();

/** Where the words stand, as anybody types them: "'tis" finds "’Tis", and "unimproved" finds "unimprovèd". */
export function findInScript(index: SearchEntry[], query: string): SearchEntry[] {
  const wanted = plain(query.trim());
  return wanted ? index.filter((entry) => plain(entry.text).includes(wanted)) : [];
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
        return cut.speechReassignments?.[id] !== undefined;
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
