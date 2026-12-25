import { useState } from "react";
import type { Character } from "@/types/play";
import type { Actor } from "@/types/project";
import { formatMinutes } from "@/lib/ui/formatMinutes";
import { onFirstClick } from "@/lib/ui/onFirstClick";
import { countOf } from "@/lib/ui/textUtils";

export interface CompatEntry {
  charId: string;
  charName: string;
  status: "ok" | "conflict";
  reason?: string;
  /** True if this character is already assigned to the same actor */
  assigned: boolean;
}

interface Props {
  character: Character;
  assignedActorId: string | null;
  actors: Actor[];
  onAssign: (actorId: string | null) => void;
  conflictCount?: number;
  /** Actor IDs that would cause a doubling conflict with this character */
  conflictingActorIds?: Set<string>;
  /** Cut-only line count */
  lineCounts?: { original: number; afterCut: number };
  /** Cut-only word count */
  wordCounts?: { original: number; afterCut: number };
  /** Cut-only stage minutes */
  stageMinutes?: number;
  /** Where they first speak, when another character has the same name */
  firstScene?: string;
  /** Current display-name alias for this character (cut-level) */
  alias?: string;
  /** Called when the user sets or clears a display-name alias */
  onSetAlias: (alias: string | null) => void;
  /** Characters that are explicitly linked to this one (must share an actor) */
  linkedChars: Array<{ id: string; name: string }>;
  /** All active (non-fully-cut) characters available for linking, with resolved display names */
  allActiveChars?: Array<{ id: string; name: string }>;
  /** Called to toggle a character link — adds if absent, removes if present */
  onToggleLink?: (otherId: string) => void;
  /** Characters the assigned actor could/couldn't also play */
  compatibilityList?: CompatEntry[];
  /** Whether any "must double" linked character is assigned to a different actor */
  hasLinkViolation?: boolean;
  /** Takes them off this list, and leaves the script as it is */
  onMarkForRemoval: () => void;
  /** Asks how to take them out of the script */
  onRemove: () => void;
  /** Whether this character is involved in a quick-change warning */
  hasQuickChange?: boolean;
}

/** The buttons for the name: out of sight until the mouse or the keyboard gets to the card */
const NAME_BUTTON = "opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 transition-opacity text-muted hover:text-stone-800 dark:hover:text-stone-200";

export default function CharacterCard({
  character,
  assignedActorId,
  actors,
  onAssign,
  conflictCount,
  conflictingActorIds,
  lineCounts,
  wordCounts,
  stageMinutes,
  firstScene,
  alias,
  onSetAlias,
  linkedChars,
  allActiveChars,
  onToggleLink,
  compatibilityList,
  hasLinkViolation,
  onMarkForRemoval,
  onRemove,
  hasQuickChange,
}: Props) {
  const [editingAlias, setEditingAlias] = useState(false);
  const [aliasInput, setAliasInput] = useState("");
  const [showLinkSelect, setShowLinkSelect] = useState(false);
  const [showCompat, setShowCompat] = useState(false);

  const assignedActor = actors.find((a) => a.id === assignedActorId) || null;
  const assignmentConflicts =
    assignedActorId != null && (conflictingActorIds?.has(assignedActorId) ?? false);

  const displayName = alias || character.name;

  function startEdit() {
    setAliasInput(alias || character.name);
    setEditingAlias(true);
  }

  function commitEdit() {
    const trimmed = aliasInput.trim();
    if (trimmed && trimmed !== character.name) {
      onSetAlias(trimmed);
    } else {
      onSetAlias(null);
    }
    setEditingAlias(false);
  }

  const compatSiblings = compatibilityList?.filter((e) => e.assigned) ?? [];
  const compatOk = compatibilityList?.filter((e) => !e.assigned && e.status === "ok") ?? [];
  const compatConflict = compatibilityList?.filter((e) => !e.assigned && e.status === "conflict") ?? [];

  return (
    <div className="group/card border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 rounded-lg px-4 py-3 flex items-start gap-3">
      {/* Actor color swatch */}
      <div
        className="w-3 h-3 rounded-full shrink-0 border border-stone-200 dark:border-stone-700 mt-0.5"
        style={{ backgroundColor: assignedActor?.color || "#e5e7eb" }}
      />

      <div className="flex-1 min-w-0">
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0 flex items-center gap-1.5 flex-wrap">
            {editingAlias ? (
              <input
                autoFocus
                type="text"
                aria-label={`Display name for ${character.name}`}
                value={aliasInput}
                onChange={(e) => setAliasInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitEdit();
                  else if (e.key === "Escape") setEditingAlias(false);
                }}
                onBlur={commitEdit}
                className="text-sm font-semibold text-stone-700 dark:text-stone-200 bg-transparent border-b border-amber-400 focus:outline-none w-32"
              />
            ) : (
              <span
                className="min-w-0 break-words text-sm font-semibold text-stone-700 dark:text-stone-200 cursor-text hover:text-stone-900 dark:hover:text-stone-100"
                title="Click to rename"
                onClick={startEdit}
              >
                {displayName}
              </span>
            )}
            {alias && !editingAlias && (
              <span className="min-w-0 break-words text-xs text-muted italic" title={`TEI: ${character.name}`}>
                ({character.name})
              </span>
            )}
            {firstScene && (
              <span className="text-xs text-muted" title="Where they first speak">({firstScene})</span>
            )}
            {(conflictCount ?? 0) > 0 && (
              <span
                className="text-xs text-amber-700 dark:text-amber-400 font-medium shrink-0"
                title={`${conflictCount} doubling conflict${conflictCount! > 1 ? "s" : ""} — this actor also plays someone who is, or may be, on stage at the same time`}
              >
                ⚠ {conflictCount}
              </span>
            )}
            {hasLinkViolation && (
              <span
                className="text-xs text-amber-700 dark:text-amber-400 font-medium shrink-0"
                title="Must-double conflict — linked characters are assigned to different actors"
              >
                ⚠ must-double conflict
              </span>
            )}
            {hasQuickChange && (
              <span className="text-xs text-amber-700 dark:text-amber-400 font-medium shrink-0" title="Quick-change warning for this character">
                ⚡
              </span>
            )}
          </div>
          <div className="shrink-0 flex gap-2 text-xs leading-5 select-none">
            <button onClick={startEdit} title={`Rename ${displayName}`} className={NAME_BUTTON}>
              ✎
            </button>
            <button
              onClick={onFirstClick(onMarkForRemoval)}
              title="Mark for removal: needs no actor, but stays in the script"
              aria-label={`Mark ${displayName} for removal`}
              className={NAME_BUTTON}
            >
              ⚑
            </button>
            <button
              onClick={onRemove}
              title="Remove from this draft…"
              aria-label={`Remove ${displayName} from this draft`}
              className={NAME_BUTTON}
            >
              ✕
            </button>
          </div>
        </div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 break-words">
            {assignedActor && (
              <div className="text-xs text-muted">{assignedActor.name}</div>
            )}
            {(lineCounts || wordCounts || stageMinutes != null) && (
              <div className="text-xs text-muted tabular-nums mt-0.5 flex flex-wrap gap-x-2 items-center">
                {lineCounts && lineCounts.afterCut > 0 && (
                  <span className="flex items-center gap-0.5">
                    {countOf(lineCounts.afterCut, "line")}
                    <span className="relative group/linetip">
                      <span className="text-[9px] cursor-help border border-current rounded-full w-3 h-3 inline-flex items-center justify-center leading-none ml-0.5">?</span>
                      <span className="absolute bottom-full left-0 mb-1 hidden group-hover/linetip:block w-48 max-w-[min(12rem,calc(100vw-1rem))] bg-stone-800 text-white text-[10px] leading-snug rounded px-2 py-1.5 whitespace-normal z-50 shadow-lg pointer-events-none text-left font-normal normal-case tracking-normal">
                        Each kept line counts as 1. When two characters share a line, it counts once for each. A line that a stage direction interrupts, or that you split, still counts as 1.
                      </span>
                    </span>
                  </span>
                )}
                {wordCounts && wordCounts.afterCut > 0 && (
                  <span>{countOf(wordCounts.afterCut, "word")}</span>
                )}
                {stageMinutes != null && stageMinutes > 0.01 && (
                  <span>{formatMinutes(stageMinutes, "m")}</span>
                )}
              </div>
            )}
          </div>
          <select
            aria-label={`Actor for ${displayName}`}
            value={assignedActorId || ""}
            onChange={(e) => onAssign(e.target.value || null)}
            className={`shrink-0 mt-0.5 max-w-32 text-xs border rounded px-2 py-1 bg-white dark:bg-stone-800 focus:outline-none focus:ring-2 focus:ring-amber-400 ${
              assignmentConflicts
                ? "border-amber-400 text-amber-700 dark:text-amber-400"
                : "border-stone-300 dark:border-stone-600 text-stone-600 dark:text-stone-300"
            }`}
          >
            <option value="">Unassigned</option>
            {actors.map((actor) => {
              const wouldConflict = conflictingActorIds?.has(actor.id) ?? false;
              return (
                <option key={actor.id} value={actor.id}>
                  {wouldConflict ? "⚠ " : ""}{actor.name}
                </option>
              );
            })}
          </select>
        </div>

        {/* Must-double links — characters pinned to always share an actor */}
        {onToggleLink && (
          <div className="mt-1.5 flex flex-wrap gap-1 items-center">
            {linkedChars.map(({ id, name }) => (
              <span
                key={id}
                className="inline-flex items-center gap-0.5 text-xs bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-800 rounded-full px-2 py-0.5"
              >
                = {name}
                <button
                  onClick={() => onToggleLink(id)}
                  className="text-sky-700 dark:text-sky-400 hover:text-sky-900 dark:hover:text-sky-300 leading-none ml-0.5"
                  title={`Remove "must double" with ${name}`}
                  aria-label={`Remove "must double" with ${name}`}
                >
                  ×
                </button>
              </span>
            ))}
            {showLinkSelect ? (
              <select
                autoFocus
                aria-label={`${displayName} must double with`}
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) onToggleLink(e.target.value);
                  setShowLinkSelect(false);
                }}
                onBlur={() => setShowLinkSelect(false)}
                className="text-xs border border-stone-300 dark:border-stone-600 rounded px-1.5 py-0.5 bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-400"
              >
                <option value="" disabled>Must double with…</option>
                {allActiveChars
                  ?.filter((c) => c.id !== character.id && !linkedChars.some((linked) => linked.id === c.id))
                  .map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
              </select>
            ) : (
              <button
                onClick={() => setShowLinkSelect(true)}
                className="text-left text-xs text-muted hover:text-stone-800 dark:hover:text-stone-200 transition-colors"
                title="Pin this character to always share an actor with another (used by Suggest)"
              >
                + must double
              </button>
            )}
          </div>
        )}

        {/* Compatibility list — who else can this actor play? */}
        {compatibilityList && assignedActorId && (
          <div className="mt-1.5">
            <button
              onClick={() => setShowCompat((v) => !v)}
              className="text-xs text-muted hover:text-stone-800 dark:hover:text-stone-200 transition-colors flex items-center gap-0.5 text-left"
            >
              <span>{showCompat ? "▾" : "▸"}</span>
              <span>
                {assignedActor?.name ?? "Actor"} can also play
                {!showCompat && ` (${compatOk.length} ✓, ${compatConflict.length} ✗)`}
              </span>
            </button>
            {showCompat && (
              <div className="mt-1 space-y-0.5 max-h-40 overflow-y-auto pr-1">
                {compatSiblings.length > 0 && (
                  <>
                    <div className="text-[10px] text-muted font-medium uppercase tracking-wider mt-1 mb-0.5">
                      Also plays
                    </div>
                    {compatSiblings.map((e) => (
                      <div key={e.charId} className="text-xs text-muted flex gap-1 items-start">
                        <span className="text-muted shrink-0">↔</span>
                        <span>{e.charName}</span>
                      </div>
                    ))}
                  </>
                )}
                {compatOk.length > 0 && (
                  <>
                    <div className="text-[10px] text-muted font-medium uppercase tracking-wider mt-1.5 mb-0.5">
                      Compatible
                    </div>
                    {compatOk.map((e) => (
                      <div key={e.charId} className="text-xs text-green-700 dark:text-green-400 flex gap-1 items-start">
                        <span className="shrink-0">✓</span>
                        <span>{e.charName}</span>
                      </div>
                    ))}
                  </>
                )}
                {compatConflict.length > 0 && (
                  <>
                    <div className="text-[10px] text-muted font-medium uppercase tracking-wider mt-1.5 mb-0.5">
                      Conflicts
                    </div>
                    {compatConflict.map((e) => (
                      <div key={e.charId} className="text-xs text-amber-700 dark:text-amber-400 flex gap-1 items-start">
                        <span className="shrink-0">⚠</span>
                        <span>
                          {e.charName}
                          {e.reason && <span className="text-muted ml-1">— {e.reason}</span>}
                        </span>
                      </div>
                    ))}
                  </>
                )}
                {compatibilityList.length === 0 && (
                  <div className="text-xs text-muted italic">
                    No other characters to compare.
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
