import type { LineCounts } from "@/types/cut";
import type { StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import { actorText } from "@/lib/ui/actorText";
import type { Metric } from "@/lib/ui/MetricContext";
import { formatMeasure, UNCAST_COLOR, type ActorGroup } from "./dashboardUtils";

interface Props {
  actorGroups: ActorGroup[];
  nameOf: (charId: string) => string;
  lineCounts: LineCounts;
  stageTime: StageTimeResult;
  metric: Metric;
}

/** What the cuts leave of each part, the largest first */
export default function BarChart({ actorGroups, nameOf, lineCounts, stageTime, metric }: Props) {
  function totalOf(charId: string): number {
    // Added up by scene, as in the Matrix: `minutes` can differ in the last digit, which changes the order of equal bars
    if (metric === "time") return stageTime.byCharacter[charId]?.scenes.reduce((sum, scene) => sum + scene.minutes, 0) ?? 0;
    const { byCharacter } = metric === "words" ? lineCounts.words : lineCounts;
    return byCharacter[charId].afterCut;
  }
  const bars = actorGroups
    .flatMap(({ actor, charIds }) => charIds.map((charId) => ({ actor, charId, total: totalOf(charId) })))
    .filter((bar) => bar.total > 0)
    .sort((a, b) => b.total - a.total);

  return (
    <div className="max-w-2xl space-y-1.5">
      {bars.map(({ actor, charId, total }) => (
        <div key={charId} className="flex items-center gap-3">
          <div
            className="text-actor text-xs font-medium text-right shrink-0 w-28 truncate"
            style={actorText(actor?.color)}
            title={nameOf(charId)}
          >
            {nameOf(charId)}
          </div>
          <div className="flex-1 h-5 bg-stone-100 dark:bg-stone-800 rounded overflow-hidden">
            <div
              className="h-full rounded transition-all"
              style={{ width: `${(total / bars[0].total) * 100}%`, backgroundColor: `${actor?.color ?? UNCAST_COLOR}80` }}
            />
          </div>
          <div
            className="text-actor text-xs tabular-nums font-semibold shrink-0 w-14 text-right whitespace-nowrap"
            style={actorText(actor?.color)}
          >
            {formatMeasure(total, metric)}
          </div>
          <div className="text-xs text-muted shrink-0 w-24 truncate">{actor?.name}</div>
        </div>
      ))}
      {bars.length === 0 && <p className="text-sm text-muted py-4">No data to display.</p>}
    </div>
  );
}
