"use client";

import type { Play } from "@/types/play";
import type { Actor, ActorAssignment, ProjectSettings } from "@/types/project";
import type { CountPair, LineCounts } from "@/types/cut";
import { DEFAULT_WPM } from "@/lib/cuts/onStage";
import { computeActorTime, type RunningTime, type StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import { formatMinutes } from "@/lib/ui/formatMinutes";
import { useMetric } from "@/lib/ui/MetricContext";
import { useViewMode } from "@/lib/ui/ViewModeContext";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import CountList, { type ScriptFilter } from "./CountList";
import type { CountRowData } from "./CountRow";

const METRICS = [["lines", "Lines"], ["words", "Words"], ["time", "Time"]] as const;
const TOTAL_TITLES = { lines: "Total Lines", words: "Total Words", time: "Running Time" };

/** What the panel shows of one metric */
interface Counts {
  total: CountPair;
  byActor: Record<string, CountPair>;
  byCharacter: Record<string, CountPair>;
}

function timeCounts(stageTime: StageTimeResult, assignments: ActorAssignment[]): Counts {
  const toPairs = (times: Record<string, RunningTime>) => Object.fromEntries(
    Object.entries(times).map(([id, time]): [string, CountPair] => [id, { original: time.originalMinutes, afterCut: time.minutes }])
  );
  return {
    // The play has no pauses, so they are no part of what was cut
    total: { original: stageTime.originalTotalMinutes, afterCut: stageTime.totalMinutes - stageTime.pauseMinutes },
    byActor: toPairs(computeActorTime(stageTime, assignments)),
    byCharacter: toPairs(stageTime.byCharacter),
  };
}

function MetricTabs({ isFocused }: { isFocused: boolean }) {
  const { metric, setMetric } = useMetric();
  return (
    <div className="flex gap-1 mb-5 p-0.5 bg-stone-100 dark:bg-stone-800 rounded-md" title={isFocused ? "Showing counts for focused scene only" : undefined}>
      {METRICS.map(([id, label]) => (
        <button
          key={id}
          onClick={() => setMetric(id)}
          className={`flex-1 text-xs py-1 px-2 rounded transition-colors font-medium ${
            metric === id ? "bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 shadow-sm" : "text-muted hover:text-stone-800 dark:hover:text-stone-200"
          }`}
        >
          {id !== "lines" ? label : (
            <span className="flex items-center justify-center gap-0.5">
              {label}
              <span className="relative group/linetip" onClick={(e) => e.stopPropagation()}>
                <span className="text-[9px] cursor-help border border-current rounded-full w-3 h-3 inline-flex items-center justify-center leading-none">?</span>
                <span className="absolute top-full left-0 mt-1 hidden group-hover/linetip:block w-52 max-w-[min(13rem,calc(100vw-1rem))] bg-stone-800 text-white text-[10px] leading-snug rounded px-2 py-1.5 whitespace-normal z-50 shadow-lg pointer-events-none text-left font-normal normal-case tracking-normal">
                  Each kept line counts as 1. When two characters share a line, it counts once for each. A line that a stage direction interrupts, or that you split, still counts as 1.
                </span>
              </span>
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

interface Props {
  play: Play;
  lineCounts: LineCounts;
  stageTime: StageTimeResult;
  actors: Actor[];
  assignments: ActorAssignment[];
  settings?: ProjectSettings;
  /** Cut-level character display-name aliases */
  characterAliases?: Record<string, string>;
  /** Everyone whose speeches the script shows, also outside the scene in focus */
  speakers: Set<string>;
  filter: ScriptFilter;
  onFilterCharacter: (characterId: string | null) => void;
  onFilterActor: (actorId: string | null) => void;
  /** When true, the counts are those of a focused scene — show a label */
  isFocused: boolean;
}

export default function LineCountPanel({
  play, lineCounts, stageTime, actors, assignments, settings, characterAliases, speakers, filter, onFilterCharacter, onFilterActor, isFocused,
}: Props) {
  const { metric } = useMetric();
  const { viewMode } = useViewMode();
  const isClean = viewMode === "clean";
  const isTime = metric === "time";

  const counts: Counts = isTime ? timeCounts(stageTime, assignments) : metric === "words" ? lineCounts.words : lineCounts;
  const format = isTime ? formatMinutes : (value: number) => value.toLocaleString();
  const { total } = counts;
  const percentCut = total.original > 0 ? Math.round((1 - total.afterCut / total.original) * 100) : 0;
  const showsOriginal = !isClean && (!isTime || total.afterCut < total.original - 0.01);

  const nameOf = (characterId: string) => resolveCharacterName(characterId, characterAliases, play.castList);
  const charactersOf = (actorId: string) => assignments.filter((a) => a.actorId === actorId).map((a) => a.characterId);

  // Actors who are never on stage have no time
  const actorRows = actors.filter((actor) => counts.byActor[actor.id]).map((actor): CountRowData => ({
    id: actor.id,
    name: actor.name,
    counts: counts.byActor[actor.id],
    actor: {
      color: actor.color,
      characters: charactersOf(actor.id).filter((id) => !isTime || counts.byCharacter[id]).map(nameOf).join(", "),
    },
    isSilent: !charactersOf(actor.id).some((id) => speakers.has(id)),
  }));

  // Groups such as "Messengers" are on stage too, but not in the cast list
  const characterIds = isTime
    ? Object.keys(counts.byCharacter)
    : play.castList.map((c) => c.id).filter((id) => {
      const count = counts.byCharacter[id];
      // Someone with no lines in the play can be given some
      return count && (count.original > 0 || count.afterCut > 0);
    });
  const characterRows = characterIds.map((id): CountRowData => ({
    id,
    name: nameOf(id),
    counts: counts.byCharacter[id],
    isSilent: !speakers.has(id),
  }));

  const largestFirst = (part: keyof CountPair) => (a: CountRowData, b: CountRowData) => b.counts[part] - a.counts[part];
  if (isTime) actorRows.sort(largestFirst("afterCut")); // otherwise in the order of the project
  characterRows.sort(largestFirst(isTime ? "afterCut" : "original"));

  return (
    <div className="p-4">
      <MetricTabs isFocused={isFocused} />
      {isFocused && (
        <div className="mb-4 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded px-2 py-1">
          Scene focus — counts scoped to this scene
        </div>
      )}

      <div className="mb-5">
        <div className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">{TOTAL_TITLES[metric]}</div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold text-stone-800 dark:text-stone-100">
            {format(isTime ? stageTime.totalMinutes : total.afterCut)}
          </span>
          {showsOriginal && <span className="text-sm text-muted">/ {format(total.original)}</span>}
        </div>
        {!isClean && percentCut > 0 && (
          <div className="mt-1 text-xs text-red-700 dark:text-red-400 font-medium">{isTime && "−"}{percentCut}% cut</div>
        )}
        {isTime ? (
          <>
            {stageTime.pauseMinutes > 0 && (
              <div className="mt-1 text-xs text-amber-700 dark:text-amber-400">incl. {formatMinutes(stageTime.pauseMinutes)} pauses</div>
            )}
            <div className="text-xs text-muted mt-1">at {settings?.wordsPerMinute ?? DEFAULT_WPM} wpm</div>
          </>
        ) : (
          <div className="mt-2 h-1.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-400 rounded-full transition-all"
              style={{ width: `${total.original > 0 ? (total.afterCut / total.original) * 100 : 100}%` }}
            />
          </div>
        )}
        <p className="mt-2 text-[10px] text-muted">Click an actor or character to filter the script view.</p>
      </div>

      <CountList type="actor" title={isTime ? "On Stage By Actor" : "By Actor"} rows={actorRows} isTime={isTime} format={format} filter={filter} onFilter={onFilterActor} />
      <CountList type="character" title={isTime ? "On Stage By Character" : "By Character"} rows={characterRows} isTime={isTime} format={format} filter={filter} onFilter={onFilterCharacter} />
    </div>
  );
}
