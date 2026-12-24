"use client";

import type { Character } from "@/types/play";
import type { ScriptDirection } from "@/lib/cuts/scriptView";
import { useEditMode } from "@/lib/ui/EditModeContext";
import { useViewMode } from "@/lib/ui/ViewModeContext";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import { CharacterChips, DirectionText } from "./StageDirectionBlock";

interface Props {
  /** The direction as this cut has it */
  item: ScriptDirection;
  castList: Character[];
  characterAliases?: Record<string, string>;
  /** Leave these out to make the block read-only */
  onRestore?: () => void;
  onRemove?: () => void;
  onEdit?: () => void;
}

/** A direction the director added */
export default function InsertedSDBlock({ item, castList, characterAliases, onRestore, onRemove, onEdit }: Props) {
  const { activeTool } = useEditMode();
  const { viewMode } = useViewMode();
  const { status, unit, characters } = item.resolved;
  const isCut = status === "cut";
  const movesCharacters = unit.stageType === "entrance" || unit.stageType === "exit";

  // In the clean view nothing marks it as added
  if (viewMode === "clean") {
    return (
      <div data-unit-id={item.id} className="flex items-start gap-3 py-1.5 px-2 rounded">
        <div className="w-1 shrink-0" />
        <DirectionText item={item}>{item.text}</DirectionText>
      </div>
    );
  }

  return (
    <div data-unit-id={item.id} className="flex items-start gap-3 py-1.5 px-2 rounded border-l-2 border-green-400 dark:border-green-600 bg-green-50/50 dark:bg-green-950/20">
      <div className="w-1 shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-0.5 min-w-0">
          <span className="text-[10px] text-green-700 dark:text-green-400 italic font-normal bg-green-100 dark:bg-green-900/50 px-1 rounded shrink-0">
            inserted
          </span>
          {onEdit && onRemove && activeTool === "edit-sds" && !isCut && (
            <div className="ml-auto flex items-center gap-1 shrink-0">
              <button
                onClick={onEdit}
                className="text-xs px-1.5 py-0.5 rounded border border-stone-200 bg-stone-50 text-muted hover:bg-stone-100 hover:border-stone-300 dark:border-stone-700 dark:bg-stone-900/50 dark:hover:bg-stone-800 transition-all"
                title="Edit this stage direction"
              >
                ✎ edit
              </button>
              <button
                onClick={onRemove}
                className="text-xs px-1.5 py-0.5 rounded border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 hover:border-red-300 dark:border-red-800 dark:bg-red-950/50 dark:text-red-400 dark:hover:bg-red-900/50 transition-all"
                title="Remove this stage direction"
              >
                ✕ remove
              </button>
            </div>
          )}
        </div>
        <DirectionText item={item}>{item.text}</DirectionText>
        {movesCharacters && !isCut && (
          <CharacterChips names={characters.map((id) => resolveCharacterName(id, characterAliases, castList))} />
        )}
      </div>

      {onRestore && isCut && activeTool === "restore" && (
        <button
          onClick={onRestore}
          className="self-center text-xs px-2 py-0.5 rounded border border-green-200 bg-green-50 text-green-700 hover:bg-green-100 hover:border-green-300 dark:border-green-800 dark:bg-green-950/50 dark:text-green-400 dark:hover:bg-green-900/50 dark:hover:border-green-700 transition-all shrink-0"
          title="Restore stage direction"
        >
          ↩ restore
        </button>
      )}
    </div>
  );
}
