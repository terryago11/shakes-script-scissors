import { BRING_BACK_HINT } from "@/components/RemoveCharacterDialog";
import { whatBecameOf, whereStillFound, type CharacterPart } from "@/lib/cuts/characterPart";
import { onFirstClick } from "@/lib/ui/onFirstClick";
import { countOf } from "@/lib/ui/textUtils";

interface Props {
  /** The character or actor by whom the script is filtered */
  label: string;
  onClear: () => void;
  /** Only for one character, and not side by side, where two drafts are shown */
  character?: {
    part: CharacterPart;
    /** Nothing to say, no entrance and no exit */
    isGone: boolean;
    isMarked: boolean;
    /** They are gone, or were removed and are only partly back */
    canBringBack: boolean;
    onRemove: () => void;
    onBringBack: () => void;
  };
  nameOf: (characterId: string) => string;
}

function statusOf({ part, isGone, isMarked }: NonNullable<Props["character"]>, nameOf: Props["nameOf"]): string {
  const { speeches, printed, directions, namedOnly } = part;
  const lost = whatBecameOf(part, nameOf);
  if (isGone) return [...lost, ...whereStillFound(part)].join(" · ");
  if (speeches === 0) {
    return [printed > 0 ? "nothing left to say" : "never speaks", `still in ${countOf(directions.length, "stage direction")}`, ...lost].join(" · ");
  }
  return [
    ...(isMarked ? ["marked for removal"] : []),
    countOf(speeches, "speech", "speeches") + (lost.length > 0 || speeches !== printed ? `, ${printed} in the play` : ""),
    countOf(directions.length, "stage direction") + (isMarked && namedOnly.length > 0 ? `, named in ${namedOnly.length} more` : ""),
    ...lost,
  ].join(" · ");
}

const ACTION = "shrink-0 text-xs px-2.5 py-1 rounded border font-medium transition-colors";

/**
 * Says by whom the script is filtered and, for a character, what is left of them in the draft.
 * Its height is --filter-bar: on a phone, what is left of a character has a line of its own.
 */
export default function FilterBar({ label, onClear, character, nameOf }: Props) {
  const isGone = character?.isGone ?? false;
  const status = character && statusOf(character, nameOf);
  const isLeft = character && (!isGone || character.part.directions.length > 0);
  return (
    <div className="no-print h-(--filter-bar) px-4 border-b border-stone-100 dark:border-stone-800 flex flex-wrap sm:flex-nowrap content-center items-center gap-x-3 gap-y-1">
      <div className={`flex items-center gap-1.5 text-xs border px-2 py-1 rounded min-w-0 mr-auto sm:mr-0 sm:shrink-0 max-w-[60%] ${isGone
        ? "bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-800 dark:text-red-300"
        : "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300"}`}>
        <span className="truncate">
          {isGone ? <><s className="font-bold">{label}</s> <span className="sm:hidden">is gone</span><span className="hidden sm:inline">is no longer in this draft</span></> : <>Showing: <strong>{label}</strong></>}
        </span>
        <button onClick={onClear} aria-label="Show everyone" title="Show everyone" className="font-medium ml-1 hover:opacity-70">✕</button>
      </div>
      {character && (
        <p role="status" className="order-last sm:order-none w-full sm:w-auto sm:flex-1 min-w-0 text-xs text-muted leading-tight line-clamp-2" title={status}>
          <span className="sr-only">{label} {isGone ? "is no longer in this draft" : "is in this draft"}: </span>{status}
        </p>
      )}
      {isLeft && (
        <button
          onClick={onFirstClick(character.onRemove)} // Bring back may have stood here
          className={`${ACTION} border-red-300 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950/50`}
        >
          {isGone ? "Remove the rest…" : "Remove…"}
        </button>
      )}
      {character?.canBringBack && (
        <button
          onClick={onFirstClick(character.onBringBack)}
          title={BRING_BACK_HINT}
          className={`${ACTION} border-green-300 text-green-700 hover:bg-green-50 dark:border-green-700 dark:text-green-400 dark:hover:bg-green-950/50`}
        >
          Bring back{!isGone && <span className="hidden sm:inline"> the rest</span>}
        </button>
      )}
    </div>
  );
}
