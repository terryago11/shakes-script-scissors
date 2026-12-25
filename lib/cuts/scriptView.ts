import type { Character, Line, Scene } from "@/types/play";
import type { Cut } from "@/types/project";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import { applyEditsToLine, type Segment } from "./applyEdits";
import { continuedUnitId, wholeSpeechId } from "./expandUtils";
import { StageTracker } from "./onStage";
import { buildSceneEntries } from "./SceneSubdivisionUtils";
import {
  isReassigned, isResolvedSpeech, LineCounter, resolveScene,
  type ResolvedSpeech, type ResolvedStage,
} from "./sceneUnits";

/**
 * A scene as a reader sees it: who each speech is headed with, which lines are numbered,
 * what is sung, and where the scene is divided. The editor and the Word and HTML exports
 * all use this, so "from line 40" means the same line for everyone.
 */

export interface ScriptLine {
  line: Line;
  /** The line with its changes marked. A line that has nothing left to say is one "cut" segment. */
  segments: Segment[];
  /** The words left to say, or "" when the line is cut */
  text: string;
  /** Position in the uncut scene. Null for lines the director added. */
  originalNumber: number | null;
  /** Position among the lines still spoken. Null when the line is cut. */
  keptNumber: number | null;
  isSong: boolean;
  /** Minutes added to it as a song. Of a line in two halves, only one has them. */
  songMinutes: number;
  /** Indent of the second half of a shared verse line, in characters. 0 for none. */
  indentChars: number;
}

export interface ScriptSpeech {
  type: "speech";
  id: string;
  resolved: ResolvedSpeech;
  /** The name to print above it, for whoever speaks it in this cut */
  speaker: string;
  /** The heading is a group name such as "ALL", not the names of the speakers */
  isGroup: boolean;
  /** The name in the uncut play */
  originalSpeaker: string;
  /**
   * What heads it where changes are marked. A speech given to someone else has the old name crossed
   * out and the new one added, and a cut speech its own name crossed out. Empty when no name is needed.
   */
  marked: Array<Pick<Segment, "type" | "text">>;
  /** The same speaker carries on from the speech before, so the name need not be repeated */
  isContinuation: boolean;
  deliveryNote?: string;
  /** At least one line is sung: mark the heading. `ScriptLine.isSong` says which lines. */
  hasSong: boolean;
  lines: ScriptLine[];
}

export interface ScriptDirection {
  type: "stage";
  id: string;
  resolved: ResolvedStage;
  text: string;
  isEdited: boolean;
  isSong: boolean;
  isDance: boolean;
}

/** The start of the next part of a subdivided scene. */
export interface ScriptDivider {
  type: "divider";
  id: string;
  label: string;
  /** False when the unit before it is cut: a clean script then leaves the divider out */
  followsKept: boolean;
  /** The interval the director placed between the two parts */
  pause?: { name: string; minutes: number };
}

export type ScriptItem = ScriptSpeech | ScriptDirection | ScriptDivider;

/**
 * Whether a script that shows only these characters has the item. It shows their whole part, also what they
 * have in the play and lost in this cut: speeches cut or given to others, and directions they were taken out of.
 * The clean view has only what is left.
 */
export function involves(item: ScriptItem, characterIds: Set<string>, isClean = false): boolean {
  if (item.type === "divider" || (isClean && item.resolved.status === "cut")) return false;
  const [now, inPlay] = item.type === "speech"
    ? [item.resolved.speakers, item.resolved.originalSpeakers]
    : [item.resolved.characters, item.resolved.unit.characters];
  return now.some((id) => characterIds.has(id)) || (!isClean && inPlay.some((id) => characterIds.has(id)));
}

/** Indent used when the director marks a line as shared but the text gives no width. */
const DEFAULT_INDENT_CHARS = 10;

/** Indent of the second half of a shared verse line, in characters. 0 for none. */
export function indentOf(line: Line, isIndented = line.partIndent): number {
  return isIndented ? line.partIndentChars ?? DEFAULT_INDENT_CHARS : 0;
}

/** "ALL" and other group names, as the text has them. */
export function groupName(speakerTag: string): string | null {
  return /\bALL\b/i.test(speakerTag) ? speakerTag.trim() : null;
}

/**
 * The group name to head a speech with. One that the director gave to everyone on stage is for "ALL", and one for
 * "ALL" stays so when those taken out of it are not on stage either.
 */
function groupLabel(speech: ResolvedSpeech, onStage: Set<string>, cut: Cut, castList: Character[]): string | null {
  if (cut.speechReassignments?.[speech.unit.id]?.[0] === "__ALL__") return "ALL"; // from old projects
  const { speakers, originalSpeakers } = speech;
  const printed = groupName(speech.unit.speakerTag);
  if (!isReassigned(cut, speech.unit)) return printed;
  if (printed && speakers.length > 1 && speakers.every((id) => originalSpeakers.includes(id)) &&
    originalSpeakers.every((id) => speakers.includes(id) || !onStage.has(id))) return printed;
  const everyone = castList.filter((c) => onStage.has(c.id));
  const isEveryone = everyone.length > 1 && everyone.length === speakers.length && everyone.every((c) => speakers.includes(c.id));
  return isEveryone ? "ALL" : null;
}

function speakerNames(speech: ResolvedSpeech, cut: Cut, castList: Character[]): string {
  return speech.speakers.map((id) => resolveCharacterName(id, cut.characterAliases, castList)).join(" & ");
}

/** Whoever speaks it in the uncut play. */
function originalSpeakerLabel(speech: ResolvedSpeech, aliases: Cut["characterAliases"], castList: Character[]): string {
  return groupName(speech.unit.speakerTag) ??
    speech.originalSpeakers.map((id) => resolveCharacterName(id, aliases, castList)).join(" & ");
}

function markedHeading(speech: ResolvedSpeech, speaker: string, isContinuation: boolean, cut: Cut, castList: Character[]): ScriptSpeech["marked"] {
  const struck = { type: "cut", text: originalSpeakerLabel(speech, cut.characterAliases, castList) } as const;
  if (speech.status === "cut") return [struck];
  if (isReassigned(cut, speech.unit) && speaker !== groupName(speech.unit.speakerTag)) return [struck, { type: "insert", text: speaker }];
  return isContinuation ? [] : [{ type: speech.isInsertion ? "insert" : "kept", text: speaker }];
}

export function buildSceneView(scene: Scene, cut: Cut, castList: Character[]): ScriptItem[] {
  const items: ScriptItem[] = [];
  const parts = buildSceneEntries(scene, cut, { castList });
  const dividers = parts.slice(0, -1).map((part) => part.units.at(-1)!.id);

  let previous: ResolvedSpeech | null = null;
  const originalLines = new LineCounter();
  const units = resolveScene(scene, cut, castList);
  const stage = new StageTracker(units);

  for (const resolved of units) {
    const { id } = resolved.unit;
    if (isResolvedSpeech(resolved)) {
      const { unit, status } = resolved;
      const keptByLine = new Map(resolved.keptLines.map((l) => [l.line, l]));
      const ops = cut.speechEdits?.[id]?.ops ?? [];
      const lines = unit.lines.map((line): ScriptLine => {
        const kept = keptByLine.get(line);
        return {
          line,
          segments: kept
            ? applyEditsToLine(line.id, line.text, ops)
            : [{ type: "cut", text: line.text, start: 0 }],
          text: kept?.text ?? "",
          originalNumber: resolved.isInsertion ? null : originalLines.count(line),
          keptNumber: kept?.number ?? null,
          isSong: cut.lineSongOverrides?.[line.id] ?? cut.sdFlagOverrides?.[id]?.isSong ?? line.isSong ?? false,
          songMinutes: kept?.songMinutes ?? 0,
          indentChars: indentOf(line, cut.partIndentOverrides?.[line.id]),
        };
      });
      const deliveryNote = resolved.deliveryNote;
      const group = groupLabel(resolved, stage.onStage, cut, castList);
      const speaker = group ?? speakerNames(resolved, cut, castList);
      // A note such as "[aside]" stands beside a name
      const isContinuation = status === "kept" && !deliveryNote && previous !== null && continues(previous, resolved);
      items.push({
        type: "speech",
        id,
        resolved,
        speaker,
        isGroup: group !== null,
        originalSpeaker: originalSpeakerLabel(resolved, undefined, castList),
        marked: markedHeading(resolved, speaker, isContinuation, cut, castList),
        isContinuation,
        deliveryNote,
        hasSong: lines.some((l) => l.isSong && (l.text || status === "cut")),
        lines,
      });
      if (status === "kept") previous = resolved;
    } else {
      stage.step(resolved);
      const flags = cut.sdFlagOverrides?.[id];
      const edited = cut.sdTextEdits?.[id];
      items.push({
        type: "stage",
        id,
        resolved,
        text: edited ?? resolved.unit.text,
        isEdited: edited !== undefined,
        isSong: flags?.isSong ?? resolved.unit.isSong ?? false,
        isDance: flags?.isDance ?? resolved.unit.isDance ?? false,
      });
    }

    const divider = dividers.indexOf(id);
    if (divider !== -1) {
      items.push({
        type: "divider",
        id: `${id}:divider`,
        label: parts[divider + 1].label,
        followsKept: resolved.status === "kept",
        pause: parts[divider].pause,
      });
    }
  }
  return items;
}

/** Whether a speech carries on from the kept speech before it, so its heading can be left out. */
function continues(previous: ResolvedSpeech, next: ResolvedSpeech): boolean {
  const sameSpeakers =
    previous.speakers.length === next.speakers.length && previous.speakers.every((id, i) => id === next.speakers[i]);
  if (!sameSpeakers) return false;
  // A group is headed again each time it speaks, unless a direction only interrupted it
  const isGroup = next.speakers.length > 1 || groupName(next.unit.speakerTag) !== null || groupName(previous.unit.speakerTag) !== null;
  if (!isGroup) return true;
  for (let id = continuedUnitId(next.unit.id); id; id = continuedUnitId(id)) if (id === previous.unit.id) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Two versions side by side
// ---------------------------------------------------------------------------

/** The uncut play, as a cut that changes nothing. */
export const ORIGINAL_TEXT: Cut = { id: "", name: "Original text", createdAt: "", cutMap: {} };

export interface ScriptRow {
  /** The unit of the play both sides show, or the id of something the director added */
  key: string;
  left: ScriptItem[];
  right: ScriptItem[];
  /** The two sides read differently: other words, speaker, direction or cut */
  isChanged: boolean;
}

/** The unit of the play an item comes from. Null for what the director added, and for dividers. */
function sourceUnitId(item: ScriptItem): string | null {
  if (item.type === "divider" || item.resolved.isInsertion) return null;
  const id = item.type === "stage" ? item.resolved.unit.inlineSpeechId ?? item.id : item.id;
  return wholeSpeechId(id);
}

/** Gather the parts of each speech, with anything the director put between them. */
function groupBySource(view: ScriptItem[]): Map<string, ScriptItem[]> {
  const groups = new Map<string, ScriptItem[]>();
  const sources = view.map(sourceUnitId);
  let before: string | null = null;
  view.forEach((item, i) => {
    const after = sources[i] ?? sources.slice(i).find((id) => id !== null);
    const key = sources[i] ?? (before !== null && before === after ? before : item.id);
    before = sources[i] ?? before;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  });
  return groups;
}

/** What a reader would notice about a side. Dividing a speech between nobody new changes nothing. */
function readsAs(items: ScriptItem[]): string {
  let speaker = "";
  return items.flatMap((item) => {
    if (item.type === "divider") return [];
    if (item.type === "stage") return [item.resolved.status, item.text, ...item.resolved.characters];
    const kept = item.lines.map((l) => l.text).join(" ");
    // "ALL" can stand for other people on each side
    const speakers = [item.speaker, ...item.resolved.speakers].join(" ");
    const heading = speakers === speaker ? "" : speakers;
    speaker = speakers;
    return [heading, item.deliveryNote ?? "", kept];
  }).join(" ").replace(/\s+/g, " ").trim();
}

/** Line up two versions of a scene, one row for each unit of the play. */
export function pairViews(left: ScriptItem[], right: ScriptItem[]): ScriptRow[] {
  const leftGroups = groupBySource(left);
  const rightGroups = groupBySource(right);
  const rows: ScriptRow[] = [];
  const addRow = (key: string) => {
    const pair = { left: leftGroups.get(key) ?? [], right: rightGroups.get(key) ?? [] };
    rows.push({ key, ...pair, isChanged: readsAs(pair.left) !== readsAs(pair.right) });
  };

  // Units of the play are in the same order on both sides, so they anchor the additions
  const rightKeys = [...rightGroups.keys()];
  let next = 0;
  for (const key of leftGroups.keys()) {
    const at = rightKeys.indexOf(key, next);
    if (at !== -1) {
      rightKeys.slice(next, at).filter((k) => !leftGroups.has(k)).forEach(addRow);
      next = at + 1;
    }
    addRow(key);
  }
  rightKeys.slice(next).filter((k) => !leftGroups.has(k)).forEach(addRow);
  return rows;
}
