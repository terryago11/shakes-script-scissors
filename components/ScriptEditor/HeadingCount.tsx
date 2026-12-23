import type { CountPair } from "@/types/cut";
import CountChange from "@/components/LineCounts/CountChange";
import { formatMinutes } from "@/lib/ui/formatMinutes";
import { useMetric } from "@/lib/ui/MetricContext";

/** The lines, words or minutes of an act or a scene, beside its heading. `counts` are of the metric in use. */
export default function HeadingCount({ className, ...counts }: CountPair & { className: string }) {
  const { metric, wpm } = useMetric();
  return (
    <span className={`text-xs text-stone-400 tabular-nums ${className}`}>
      <CountChange {...counts} format={metric === "time" ? (minutes) => formatMinutes(minutes, "m") : undefined} />{" "}
      <span className="text-stone-300 dark:text-stone-600">{metric === "time" ? `@ ${wpm}wpm` : metric}</span>
    </span>
  );
}
