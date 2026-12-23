"use client";

import type { CountPair } from "@/types/cut";
import { useViewMode } from "@/lib/ui/ViewModeContext";

interface Props extends CountPair {
  format?: (value: number) => string;
}

/**
 * What a cut leaves of a number, as the script page shows it: "11 / 13 −15%".
 * Red is less than in the full text and green is more. The clean view has only the first number.
 */
export default function CountChange({ original, afterCut, format = (value) => value.toLocaleString() }: Props) {
  const { viewMode } = useViewMode();
  // Times are sums of fractions, so two equal ones can differ a little
  const isLess = afterCut < original - 0.01;
  const isMore = afterCut > original + 0.01;
  if (!isLess && !isMore) return <span>{format(afterCut)}</span>;

  const color = isLess ? "text-red-700 dark:text-red-400" : "text-green-800 dark:text-green-400";
  const percent = original > 0 ? Math.round(Math.abs(1 - afterCut / original) * 100) : 0;
  return (
    <span>
      <span className={`font-medium ${color}`}>{format(afterCut)}</span>
      {viewMode !== "clean" && (
        <>
          <span className="text-stone-300 dark:text-stone-600"> / {format(original)}</span>
          {percent > 0 && <span className={`font-medium ${color}`}> {isLess ? "−" : "+"}{percent}%</span>}
        </>
      )}
    </span>
  );
}
