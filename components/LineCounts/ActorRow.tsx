import type { Actor } from "@/types/project";

interface Props {
  actor: Actor;
  counts: { original: number; afterCut: number };
  /** The characters they play, as this cut calls them */
  charNames: string;
  isFiltered?: boolean;
  onClick?: () => void;
  /** When true, hide original counts and delta percentage (clean mode) */
  hideOriginal?: boolean;
}

export default function ActorRow({ actor, counts, charNames, isFiltered, onClick, hideOriginal }: Props) {
  const { original, afterCut } = counts;
  const pct = original > 0 ? afterCut / original : 1;

  const cutPct = original > 0 ? Math.round((1 - afterCut / original) * 100) : 0;

  return (
    <div
      className={`py-1 rounded px-1 -mx-1 transition-colors ${
        onClick ? "cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-800" : ""
      } ${isFiltered ? "bg-amber-50 dark:bg-amber-950/50" : ""}`}
      onClick={onClick}
    >
      <div className="flex items-center gap-2 mb-0.5">
        <div
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: actor.color }}
        />
        <div className={`text-xs font-medium truncate ${isFiltered ? "text-amber-800 dark:text-amber-200" : "text-stone-700 dark:text-stone-200"}`}>
          {actor.name}
        </div>
        <div className="ml-auto text-xs text-stone-500 dark:text-stone-400 tabular-nums">
          <span className="font-medium">{afterCut.toLocaleString()}</span>
          {!hideOriginal && (
            <span className="text-stone-300 dark:text-stone-600"> / {original.toLocaleString()}</span>
          )}
          {!hideOriginal && cutPct > 0 && (
            <span className="text-amber-600 ml-1">−{cutPct}%</span>
          )}
        </div>
      </div>
      <div className="ml-4">
        <div className="h-1 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden mb-0.5">
          <div
            className="h-full rounded-full"
            style={{ width: `${pct * 100}%`, backgroundColor: actor.color }}
          />
        </div>
        {charNames && (
          <div className="text-xs text-stone-400 dark:text-stone-400 truncate">{charNames}</div>
        )}
      </div>
    </div>
  );
}
