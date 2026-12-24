"use client";

import type { CountPair } from "@/types/cut";
import { useViewMode } from "@/lib/ui/ViewModeContext";
import CountChange from "./CountChange";

export interface CountRowData {
  id: string;
  name: string;
  counts: CountPair;
  /** Only for an actor: their colour, and the names of the characters they play */
  actor?: { color: string; characters: string };
  /** The script shows no speech of theirs, so filtering it by them would leave it empty */
  isSilent: boolean;
}

interface Props {
  row: CountRowData;
  format: (value: number) => string;
  /** Only in Time: what a whole bar stands for. In Lines and Words it is the part itself, before the cuts. */
  longest?: number;
  isFiltered: boolean;
  onClick?: () => void;
}

/** An actor or a character: the name, the counts, and a bar. */
export default function CountRow({ row, format, longest, isFiltered, onClick }: Props) {
  const { name, actor, counts } = row;
  const { viewMode } = useViewMode();
  const isTime = longest !== undefined;
  const isLess = counts.afterCut < counts.original - 0.01;
  const isMore = counts.afterCut > counts.original + 0.01;

  const barColor = isTime
    ? isMore ? "bg-green-500" : isLess ? "bg-red-400" : "bg-amber-400"
    : isMore ? "bg-green-400" : isFiltered ? "bg-amber-400" : isLess ? "bg-red-300" : "bg-stone-400";
  const full = longest ?? counts.original;
  const widthOf = (value: number) => `${full > 0 ? (value / full) * 100 : 100}%`;

  return (
    <div
      className={`py-1 rounded px-1 -mx-1 transition-colors ${
        onClick ? "cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-800" : ""
      } ${isFiltered ? "bg-amber-50 dark:bg-amber-950/50" : ""}`}
      onClick={onClick}
    >
      {/* An actor's name stays on one line. A character's can take several, with the counts beside the first. */}
      <div className={`flex mb-0.5 text-xs ${actor ? "items-center gap-2" : "items-baseline gap-1.5"}`}>
        {actor && <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: actor.color }} />}
        <span className={`min-w-0 ${actor ? "font-medium truncate" : "leading-snug"} ${
          isFiltered ? "font-medium text-amber-800 dark:text-amber-200" : "text-stone-700 dark:text-stone-200"
        }`}>
          {name}
        </span>
        <span className="ml-auto shrink-0 text-muted tabular-nums">
          <CountChange {...counts} format={format} />
        </span>
      </div>
      <div className={`relative h-1 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden ${actor ? "ml-4 mb-0.5" : ""}`}>
        {isTime && isLess && viewMode !== "clean" && (
          <div className="absolute h-full rounded-full bg-stone-200 dark:bg-stone-700" style={{ width: widthOf(counts.original) }} />
        )}
        <div
          className={`absolute h-full rounded-full ${actor ? "" : barColor}`}
          style={{ width: widthOf(counts.afterCut), backgroundColor: actor?.color }}
        />
      </div>
      {actor?.characters && <div className="ml-4 text-xs text-muted truncate">{actor.characters}</div>}
    </div>
  );
}
