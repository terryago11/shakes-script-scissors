"use client";

import { Fragment, useState } from "react";
import type { AddedWords, EditOp } from "@/types/edit";
import type { Character, ScriptUnit } from "@/types/play";
import type { Cut } from "@/types/project";
import { isReassigned } from "@/lib/cuts/sceneUnits";
import type { ScriptSpeech } from "@/lib/cuts/scriptView";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import { useProject } from "@/lib/project/ProjectStore";
import { useEditMode } from "@/lib/ui/EditModeContext";
import { formatAddedMinutes } from "@/lib/ui/formatMinutes";
import { useMetric } from "@/lib/ui/MetricContext";
import { useViewMode } from "@/lib/ui/ViewModeContext";
import DeliveryNote from "./DeliveryNote";
import SpeakerChipEditor from "./SpeakerChipEditor";
import SpeakerLabel from "./SpeakerLabel";
import SpeechLine from "./SpeechLine";
import WordBox, { type WordPlace } from "./WordBox";

/** What it takes to edit a speech */
interface Editing {
  /** The expanded units of the scene */
  sceneUnits: ScriptUnit[];
  /** Characters with at least one kept entrance: the others get ⚠ in the lists of speakers */
  charsWithEntrance: Set<string>;
  /** Who is on stage at this speech */
  onStage: Set<string>;
  onCut: () => void;
  /** Undoes everything changed in this speech */
  onRestore: () => void;
  /** Given to the speakers of the play, it is as it was */
  onReassign: (characterIds: string[]) => void;
  /** The next part begins at this line, or at the word that has this character of the line as shown */
  onSplit: (atLineIndex: number, shownAt?: number) => void;
  /** Joins it to the part before it. Only the later parts of a split speech have this. */
  onMerge?: () => void;
  /** The note beside the name names someone who is no longer in the draft */
  isNoteToReword?: boolean;
}

interface Props {
  /** The speech as this cut has it: speaker, lines, numbering */
  item: ScriptSpeech;
  /** The cut being shown. Not always the active one: side by side can show any two. */
  cut: Cut;
  castList: Character[];
  actorColor?: string;
  /** Leave out to only show the speech */
  editing?: Editing;
}

const ACTION = "text-xs px-1.5 py-0.5 rounded border transition-all shrink-0";
/** Shown when the speech is pointed at, when it is reached with the keyboard, and always on a touch screen */
const ON_HOVER = "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100";

export default function SpeechBlock({ item, cut, castList, actorColor, editing }: Props) {
  const { viewMode } = useViewMode();
  const { activeTool } = useEditMode();
  const { dispatch } = useProject();
  const { metric } = useMetric();
  const [isChoosingSpeakers, setIsChoosingSpeakers] = useState(false);
  const [wordPlace, setWordPlace] = useState<WordPlace | null>(null);

  const { isContinuation } = item;
  const { unit: speech, status, lineCounts, originalWords, keptWords } = item.resolved;
  const isCut = status === "cut";
  const isClean = viewMode === "clean";
  const tool = editing ? activeTool : null;
  const ops = cut.speechEdits?.[speech.id]?.ops ?? [];

  if (wordPlace) {
    // The box closes when what it was opened for is gone: after Undo, for example, or with another tool
    const { lineId, at } = wordPlace;
    const isThere = item.lines.some((l) => l.line.id === lineId) && (typeof at === "number" || ops.includes(at));
    if (tool !== "insert" || !isThere) setWordPlace(null);
  }

  if (isCut && isClean) return null;

  const nameOf = (characterId: string) => resolveCharacterName(characterId, cut.characterAliases, castList);
  const hasNewSpeakers = isReassigned(cut, speech);
  const isSplit = editing && cut.speechSplits?.[speech.id] !== undefined;
  const isChanged = isCut || hasNewSpeakers || ops.length > 0 || cut.deliveryNoteEdits?.[speech.id] !== undefined
    || speech.lines.some((l) => cut.lineCutMap?.[l.id] === "cut");

  const counts = metric === "lines" ? lineCounts : { original: originalWords, afterCut: keptWords };
  const unitOfCounts = metric === "lines" ? "L" : "W";
  // Set in the Scenes & Pauses dashboard
  const songMinutes = item.hasSong && !isCut ? cut.stageDurations?.[speech.id] : undefined;

  function openWordBox(e: React.MouseEvent, lineId: string, at: number | AddedWords) {
    e.stopPropagation();
    setWordPlace({ lineId, at, text: typeof at === "object" ? at.text.trim() : "", x: e.clientX, y: e.clientY });
  }

  function saveWords() {
    const { line, text: spoken } = item.lines.find((l) => l.line.id === wordPlace?.lineId) ?? {};
    const typed = wordPlace?.text.trim();
    if (!editing || !wordPlace || !line || !typed) return;
    // Where no words are left, what is typed takes the place of the whole line, its full stop included
    if (!spoken) {
      const newOps: EditOp[] = [
        { type: "cut", lineId: line.id, start: 0, end: line.text.length },
        { type: "insert", lineId: line.id, offset: line.text.length - 0.5, text: typed },
      ];
      dispatch({ type: "APPLY_CUTS", sceneUnits: editing.sceneUnits, unitIds: [], ops: newOps.map((op) => ({ unitId: speech.id, op })) });
    } else dispatch({ type: "SET_WORDS", unitId: speech.id, line, at: wordPlace.at, typed });
    setWordPlace(null);
  }

  const speakerLabel = <SpeakerLabel item={item} isReassigned={hasNewSpeakers} isClean={isClean} nameOf={nameOf} actorColor={actorColor} />;

  return (
    <div data-unit-id={speech.id} className={`group relative py-2 pr-2 pl-6 rounded ${isSplit && !isClean ? "border-b border-dashed border-stone-300 dark:border-stone-600 pb-3 mb-0.5" : ""}`}>
      {/* Actor color bar. In a row with the words, it would draw the highlight away from the line beside it. */}
      <div
        className={`absolute left-2 top-3 bottom-2 w-1 rounded-full ${isCut ? "opacity-30" : ""}`}
        style={{ backgroundColor: actorColor || "#d1d5db" }}
      />

      <div>
        {/* The heading. The clean view has none where the same speaker carries on. */}
        <div className={`flex items-center gap-1.5 mb-1 min-w-0 flex-wrap ${isClean && isContinuation ? "hidden" : ""}`}>
          {item.hasSong && !isCut && (
            <span className="text-xs text-violet-600 dark:text-violet-400 shrink-0" title="Song">♪</span>
          )}

          {!editing || tool !== "reassign" || isCut ? (
            <span className="flex items-center gap-1 flex-wrap min-w-0">{speakerLabel}</span>
          ) : isChoosingSpeakers ? (
            <SpeakerChipEditor
              item={item}
              isReassigned={hasNewSpeakers}
              castList={castList}
              charsWithEntrance={editing.charsWithEntrance}
              onStage={editing.onStage}
              nameOf={nameOf}
              onCommit={(characterIds) => {
                editing.onReassign(characterIds);
                setIsChoosingSpeakers(false);
              }}
            />
          ) : (
            <button
              className="group/charname relative shrink-0 cursor-pointer rounded px-0.5 -mx-0.5 border border-transparent hover:border-stone-300 hover:bg-stone-50 dark:hover:border-stone-600 dark:hover:bg-stone-800 transition-colors flex items-center gap-1 flex-wrap"
              onClick={(e) => { e.stopPropagation(); setIsChoosingSpeakers(true); }}
              title="Click to edit speakers for this speech"
            >
              <span className="absolute -top-3 inset-x-0 flex justify-center opacity-0 group-hover/charname:opacity-100 transition-opacity pointer-events-none">
                <span className="text-[9px] text-muted leading-none">⇄</span>
              </span>
              {speakerLabel}
            </button>
          )}

          {!isCut && !isContinuation && (
            <DeliveryNote speech={speech} cut={cut} note={item.deliveryNote} canEdit={tool === "edit-sds"} needsRewording={editing?.isNoteToReword && viewMode === "standard"} isClean={isClean} />
          )}

          {/* "cont." already says it of a part that carries on */}
          {editing?.onMerge && !isCut && !isContinuation && !isClean && (
            <span className="text-[10px] text-muted italic font-normal normal-case tracking-normal shrink-0">split</span>
          )}

          {/* The rest of a line that began before a direction or a split has no line of its own */}
          {!isContinuation && (counts.original > 0 || counts.afterCut > 0) && (
            <span className="text-xs font-normal text-muted normal-case tracking-normal shrink-0">
              {counts.afterCut < counts.original && !isClean ? (
                <><span className="text-red-700 dark:text-red-400">{counts.afterCut.toLocaleString()}</span><span> / {counts.original.toLocaleString()}{unitOfCounts}</span></>
              ) : (
                `(${counts.afterCut.toLocaleString()}${unitOfCounts})`
              )}
            </span>
          )}
          {songMinutes !== undefined && (
            <span className="text-xs text-amber-700 dark:text-amber-400 font-normal normal-case tracking-normal shrink-0">{formatAddedMinutes(songMinutes)}</span>
          )}

          {/* Selecting text needs a mouse or a finger. This cuts the speech from the keyboard too. */}
          {editing && tool === "cut" && !isCut && (
            <button
              onClick={(e) => { e.stopPropagation(); editing.onCut(); }}
              className={`${ACTION} ${ON_HOVER} border-stone-200 bg-stone-50 text-muted hover:bg-red-50 hover:text-red-700 hover:border-red-200 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-red-950/50 dark:hover:text-red-400 dark:hover:border-red-800 select-none`}
              title="Cut this speech"
            >
              ✂ cut
            </button>
          )}
          {editing && tool === "restore" && isChanged && (
            <button
              onClick={(e) => { e.stopPropagation(); editing.onRestore(); }}
              className={`${ACTION} border-green-200 bg-green-50 text-green-700 hover:bg-green-100 hover:border-green-300 dark:border-green-800 dark:bg-green-950/50 dark:text-green-400 dark:hover:bg-green-900/50 dark:hover:border-green-700`}
              title="Restore this speech"
            >
              ↩ restore
            </button>
          )}
          {/* Also for a part that is cut */}
          {editing?.onMerge && tool === "split" && (
            <button
              onClick={(e) => { e.stopPropagation(); editing.onMerge?.(); }}
              className={`${ACTION} ${ON_HOVER} border-stone-300 bg-stone-50 text-muted hover:bg-stone-100 hover:border-stone-400 dark:border-stone-600 dark:bg-stone-800 dark:hover:bg-stone-700`}
              title="Merge Part 2 back into Part 1"
            >
              ↩ merge
            </button>
          )}
        </div>

        <div className={`font-serif text-sm leading-relaxed ${
          !isCut ? "text-stone-800 dark:text-stone-100"
            : viewMode === "diff" ? "text-red-700 dark:text-red-400 line-through bg-red-50 dark:bg-red-950/50 rounded px-1"
              : "text-red-600 dark:text-red-400 line-through"
        }`}>
          {item.lines.map((scriptLine, i) => {
            const isLast = i === item.lines.length - 1;
            return (
              <Fragment key={scriptLine.line.id}>
                <SpeechLine
                  scriptLine={scriptLine}
                  unitId={speech.id}
                  isSpeechCut={isCut}
                  isAtEdge={i === 0 || isLast}
                  tool={tool}
                  indentOverride={cut.partIndentOverrides?.[scriptLine.line.id]}
                  onType={openWordBox}
                  onSplit={(shownAt) => editing?.onSplit(i, shownAt)}
                />
                {editing && tool === "split" && !isCut && !isLast && (
                  <button
                    className="group/split w-full flex items-center gap-0.5 -my-px opacity-0 hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 cursor-pointer transition-opacity"
                    onClick={(e) => { e.stopPropagation(); editing.onSplit(i + 1); }}
                    title="Split here — Part 1 ends at this line, Part 2 starts at the next"
                  >
                    <span className="flex-1 h-px bg-stone-300 dark:bg-stone-600" />
                    <span className="text-[9px] text-muted group-hover/split:text-amber-700 dark:group-hover/split:text-amber-400 select-none leading-none px-1 font-sans not-italic">✂</span>
                    <span className="flex-1 h-px bg-stone-300 dark:bg-stone-600" />
                  </button>
                )}
              </Fragment>
            );
          })}
        </div>
      </div>

      {wordPlace && (
        <WordBox
          key={`${wordPlace.x},${wordPlace.y}`}
          place={wordPlace}
          onType={(text) => setWordPlace({ ...wordPlace, text })}
          onSave={saveWords}
          onClose={() => setWordPlace(null)}
        />
      )}
    </div>
  );
}
