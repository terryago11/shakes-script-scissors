import type { ScriptLine } from "@/lib/cuts/scriptView";
import { useViewMode } from "@/lib/ui/ViewModeContext";

/** The number beside every fifth line. The Standard view counts the lines of the uncut text, other views what is left. */
export default function LineNumber({ line }: { line: ScriptLine }) {
  const { viewMode, showLineNumbers } = useViewMode();
  const number = viewMode === "standard" ? line.originalNumber : line.keptNumber;
  if (!showLineNumbers || number === null || number % 5 !== 0) return null;
  return (
    <span className="text-sm text-stone-700 dark:text-stone-300 tabular-nums select-none shrink-0 font-normal not-italic leading-none">
      {number}
    </span>
  );
}
