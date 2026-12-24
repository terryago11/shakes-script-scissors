import type { AddedWords } from "@/types/edit";
import { nearestGap, type Segment } from "@/lib/cuts/applyEdits";
import { textBefore } from "@/lib/cuts/resolveSelection";
import type { ScriptLine } from "@/lib/cuts/scriptView";
import { useProject } from "@/lib/project/ProjectStore";
import { caretAt } from "@/lib/ui/caret";
import type { EditTool } from "@/lib/ui/EditModeContext";
import { formatAddedMinutes } from "@/lib/ui/formatMinutes";
import { useViewMode } from "@/lib/ui/ViewModeContext";
import LineNumber from "./LineNumber";

const RED = "text-red-700 dark:text-red-400";
const RED_FIELD = "bg-red-50 dark:bg-red-950/50 rounded";
const GREEN = "text-green-700 dark:text-green-400";

/** What was clicked in a line: its element, and where in the text the click was. Null beside the words. */
function clickedText(e: React.MouseEvent) {
  const caret = caretAt(e.clientX, e.clientY);
  const lineEl = e.currentTarget.closest<HTMLElement>("[data-line-id]");
  return caret && lineEl ? { ...caret, lineEl } : null;
}

/** The character that was clicked, as an offset into the text of the line. */
function clickedCharacter(e: React.MouseEvent): number {
  const clicked = clickedText(e);
  return clicked ? textBefore(clicked.lineEl, clicked.node, clicked.offset) : 0;
}

/** The start of the word that was clicked, as an offset into the line as shown: with its cut and added words. */
function clickedWord(e: React.MouseEvent): number {
  const clicked = clickedText(e);
  if (!clicked) return 0;
  const { lineEl, node, offset } = clicked;
  return textBefore(lineEl, node, node.textContent!.slice(0, offset).search(/\S*$/), true);
}

/** Split tool: whether the line stands to the right, because it completes the verse line of another speaker. */
function IndentToggle({ line, isIndented }: { line: ScriptLine["line"]; isIndented: boolean }) {
  const { dispatch } = useProject();
  const isInPlay = Boolean(line.partIndent);
  const isChanged = isIndented !== isInPlay;
  const [sign, title] = isInPlay
    ? isChanged
      ? ["⇥↺", "Restore shared-verse indent (↺ revert to TEI default)"]
      : ["⇤", "Suppress shared-verse indent (⇤ remove proportional indent)"]
    : isChanged
      ? ["⊕⇥↺", "Remove manual shared-verse indent"]
      : ["⊕⇥", "Add shared-verse indent (mark this as a shared metric line)"];
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        dispatch({ type: "SET_PART_INDENT_OVERRIDE", lineId: line.id, value: isChanged ? null : !isInPlay });
      }}
      className={`text-[10px] shrink-0 px-1 py-0.5 rounded border self-start mt-0.5 font-mono transition-colors select-none ${
        isChanged
          ? "border-amber-400 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/30"
          : "border-stone-300 dark:border-stone-600 text-muted bg-stone-50 dark:bg-stone-800 hover:border-amber-400 hover:text-amber-700 dark:hover:text-amber-400"
      }`}
      title={title}
    >
      {sign}
    </button>
  );
}

/** Some words of a line: kept, cut or added. */
function Words({ segment, unitId, onEdit }: {
  segment: Segment;
  unitId: string;
  /** Insert tool: a click opens the box, on added words to change them, on cut ones to put others in their place */
  onEdit?: (e: React.MouseEvent, at: number | AddedWords) => void;
}) {
  const { dispatch } = useProject();
  const { viewMode } = useViewMode();
  if (segment.type === "kept") return <span>{segment.text}</span>;

  if (segment.type === "cut") {
    if (viewMode === "clean") return null;
    const { start, text } = segment;
    const inPlaceOf = (character: number) => Math.min(Math.max(character, start), start + text.length - 1) + 0.5;
    return (
      <del
        className={viewMode === "diff" ? `${RED} ${RED_FIELD}` : RED}
        onClick={onEdit && ((e) => onEdit(e, inPlaceOf(clickedCharacter(e))))}
      >{text}</del>
    );
  }

  if (viewMode === "clean") return <span data-inserted="true">{segment.text}</span>;
  const words = (
    <ins className={`${GREEN} no-underline ${viewMode === "diff" ? "bg-green-50 dark:bg-green-950/50 rounded px-0.5" : "underline decoration-green-400"}`}>{segment.text}</ins>
  );
  if (!onEdit) return <span data-inserted="true">{words}</span>;
  return (
    <span data-inserted="true" className="relative group/ins">
      <span className="cursor-pointer" onClick={(e) => onEdit(e, segment.op)} title="Click to edit this inserted word">{words}</span>
      <button
        onClick={(e) => {
          e.stopPropagation();
          dispatch({ type: "REMOVE_WORDS", unitId, words: segment.op });
        }}
        className="absolute -top-2.5 -right-1 opacity-0 group-hover/ins:opacity-100 text-[9px] w-3.5 h-3.5 flex items-center justify-center bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-300 hover:text-red-900 dark:hover:text-red-200 rounded-full leading-none transition-opacity"
        title="Remove this inserted word"
      >×</button>
    </span>
  );
}

/** One line of a speech, with what the active tool does when it is clicked. */
export default function SpeechLine({ scriptLine, unitId, isSpeechCut, isAtEdge, tool, indentOverride, onType, onSplit }: {
  scriptLine: ScriptLine;
  unitId: string;
  /** The whole speech is cut, and struck through as one */
  isSpeechCut: boolean;
  /** The first or last line of its speech: only these can share a verse line with another speaker */
  isAtEdge: boolean;
  /** Null where nothing can be edited */
  tool: EditTool | null;
  indentOverride?: boolean;
  /** Opens the box to type words in. `at`: as `setWords` takes it. */
  onType: (e: React.MouseEvent, lineId: string, at: number | AddedWords) => void;
  /** Splits the speech at the word that has this character of the line as shown */
  onSplit: (shownAt: number) => void;
}) {
  const { dispatch } = useProject();
  const { viewMode } = useViewMode();
  const { line, segments, songMinutes } = scriptLine;
  const hasWords = Boolean(scriptLine.text);
  if (!hasWords && viewMode === "clean") return null;

  const isSong = hasWords && scriptLine.isSong;
  const isPoem = hasWords && line.poemIndent === true;
  const isIndented = indentOverride ?? line.partIndent ?? false;
  const canToggleSong = hasWords && tool === "song-dance";
  const canType = tool === "insert";
  const canSplit = hasWords && tool === "split";

  let look = isPoem ? "pl-6" : isSong ? "pl-4" : "";
  if (isSong) look += " italic text-violet-700 dark:text-violet-300";
  if (!hasWords && !isSpeechCut) look = viewMode === "diff" ? `line-through ${RED} ${RED_FIELD} px-0.5` : "line-through text-red-600 dark:text-red-400";
  if (canToggleSong) look += " cursor-pointer hover:bg-violet-50 dark:hover:bg-violet-950/20 rounded";

  // The indent takes the place of the padding for songs and poems, so it includes that
  const songPadding = !isSong ? "" : isPoem ? "1.5rem + " : "1rem + ";
  const indent = line.partIndent ? `calc(${songPadding}${((line.partIndentChars ?? 3) * 0.5).toFixed(1)}ch)` : "10ch";

  function handleTextClick(e: React.MouseEvent) {
    if (canType) {
      // Where no words are left, typed words go in the place of the last one. Its full stop may not be cut.
      const at = hasWords ? nearestGap(line.text, clickedCharacter(e)) : Math.max(line.text.search(/[^\p{L}\p{N}]*$/u), 1) - 0.5;
      return onType(e, line.id, at);
    }
    e.stopPropagation();
    const isBesideWords = e.target === e.currentTarget;
    if (!isBesideWords) onSplit(clickedWord(e));
  }

  return (
    <div
      data-line-id={line.id}
      data-unit-id={unitId}
      data-uncuttable={!hasWords || tool === null || undefined}
      className={`flex items-baseline gap-1 ${look}`}
      style={hasWords && isIndented ? { paddingLeft: indent } : undefined}
      onClick={canToggleSong ? (e) => {
        e.stopPropagation();
        dispatch({ type: "SET_LINE_SONG", unitId, line, isSong: !scriptLine.isSong });
      } : undefined}
      title={canToggleSong ? (scriptLine.isSong ? "Click to un-mark as sung" : "Click to mark as sung ♪") : undefined}
    >
      {canSplit && isAtEdge && <IndentToggle line={line} isIndented={isIndented} />}

      <span
        data-line-text
        className={`flex-1 ${canType ? "cursor-text hover:bg-green-50 dark:hover:bg-green-950/20 rounded"
          : canSplit ? "cursor-crosshair hover:bg-amber-50 dark:hover:bg-amber-950/20 rounded" : ""}`}
        onClick={canType || canSplit ? handleTextClick : undefined}
        title={canType ? "Click to insert a word here" : canSplit ? "Click to split at this word" : undefined}
      >
        {hasWords
          ? segments.map((segment, i) => (
              <Words key={i} segment={segment} unitId={unitId} onEdit={canType ? (e, at) => onType(e, line.id, at) : undefined} />
            ))
          : line.text}
      </span>

      {songMinutes > 0 && (
        <span className="not-italic text-xs text-amber-700 dark:text-amber-400 shrink-0">({formatAddedMinutes(songMinutes)})</span>
      )}
      <LineNumber line={scriptLine} />
    </div>
  );
}
