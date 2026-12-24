import type { CharacterPart } from "@/lib/cuts/characterPart";
import { whatBecameOf } from "@/lib/cuts/characterPart";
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
    onRemove: () => void;
    onBringBack: () => void;
  };
  nameOf: (characterId: string) => string;
}

function statusOf({ part, isGone, isMarked }: NonNullable<Props["character"]>, nameOf: Props["nameOf"]): string {
  const { speeches, printed, directions, namedOnly } = part;
  const lost = whatBecameOf(part, nameOf);
  const mentions = directions.length + namedOnly.length;
  if (isGone) {
    return [...lost, ...(mentions > 0 ? [`still named in ${countOf(mentions, "stage direction")}`] : [])].join(" · ");
  }
  if (speeches === 0) {
    return [...(printed > 0 ? ["nothing left to say"] : ["never speaks"]), `still in ${countOf(directions.length, "stage direction")}`, ...lost].join(" · ");
  }
  return [
    ...(isMarked ? ["marked for removal"] : []),
    countOf(speeches, "speech", "speeches") + (lost.length > 0 || speeches !== printed ? `, ${printed} in the play` : ""),
    countOf(directions.length, "stage direction"),
    ...lost,
  ].join(" · ");
}

const ACTION = "shrink-0 text-xs px-2.5 py-1 rounded border font-medium transition-colors";

/** Says by whom the script is filtered and, for a character, what is left of them in the draft. */
export default function FilterBar({ label, onClear, character, nameOf }: Props) {
  const isGone = character?.isGone ?? false;
  const status = character && statusOf(character, nameOf);
  return (
    <div className="no-print h-[2.7rem] px-4 border-b border-stone-100 dark:border-stone-800 flex items-center gap-3">
      <div className={`flex items-center gap-1.5 text-xs border px-2 py-1 rounded min-w-0 shrink-0 max-w-[60%] ${isGone
        ? "bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-800 dark:text-red-300"
        : "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300"}`}>
        <span className="truncate">
          {isGone ? <><s className="font-bold">{label}</s> <span className="sm:hidden">is gone</span><span className="hidden sm:inline">is no longer in this draft</span></> : <>Showing: <strong>{label}</strong></>}
        </span>
        <button onClick={onClear} aria-label="Show everyone" title="Show everyone" className="font-medium ml-1 hover:opacity-70">✕</button>
      </div>
      <span className="flex-1 min-w-0 text-xs text-muted leading-tight line-clamp-2" title={status}>{status}</span>
      {character && (isGone ? (
        <button
          onClick={character.onBringBack}
          title="Give them back all that the play has for them"
          className={`${ACTION} border-green-300 text-green-700 hover:bg-green-50 dark:border-green-700 dark:text-green-400 dark:hover:bg-green-950/50`}
        >
          Bring back
        </button>
      ) : (
        <button
          onClick={character.onRemove}
          className={`${ACTION} border-red-300 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950/50`}
        >
          Remove…
        </button>
      ))}
    </div>
  );
}
