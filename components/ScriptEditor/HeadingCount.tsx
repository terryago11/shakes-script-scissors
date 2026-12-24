import type { CountPair } from "@/types/cut";
import CountChange from "@/components/LineCounts/CountChange";
import { formatMinutes } from "@/lib/ui/formatMinutes";
import { useMetric } from "@/lib/ui/MetricContext";
import { useViewMode } from "@/lib/ui/ViewModeContext";

/** The lines, words or minutes of an act or a scene, beside its heading. `counts` are of the metric in use. */
export default function HeadingCount({ className, ...counts }: CountPair & { className: string }) {
  const { metric, wpm } = useMetric();
  const { viewMode } = useViewMode();
  // After "3 / 1" the word goes with the second number, which the clean view does not show
  const isOne = (viewMode === "clean" ? counts.afterCut : counts.original) === 1;
  return (
    <span className={`text-xs text-stone-400 tabular-nums ${className}`}>
      <CountChange {...counts} format={metric === "time" ? (minutes) => formatMinutes(minutes, "m") : undefined} />{" "}
      <span className="text-stone-300 dark:text-stone-600">{metric === "time" ? `@ ${wpm}wpm` : isOne ? metric.slice(0, -1) : metric}</span>
    </span>
  );
}
