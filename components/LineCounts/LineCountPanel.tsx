"use client";

import type { Play } from "@/types/play";
import type { Actor, ActorAssignment, ProjectSettings } from "@/types/project";
import type { LineCounts } from "@/types/cut";
import { DEFAULT_WPM } from "@/lib/cuts/onStage";
import { computeActorTime, type StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import { formatMinutes } from "@/lib/ui/formatMinutes";
import { useMetric } from "@/lib/ui/MetricContext";
import { useViewMode } from "@/lib/ui/ViewModeContext";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import CharacterRow from "./CharacterRow";
import ActorRow from "./ActorRow";
import CountChange from "./CountChange";


type FilterState = { type: "character"; id: string } | { type: "actor"; id: string } | null;

interface Props {
  play: Play;
  lineCounts: LineCounts;
  actors: Actor[];
  assignments: ActorAssignment[];
  filter?: FilterState;
  onFilterCharacter?: (characterId: string | null) => void;
  onFilterActor?: (actorId: string | null) => void;
  stageTime?: StageTimeResult;
  settings?: ProjectSettings;
  /** When true, lineCounts is scoped to a focused scene — show a label */
  isFocused?: boolean;
  /** Cut-level character display-name aliases */
  characterAliases?: Record<string, string>;
}

export default function LineCountPanel({
  play, lineCounts, actors, assignments, filter, onFilterCharacter, onFilterActor,
  stageTime, settings, isFocused, characterAliases,
}: Props) {
  const { metric, setMetric } = useMetric();
  const { viewMode } = useViewMode();
  const isClean = viewMode === "clean";

  const { total, byCharacter, byActor } = lineCounts;
  const wordTotal = lineCounts.words.total;
  const wordByCharacter = lineCounts.words.byCharacter;
  const wordByActor = lineCounts.words.byActor;

  const activeCounts = metric === "words"
    ? { total: wordTotal, byCharacter: wordByCharacter, byActor: wordByActor }
    : { total, byCharacter, byActor };

  const pct = activeCounts.total.original > 0
    ? Math.round((1 - activeCounts.total.afterCut / activeCounts.total.original) * 100)
    : 0;

  function handleCharacterClick(characterId: string) {
    onFilterCharacter?.(filter?.type === "character" && filter.id === characterId ? null : characterId);
  }

  function handleActorClick(actorId: string) {
    onFilterActor?.(filter?.type === "actor" && filter.id === actorId ? null : actorId);
  }

  // Tab row (shared across both view states)
  const tabRow = (
    <div className="flex gap-1 mb-5 p-0.5 bg-stone-100 dark:bg-stone-800 rounded-md" title={isFocused ? "Showing counts for focused scene only" : undefined}>
      <button
        onClick={() => setMetric("lines")}
        className={`flex-1 text-xs py-1 px-2 rounded transition-colors font-medium ${
          metric === "lines" ? "bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 shadow-sm" : "text-muted hover:text-stone-800 dark:hover:text-stone-200"
        }`}
      >
        <span className="flex items-center justify-center gap-0.5">
          Lines
          <span className="relative group/linetip" onClick={(e) => e.stopPropagation()}>
            <span className="text-[9px] cursor-help border border-current rounded-full w-3 h-3 inline-flex items-center justify-center leading-none">?</span>
            <span className="absolute top-full left-0 mt-1 hidden group-hover/linetip:block w-52 max-w-[min(13rem,calc(100vw-1rem))] bg-stone-800 text-white text-[10px] leading-snug rounded px-2 py-1.5 whitespace-normal z-50 shadow-lg pointer-events-none text-left font-normal normal-case tracking-normal">
              Each kept line counts as 1. When two characters share a line, it counts once for each. A line that a stage direction interrupts, or that you split, still counts as 1.
            </span>
          </span>
        </span>
      </button>
      <button
        onClick={() => setMetric("words")}
        className={`flex-1 text-xs py-1 px-2 rounded transition-colors font-medium ${
          metric === "words" ? "bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 shadow-sm" : "text-muted hover:text-stone-800 dark:hover:text-stone-200"
        }`}
      >
        Words
      </button>
      {stageTime && (
        <button
          onClick={() => setMetric("time")}
          className={`flex-1 text-xs py-1 px-2 rounded transition-colors font-medium ${
            metric === "time" ? "bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 shadow-sm" : "text-muted hover:text-stone-800 dark:hover:text-stone-200"
          }`}
        >
          Time
        </button>
      )}
    </div>
  );

  // ── Time tab ────────────────────────────────────────────────────────────────
  if (metric === "time" && stageTime) {
    const byCharList = Object.values(stageTime.byCharacter)
      .sort((a, b) => b.minutes - a.minutes);
    // Use the max of cut or original for bar scaling (cut can exceed original if chars were added)
    const maxMinutesForBar = Math.max(
      byCharList[0]?.minutes ?? 0,
      byCharList[0]?.originalMinutes ?? 0,
      1
    );
    // The play has no pauses, so they are no part of what was cut
    const playingMinutes = stageTime.totalMinutes - stageTime.pauseMinutes;
    const hasCuts = playingMinutes < stageTime.originalTotalMinutes - 0.01;
    const cutPercent = Math.round((1 - playingMinutes / stageTime.originalTotalMinutes) * 100);

    const actorTime = computeActorTime(stageTime, assignments);
    const byActorTimeList = actors
      .flatMap((actor) => actorTime[actor.id] ? [{ actor, ...actorTime[actor.id] }] : [])
      .sort((a, b) => b.minutes - a.minutes);
    const maxActorMinutes = Math.max(
      byActorTimeList[0]?.minutes ?? 0,
      byActorTimeList[0]?.originalMinutes ?? 0,
      1
    );

    return (
      <div className="p-4">
        {tabRow}
        {isFocused && (
          <div className="mb-4 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded px-2 py-1">
            Scene focus — counts scoped to this scene
          </div>
        )}

        {/* Running time total */}
        <div className="mb-5">
          <div className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">
            Running Time
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-stone-800 dark:text-stone-100">
              {formatMinutes(stageTime.totalMinutes)}
            </span>
            {!isClean && hasCuts && (
              <span className="text-sm text-muted">
                / {formatMinutes(stageTime.originalTotalMinutes)}
              </span>
            )}
          </div>
          {!isClean && cutPercent > 0 && (
            <div className="mt-1 text-xs text-red-700 dark:text-red-400 font-medium">
              −{cutPercent}% cut
            </div>
          )}
          {stageTime.pauseMinutes > 0 && (
            <div className="mt-1 text-xs text-amber-700 dark:text-amber-400">
              incl. {formatMinutes(stageTime.pauseMinutes)} pauses
            </div>
          )}
          <div className="text-xs text-muted mt-1">
            at {settings?.wordsPerMinute ?? DEFAULT_WPM} wpm
          </div>
        </div>

        {/* By Actor */}
        {byActorTimeList.length > 0 && (
          <div className="mb-5">
            <div className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">
              On Stage By Actor
            </div>
            <div className="space-y-2">
              {byActorTimeList.map(({ actor, minutes, originalMinutes }) => {
                const pctBar = (minutes / maxActorMinutes) * 100;
                const origPctBar = (originalMinutes / maxActorMinutes) * 100;
                const actorHasCuts = minutes < originalMinutes - 0.01;
                const actorHasAdded = minutes > originalMinutes + 0.01;
                const charNames = assignments
                  .filter((a) => a.actorId === actor.id && stageTime.byCharacter[a.characterId])
                  .map((a) => resolveCharacterName(a.characterId, characterAliases, play.castList))
                  .join(", ");
                return (
                  <div key={actor.id}>
                    <div className="flex items-baseline justify-between text-xs mb-0.5">
                      <div className="flex items-center gap-1.5 min-w-0 mr-2">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: actor.color }}
                        />
                        <span className="text-stone-600 dark:text-stone-300 truncate">{actor.name}</span>
                      </div>
                      <span className="text-muted shrink-0 tabular-nums">
                        <CountChange original={originalMinutes} afterCut={minutes} format={formatMinutes} />
                      </span>
                    </div>
                    <div className="h-1 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden relative">
                      {!isClean && (actorHasCuts || actorHasAdded) && (
                        <div
                          className="absolute h-full bg-stone-200 dark:bg-stone-700 rounded-full"
                          style={{ width: `${origPctBar}%` }}
                        />
                      )}
                      <div
                        className="absolute h-full rounded-full transition-all"
                        style={{ width: `${pctBar}%`, backgroundColor: actor.color }}
                      />
                    </div>
                    {charNames && (
                      <div className="text-xs text-muted mt-0.5 truncate">{charNames}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* By Character */}
        <div>
          <div className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">
            On Stage By Character
          </div>
          <div className="space-y-2">
            {byCharList.map(({ characterId, minutes, originalMinutes }) => {
              const charName = resolveCharacterName(characterId, characterAliases, play.castList);
              const pctBar = (minutes / maxMinutesForBar) * 100;
              const origPctBar = (originalMinutes / maxMinutesForBar) * 100;
              const charHasCuts = minutes < originalMinutes - 0.01;
              const charHasAdded = minutes > originalMinutes + 0.01;
              const barColor = charHasAdded ? "bg-green-500" : charHasCuts ? "bg-red-400" : "bg-amber-400";
              return (
                <div key={characterId}>
                  <div className="flex items-baseline justify-between text-xs mb-0.5">
                    <span className="text-stone-600 dark:text-stone-300 truncate mr-2">{charName}</span>
                    <span className="text-muted shrink-0 tabular-nums">
                      <CountChange original={originalMinutes} afterCut={minutes} format={formatMinutes} />
                    </span>
                  </div>
                  <div className="h-1 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden relative">
                    {!isClean && (charHasCuts || charHasAdded) && (
                      <div
                        className="absolute h-full bg-stone-200 dark:bg-stone-700 rounded-full"
                        style={{ width: `${origPctBar}%` }}
                      />
                    )}
                    <div
                      className={`absolute h-full rounded-full transition-all ${barColor}`}
                      style={{ width: `${pctBar}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {byCharList.length === 0 && (
              <p className="text-xs text-muted">No stage time data yet.</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── Lines / Words tabs ──────────────────────────────────────────────────────
  return (
    <div className="p-4">
      {tabRow}
      {isFocused && (
        <div className="mb-4 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded px-2 py-1">
          Scene focus — counts scoped to this scene
        </div>
      )}

      {/* Total */}
      <div className="mb-5">
        <div className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">
          Total {metric === "lines" ? "Lines" : "Words"}
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold text-stone-800 dark:text-stone-100">{activeCounts.total.afterCut.toLocaleString()}</span>
          {!isClean && (
            <span className="text-sm text-muted">/ {activeCounts.total.original.toLocaleString()}</span>
          )}
        </div>
        {!isClean && pct > 0 && (
          <div className="mt-1 text-xs text-red-700 dark:text-red-400 font-medium">{pct}% cut</div>
        )}
        <div className="mt-2 h-1.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-amber-400 rounded-full transition-all"
            style={{ width: `${activeCounts.total.original > 0 ? (activeCounts.total.afterCut / activeCounts.total.original) * 100 : 100}%` }}
          />
        </div>
        {(onFilterActor || onFilterCharacter) && (
          <p className="mt-2 text-[10px] text-muted">
            Click an actor or character to filter the script view.
          </p>
        )}
      </div>

      {/* By Actor */}
      {actors.length > 0 && (
        <div className="mb-5">
          <div className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">
            By Actor
            {filter?.type === "actor" && (
              <button onClick={() => onFilterActor?.(null)} className="ml-2 normal-case font-normal text-amber-700 dark:text-amber-400 hover:text-amber-900 dark:hover:text-amber-200">
                Clear filter
              </button>
            )}
          </div>
          <div className="space-y-2">
            {actors.map((actor) => {
              const isFiltered = filter?.type === "actor" && filter.id === actor.id;
              return (
                <ActorRow
                  key={actor.id}
                  actor={actor}
                  counts={activeCounts.byActor[actor.id]}
                  charNames={activeCounts.byActor[actor.id].characters.map((id) => resolveCharacterName(id, characterAliases, play.castList)).join(", ")}
                  isFiltered={isFiltered}
                  onClick={onFilterActor ? () => handleActorClick(actor.id) : undefined}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* By Character */}
      <div>
        <div className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">
          By Character
          {filter?.type === "character" && (
            <button onClick={() => onFilterCharacter?.(null)} className="ml-2 normal-case font-normal text-amber-700 dark:text-amber-400 hover:text-amber-900 dark:hover:text-amber-200">
              Clear filter
            </button>
          )}
        </div>
        <div className="space-y-1">
          {play.castList
            .filter((c) => {
              const counts = activeCounts.byCharacter[c.id];
              // Someone with no lines in the play can be given some
              return counts && (counts.original > 0 || counts.afterCut > 0);
            })
            .sort((a, b) => (activeCounts.byCharacter[b.id]?.original ?? 0) - (activeCounts.byCharacter[a.id]?.original ?? 0))
            .map((char) => (
              <CharacterRow
                key={char.id}
                character={char}
                counts={activeCounts.byCharacter[char.id] || { original: 0, afterCut: 0 }}
                isFiltered={filter?.type === "character" && filter.id === char.id}
                onClick={onFilterCharacter ? () => handleCharacterClick(char.id) : undefined}
                displayName={resolveCharacterName(char.id, characterAliases, play.castList)}
              />
            ))}
        </div>
      </div>
    </div>
  );
}
