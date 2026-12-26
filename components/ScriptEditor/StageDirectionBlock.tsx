"use client";

import { useState, type ReactNode } from "react";
import type { Character } from "@/types/play";
import type { Cut } from "@/types/project";
import type { ScriptDirection } from "@/lib/cuts/scriptView";
import { formatAddedMinutes } from "@/lib/ui/formatMinutes";
import { useProject } from "@/lib/project/ProjectStore";
import { useEditMode } from "@/lib/ui/EditModeContext";
import { useViewMode } from "@/lib/ui/ViewModeContext";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import SaveOrCancel from "./SaveOrCancel";

const SONG = "text-violet-600 dark:text-violet-400";
const DANCE = "text-cyan-700 dark:text-cyan-400";
export const RESTORE_BUTTON = "text-xs px-2 py-0.5 rounded border border-green-200 bg-green-50 text-green-700 hover:bg-green-100 hover:border-green-300 dark:border-green-800 dark:bg-green-950/50 dark:text-green-400 dark:hover:bg-green-900/50 dark:hover:border-green-700 transition-all";

/** The words of a direction: violet after ♪ for a song, cyan after ⊛ for a dance, and struck through when it is cut */
export function DirectionText({ item, children }: { item: ScriptDirection; children: ReactNode }) {
  const { isSong, isDance } = item;
  const color = item.resolved.status === "cut" ? "text-red-600 dark:text-red-400 line-through"
    : isSong ? SONG
    : isDance ? DANCE
    : "text-muted";
  return (
    <div className={`text-sm italic ${color}`}>
      {/* One sign looks like the words it stands before. Two have a colour each, so that neither is lost. */}
      {isSong && isDance ? (
        <><span className={`${SONG} not-italic`}>♪</span><span className={`${DANCE} not-italic`}>⊛</span>{" "}</>
      ) : isSong ? "♪ " : isDance ? "⊛ " : null}
      {children}
    </div>
  );
}

/** Beside words that still name someone who is no longer in the draft */
export function RewordButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="not-italic ml-1.5 text-xs font-normal px-1.5 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-400 dark:hover:bg-amber-900/50 transition-colors"
      title="It still has the name of someone who is no longer in this draft"
    >
      ✎ Reword
    </button>
  );
}

/** Who comes on or leaves, only to read */
export function CharacterChips({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1 mt-1">
      {names.map((name, i) => (
        <span key={i} className="text-xs px-1.5 py-0.5 rounded bg-stone-100 text-muted dark:bg-stone-800">{name}</span>
      ))}
    </div>
  );
}

/** Edit SDs tool: whom the direction is about, to remove, put back or add */
function CharacterEditor({ item, castList, nameOf, toSync }: {
  item: ScriptDirection;
  castList: Character[];
  nameOf: (characterId: string) => string;
  toSync?: Set<string>;
}) {
  const { dispatch } = useProject();
  const { unit: stage, characters } = item.resolved;
  const isExit = stage.stageType === "exit";
  const kind = isExit || stage.stageType === "entrance" ? stage.stageType : "stage direction";
  const removed = stage.characters.filter((id) => !characters.includes(id));
  const others = castList.filter(({ id }) => !stage.characters.includes(id) && !characters.includes(id));

  const setCharacters = (next: string[]) => dispatch({ type: "SET_SD_CHARACTERS", stage, characters: next });

  return (
    <div className="flex flex-wrap gap-1 mt-1">
      {characters.map((id) => (
        <button
          key={id}
          onClick={() => setCharacters(characters.filter((c) => c !== id))}
          className="text-xs px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 hover:bg-red-50 hover:text-red-700 dark:bg-stone-700 dark:text-stone-300 dark:hover:bg-red-950/50 dark:hover:text-red-400 transition-colors"
          title={`Remove ${nameOf(id)} from this ${kind}`}
        >
          {nameOf(id)} ×
        </button>
      ))}
      {removed.map((id) => (
        <button
          key={id}
          onClick={() => setCharacters([...characters, id])}
          className="text-xs px-1.5 py-0.5 rounded bg-stone-50 text-muted hover:text-stone-800 dark:bg-stone-900 dark:hover:text-stone-200 line-through transition-colors"
          title={`Restore ${nameOf(id)} to this ${kind}`}
        >
          {nameOf(id)}
        </button>
      ))}
      {toSync && toSync.size > 0 && (
        <span className="relative group/sync inline-block">
          <button
            // At an entrance, whoever is listed already stays listed
            onClick={() => setCharacters(isExit ? [...toSync] : [...new Set([...characters, ...toSync])])}
            className="text-xs px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-400 dark:border-amber-800 dark:hover:bg-amber-900/50 transition-colors"
          >
            {isExit ? "⟳ sync exits" : "⟳ sync entrances"}
          </button>
          <span className="absolute bottom-full left-0 mb-1 hidden group-hover/sync:block bg-stone-800 text-white text-[10px] leading-snug rounded px-2 py-1.5 whitespace-nowrap z-50 shadow-lg pointer-events-none">
            {isExit
              ? "Lists everyone who is on stage here, and nobody else"
              : "Adds the characters for whom the scene has no entrance, unless they have already spoken"}
          </span>
        </span>
      )}
      {others.length > 0 && (
        <select
          value=""
          onChange={(e) => setCharacters([...characters, e.target.value])}
          className="text-xs px-1 py-0.5 rounded bg-stone-50 text-muted hover:text-stone-800 border border-stone-200 hover:border-stone-300 dark:bg-stone-900 dark:hover:text-stone-200 dark:border-stone-700 dark:hover:border-stone-600 cursor-pointer transition-colors"
          title={`Add a character to this ${kind}`}
        >
          <option value="">+ add</option>
          {others.map(({ id }) => (
            <option key={id} value={id}>{nameOf(id)}</option>
          ))}
        </select>
      )}
    </div>
  );
}

interface Props {
  /** The direction as this cut has it */
  item: ScriptDirection;
  /** The cut being shown. Not always the active one: side by side can show any two. */
  cut: Cut;
  castList: Character[];
  /** Leave both out to make the block read-only */
  onCut?: () => void;
  onRestore?: () => void;
  /**
   * Whom ⟳ sync lists. At an exit everyone on stage just before it; at an entrance those who have no
   * entrance in the scene and have not spoken or left before it.
   */
  toSync?: Set<string>;
  /** Its words name someone who is no longer in the draft: they can be changed without the Edit SDs tool */
  needsRewording?: boolean;
}

export default function StageDirectionBlock({ item, cut, castList, onCut, onRestore, toSync, needsRewording }: Props) {
  const { dispatch } = useProject();
  const { activeTool } = useEditMode();
  const { viewMode } = useViewMode();
  /** The text in the box, or null when the text is not being edited */
  const [draft, setDraft] = useState<string | null>(null);

  const { isSong, isDance } = item;
  const { unit: stage, status, characters } = item.resolved;
  const isCut = status === "cut";
  const tool = onCut ? activeTool : null;
  const canEdit = tool === "edit-sds" && !isCut;
  const movesCharacters = stage.stageType === "entrance" || stage.stageType === "exit";
  const isMarkedAsEdited = item.isEdited && !isCut && viewMode !== "clean";
  // Set in the Scenes & Pauses dashboard
  const minutes = (isSong || isDance) && !isCut ? cut.stageDurations?.[item.id] : undefined;

  const nameOf = (characterId: string) => resolveCharacterName(characterId, cut.characterAliases, castList);

  function saveText() {
    if (draft !== null && draft !== item.text) {
      dispatch({ type: "SET_SD_TEXT", stageId: item.id, text: draft === stage.text ? null : draft });
    }
    setDraft(null);
  }

  return (
    <div data-unit-id={item.id} className={`flex items-start gap-3 py-1.5 px-2 rounded ${isMarkedAsEdited ? "border-l-2 border-green-400 dark:border-green-600 bg-green-50/50 dark:bg-green-950/20" : ""}`}>
      <div className="w-1 shrink-0" />
      <div className="flex-1 min-w-0">
        {isMarkedAsEdited && (
          <div className="flex items-center gap-1.5 mb-0.5">
            <span className="text-[10px] text-green-700 dark:text-green-400 italic font-normal bg-green-100 dark:bg-green-900/50 px-1 rounded">
              edited
            </span>
          </div>
        )}
        <DirectionText item={item}>
          {draft !== null ? (
            <span className="flex items-start gap-1">
              <textarea
                autoFocus
                value={draft}
                rows={Math.max(3, draft.split("\n").length)}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={saveText}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    saveText();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setDraft(null);
                  }
                }}
                className="not-italic w-full bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-600 rounded px-1.5 py-0.5 text-stone-700 dark:text-stone-200 text-sm resize-none overflow-y-auto max-h-40 focus:outline-none focus:border-amber-400 dark:focus:border-amber-500"
              />
              <SaveOrCancel savesOnBlur onSave={saveText} onCancel={() => setDraft(null)} />
            </span>
          ) : (
            <>
              {item.text}
              {canEdit && (
                <button
                  onClick={() => setDraft(item.text)}
                  className="not-italic ml-1 text-xs text-muted hover:text-stone-800 dark:hover:text-stone-200 transition-colors"
                  title="Edit stage direction text"
                >✎</button>
              )}
              {needsRewording && !canEdit && viewMode === "standard" && (
                <RewordButton onClick={() => setDraft(item.text)} />
              )}
              {minutes !== undefined && (
                <span className="not-italic ml-1.5 text-xs text-amber-700 dark:text-amber-400">
                  ({formatAddedMinutes(minutes)})
                </span>
              )}
            </>
          )}
        </DirectionText>

        {canEdit && (movesCharacters || stage.characters.length > 0 || characters.length > 0)
          ? <CharacterEditor item={item} castList={castList} nameOf={nameOf} toSync={toSync} />
          : movesCharacters && !isCut && <CharacterChips names={characters.map(nameOf)} />}

        {tool === "song-dance" && !isCut && (
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            <button
              onClick={() => dispatch({ type: "SET_SD_FLAGS", stage, isSong: !isSong, isDance })}
              className={`text-xs px-2 py-0.5 rounded border transition-colors ${
                isSong
                  ? "bg-violet-100 text-violet-700 border-violet-300 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-700"
                  : "bg-stone-50 text-muted border-stone-200 hover:text-violet-600 hover:border-violet-300 dark:bg-stone-900 dark:border-stone-700 dark:hover:text-violet-400 dark:hover:border-violet-700"
              }`}
              title={isSong ? "Remove song flag" : "Mark as song"}
            >
              ♪ song
            </button>
            <button
              onClick={() => dispatch({ type: "SET_SD_FLAGS", stage, isSong, isDance: !isDance })}
              className={`text-xs px-2 py-0.5 rounded border transition-colors ${
                isDance
                  ? "bg-cyan-100 text-cyan-700 border-cyan-300 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-700"
                  : "bg-stone-50 text-muted border-stone-200 hover:text-cyan-700 hover:border-cyan-300 dark:bg-stone-900 dark:border-stone-700 dark:hover:text-cyan-400 dark:hover:border-cyan-700"
              }`}
              title={isDance ? "Remove dance flag" : "Mark as dance"}
            >
              ⊛ dance
            </button>
          </div>
        )}
      </div>

      {canEdit && (
        <button
          onClick={onCut}
          className="shrink-0 self-center text-xs px-2 py-0.5 rounded border border-stone-200 bg-stone-50 text-muted hover:bg-red-50 hover:text-red-700 hover:border-red-200 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-red-950/50 dark:hover:text-red-400 dark:hover:border-red-800 transition-all"
          title="Cut this stage direction entirely (use Restore tool or undo to recover)"
        >
          ✂ cut
        </button>
      )}
      {tool === "restore" && (
        <div className="flex shrink-0 self-center">
          {isCut && onRestore && (
            <button onClick={onRestore} className={RESTORE_BUTTON} title="Restore stage direction">
              ↩ restore
            </button>
          )}
          {!isCut && item.isEdited && (
            <button
              onClick={() => dispatch({ type: "SET_SD_TEXT", stageId: item.id, text: null })}
              className={RESTORE_BUTTON}
              title="Restore original stage direction text"
            >
              ↩ restore text
            </button>
          )}
        </div>
      )}
    </div>
  );
}
