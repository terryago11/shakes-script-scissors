"use client";

import React, { useState } from "react";
import type { LineCounts } from "@/types/cut";
import type { Act } from "@/types/play";
import type { Actor, Cut, Project } from "@/types/project";
import type { EffectiveSceneEntry } from "@/lib/cuts/SceneSubdivisionUtils";
import type { MissingDirections as Missing, StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import { actorText } from "@/lib/ui/actorText";
import type { Metric } from "@/lib/ui/MetricContext";
import { countOf } from "@/lib/ui/textUtils";
import { UNCERTAIN_TIME } from "@/components/MissingDirections";
import { formatMeasure, measureScene, toggled, UNCAST_COLOR, type ActorGroup } from "./dashboardUtils";

interface Props {
  project: Project;
  activeCut: Cut;
  actorGroups: ActorGroup[];
  nameOf: (charId: string) => string;
  /** The rows: scenes in the order of this draft, each part of a divided one by itself */
  sceneEntries: EffectiveSceneEntry[];
  sceneActMap: Map<string, Act>;
  lineCounts: LineCounts;
  stageTime: StageTimeResult;
  /** By real scene ID */
  missingDirections: Map<string, Missing>;
  metric: Metric;
}

/** Scene ID → character ID → the lines, words or minutes that the cuts leave. A part of a scene has a row of its own. */
function buildCharSceneMatrix(
  sceneEntries: EffectiveSceneEntry[], metric: Metric, lineCounts: LineCounts, stageTime: StageTimeResult,
): Map<string, Map<string, number>> {
  const matrix = new Map(sceneEntries.map((entry) => [entry.id, new Map<string, number>()]));
  if (metric === "time") {
    for (const { characterId, scenes } of Object.values(stageTime.byCharacter)) {
      for (const { sceneId, minutes } of scenes) matrix.get(sceneId)!.set(characterId, minutes);
    }
    return matrix;
  }
  for (const { id: sceneId, units } of sceneEntries) {
    const row = matrix.get(sceneId)!;
    for (const speech of units.flatMap((unit) => lineCounts.byUnit[unit.id] ?? [])) {
      for (const charId of speech.effectiveSpeakers) {
        row.set(charId, (row.get(charId) ?? 0) + speech[metric].afterCut);
      }
    }
  }
  return matrix;
}

function numberStyle(actor: Actor | null): React.CSSProperties {
  return { backgroundColor: `${actor?.color ?? UNCAST_COLOR}20`, ...actorText(actor?.color) };
}

export default function DashboardMatrix({
  project,
  activeCut,
  actorGroups,
  nameOf,
  sceneEntries,
  sceneActMap,
  lineCounts,
  stageTime,
  missingDirections,
  metric,
}: Props) {
  // Row filter: scenes that contain at least one of these characters
  const [filterCharIds, setFilterCharIds] = useState(new Set<string>());
  // Column filter: only characters present in any of these scenes
  const [chosenSceneIds, setChosenSceneIds] = useState(new Set<string>());
  const [showHelp, setShowHelp] = useState(false);

  const matrix = buildCharSceneMatrix(sceneEntries, metric, lineCounts, stageTime);
  // They stay chosen in another draft, which may divide its scenes differently and lack some of them
  const filterSceneIds = new Set(sceneEntries.map((entry) => entry.id).filter((id) => chosenSceneIds.has(id)));

  function valueOf(charId: string, sceneId: string): number {
    return matrix.get(sceneId)?.get(charId) ?? 0;
  }

  function isUncertain(charId: string, { realSceneId }: EffectiveSceneEntry): boolean {
    return metric === "time" && Object.values(missingDirections.get(realSceneId) ?? {}).flat().includes(charId);
  }

  const isShown = (charId: string) =>
    filterSceneIds.size === 0 || [...filterSceneIds].some((sceneId) => valueOf(charId, sceneId) > 0);
  const shownGroups = actorGroups
    .map((group) => ({ ...group, shownIds: group.charIds.filter(isShown) }))
    .filter((group) => group.shownIds.length > 0);
  const columns = shownGroups.flatMap(({ actor, shownIds }) =>
    shownIds.map((charId, i) => ({ charId, actor, isGroupStart: i === 0 })));

  const rows = sceneEntries.filter((entry) =>
    filterCharIds.size === 0 || [...filterCharIds].some((charId) => valueOf(charId, entry.id) > 0));
  const totalOfScene = (entry: EffectiveSceneEntry) => measureScene(entry.id, metric, lineCounts, stageTime).afterCut;
  const grandTotal = rows.reduce((sum, entry) => sum + totalOfScene(entry), 0);

  function toggleCharacters(...charIds: string[]) {
    setFilterCharIds((ids) => toggled(ids, ...charIds));
  }

  function clearFilters() {
    setFilterCharIds(new Set());
    setChosenSceneIds(new Set());
  }

  const hasFilter = filterCharIds.size > 0 || filterSceneIds.size > 0;
  const filteredNames = [...filterCharIds].map(nameOf).join(", ");
  const about = filteredNames && ` for ${filteredNames}`;

  return (
    <div>
      {/* Toolbar: filter indicator + help */}
      <div className="flex items-center justify-between mb-3 gap-4 min-h-6">
        <div className="flex items-center gap-2 text-xs">
          {hasFilter ? (
            <>
              {filterCharIds.size > 0 && (
                <span className="text-muted">
                  Scenes with{" "}
                  <span className="font-medium">{filteredNames}</span>
                </span>
              )}
              {filterSceneIds.size > 0 && (
                <span className="text-muted">
                  {filterCharIds.size > 0 ? " · " : ""}Characters in{" "}
                  <span className="font-medium">{sceneEntries.filter((entry) => filterSceneIds.has(entry.id)).map((entry) => entry.title).join(", ")}</span>
                </span>
              )}
              <button
                onClick={clearFilters}
                className="text-muted hover:text-stone-800 dark:hover:text-stone-200 underline ml-1"
              >
                Clear
              </button>
            </>
          ) : (
            <span className="text-muted italic">
              Click columns or rows to filter
            </span>
          )}
        </div>

        {/* Help button */}
        <div className="relative shrink-0">
          <button
            onClick={() => setShowHelp((h) => !h)}
            className="text-xs text-muted hover:text-stone-800 dark:hover:text-stone-200 w-5 h-5 rounded-full border border-stone-300 dark:border-stone-600 flex items-center justify-center font-medium"
            title="How filtering works"
            aria-label="How filtering works"
          >
            ?
          </button>
          {showHelp && (
            <div className="absolute right-0 top-7 z-50 w-72 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg shadow-lg p-3 text-xs text-stone-600 dark:text-stone-300 space-y-1.5">
              <p><span className="font-medium">Character column</span> — filter to scenes where that character appears</p>
              <p><span className="font-medium">Actor header</span> — filter to scenes for all of that actor&apos;s characters</p>
              <p><span className="font-medium">Scene row label</span> — filter columns to characters in that scene</p>
              <p className="text-muted pt-0.5">Filters are additive (OR). Click again to remove.</p>
            </div>
          )}
        </div>
      </div>

      {/* Scrollable table wrapper — max-h enables sticky headers */}
      <div className="max-h-[70vh] overflow-auto">
        <table className="text-sm border-collapse w-full">
          <thead>
            {/* Row 1: Actor group spanning headers */}
            <tr>
              <th className="sticky left-0 top-0 z-40 bg-white dark:bg-stone-950 min-w-44 border-b border-stone-200 dark:border-stone-700 py-1" />
              {shownGroups.map(({ actor, charIds, shownIds }) => actor ? (
                <th
                  key={actor.id}
                  colSpan={shownIds.length}
                  className="text-actor sticky top-0 z-30 bg-white dark:bg-stone-950 py-1 px-2 text-xs font-semibold text-left border-l border-b border-stone-200 dark:border-stone-700 cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-800/50 select-none"
                  style={actorText(actor.color)}
                  onClick={() => toggleCharacters(...charIds)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleCharacters(...charIds); } }}
                  tabIndex={0}
                  role="button"
                  aria-label={`Filter to ${actor.name}'s scenes`}
                  title={`Click to filter to ${actor.name}'s scenes`}
                >
                  <div className="flex items-center justify-start gap-1">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: actor.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate max-w-24" title={actor.name}>{actor.name}</span>
                  </div>
                </th>
              ) : (
                <th
                  key="uncast"
                  colSpan={shownIds.length}
                  className="sticky top-0 z-30 bg-white dark:bg-stone-950 py-1 px-2 text-xs font-semibold text-left text-muted border-l border-b border-stone-200 dark:border-stone-700"
                >
                  Uncast
                </th>
              ))}
              <th className="sticky top-0 z-30 bg-white dark:bg-stone-950 py-1 px-2 text-xs font-semibold text-left text-muted border-l border-b border-stone-200 dark:border-stone-700">
                Total
              </th>
            </tr>

            {/* Row 2: Character headers (clickable to filter rows). It sticks a little under row 1, whose border scrolls away */}
            <tr className="border-b-2 border-stone-200 dark:border-stone-700">
              <th className="sticky left-0 top-[23px] z-40 bg-white dark:bg-stone-950 py-1.5 text-left text-xs font-semibold text-muted uppercase tracking-wider pr-4 min-w-44">
                Scene
              </th>
              {columns.map(({ charId, actor, isGroupStart }) => {
                const name = nameOf(charId);
                const isFiltered = filterCharIds.has(charId);
                return (
                  <th
                    key={charId}
                    className={`text-actor sticky top-[23px] z-20 py-1.5 px-2 text-xs font-medium text-center min-w-20 max-w-28 cursor-pointer select-none transition-colors ${
                      isGroupStart ? "border-l border-stone-200 dark:border-stone-700" : ""
                    } ${
                      isFiltered
                        ? "bg-amber-50 dark:bg-amber-950/50"
                        : "bg-white dark:bg-stone-950 hover:bg-stone-50 dark:hover:bg-stone-800/50"
                    }`}
                    style={actorText(actor?.color)}
                    onClick={() => toggleCharacters(charId)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleCharacters(charId); } }}
                    tabIndex={0}
                    role="button"
                    aria-label={`Filter to scenes with ${name}`}
                    title={`Click to filter to scenes with ${name}`}
                  >
                    <div className="flex flex-col items-center gap-0.5">
                      <span className="truncate block max-w-24" title={name}>{name}</span>
                      {isFiltered && (
                        <span className="text-amber-700 dark:text-amber-400 text-xs leading-none">▼</span>
                      )}
                    </div>
                  </th>
                );
              })}
              <th className="sticky top-[23px] z-20 bg-white dark:bg-stone-950 py-1.5 px-2 text-xs font-semibold text-center text-muted border-l border-stone-200 dark:border-stone-700 min-w-20">
                Total
              </th>
            </tr>
          </thead>

          <tbody>
            {rows.map((entry) => {
              const { realSceneId, scene, label } = entry;
              const act = sceneActMap.get(realSceneId)!;
              const { lines } = lineCounts.byScene[entry.id];
              const isCut = lines.original > 0 && lines.afterCut === 0;
              const isFiltered = filterSceneIds.has(entry.id);
              const note = project.sceneDescriptions?.[realSceneId] || project.actDescriptions?.[act.id];
              const pause = activeCut.pauses?.[`after:${entry.pauseAfter}`];
              const total = totalOfScene(entry);

              return (
                <React.Fragment key={entry.id}>
                  <tr
                    className={`border-b border-stone-100 dark:border-stone-800 transition-colors ${
                      isCut ? "" : "hover:bg-stone-50/70 dark:hover:bg-stone-800/50"
                    }`}
                  >
                    {/* Scene row label — clickable to filter columns */}
                    <td
                      className={`py-1.5 pr-4 sticky left-0 cursor-pointer select-none transition-colors ${
                        isFiltered
                          ? "bg-amber-50 dark:bg-amber-950/50"
                          : "bg-white dark:bg-stone-950 hover:bg-stone-50 dark:hover:bg-stone-800"
                      }`}
                      onClick={() => setChosenSceneIds((ids) => toggled(ids, entry.id))}
                      title="Click to filter columns to characters in this scene"
                    >
                      <div className="flex items-center gap-1.5 text-xs max-w-40">
                        <span className="text-muted shrink-0">{act.title}</span>
                        <span className="text-stone-300 dark:text-stone-600 shrink-0">·</span>
                        <span
                          className={`font-medium truncate ${
                            isFiltered
                              ? "text-amber-700 dark:text-amber-300"
                              : isCut ? "text-muted" : "text-stone-700 dark:text-stone-200"
                          } ${isCut ? "line-through" : ""}`}
                        >
                          {scene.title}
                        </span>
                        {label && (
                          <span className="shrink-0 text-[10px] font-bold text-amber-700 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/40 px-1 py-0.5 rounded leading-none">
                            {label}
                          </span>
                        )}
                      </div>
                      {note && <div className="text-[10px] text-muted truncate max-w-40 italic mt-0.5">{note}</div>}
                    </td>
                    {columns.map(({ charId, actor, isGroupStart }) => {
                      const value = valueOf(charId, entry.id);
                      const isPresent = value > 0;
                      const display = formatMeasure(value, metric);

                      return (
                        <td
                          key={charId}
                          className={`py-1.5 px-2 text-center border-r border-stone-50 dark:border-stone-900 ${
                            isGroupStart ? "border-l border-stone-100 dark:border-stone-800" : ""
                          }`}
                          title={
                            isPresent
                              ? `${nameOf(charId)}: ${metric === "time" ? `${display} on stage` : countOf(value, metric === "words" ? "word" : "line")}${isUncertain(charId, entry) ? `, ${UNCERTAIN_TIME}` : ""}`
                              : undefined
                          }
                        >
                          {isPresent ? (
                            <span
                              className="text-actor text-xs tabular-nums font-medium px-1.5 py-0.5 rounded whitespace-nowrap"
                              style={numberStyle(actor)}
                            >
                              {display}{isUncertain(charId, entry) && " ⚠"}
                            </span>
                          ) : (
                            <span className="text-stone-200 dark:text-stone-700 text-xs">·</span>
                          )}
                        </td>
                      );
                    })}
                    {/* Row total */}
                    <td className="py-1.5 px-2 text-center border-l border-stone-100 dark:border-stone-800">
                      {total > 0 ? (
                        <span className="text-xs tabular-nums font-semibold text-muted whitespace-nowrap">
                          {formatMeasure(total, metric)}
                        </span>
                      ) : (
                        <span className="text-stone-200 dark:text-stone-700 text-xs">·</span>
                      )}
                    </td>
                  </tr>
                  {pause && (
                    <tr>
                      <td colSpan={columns.length + 2} className="py-1 px-3">
                        <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded px-3 py-1">
                          <div className="sticky left-3 w-fit flex items-center gap-2">
                            <span>⏸</span>
                            <span className="font-medium">{pause.name}</span>
                            <span className="text-amber-700 dark:text-amber-400">{pause.minutes} min</span>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>

          {/* Totals footer row */}
          <tfoot>
            <tr className="border-t-2 border-stone-200 dark:border-stone-700 bg-stone-50/80 dark:bg-stone-900/80">
              <td className="py-1.5 pr-4 sticky left-0 bg-stone-50 dark:bg-stone-900 text-xs font-semibold text-muted uppercase tracking-wider">
                Total
              </td>
              {columns.map(({ charId, actor, isGroupStart }) => {
                const total = rows.reduce((sum, entry) => sum + valueOf(charId, entry.id), 0);

                return (
                  <td
                    key={charId}
                    className={`py-1.5 px-2 text-center border-r border-stone-100 dark:border-stone-800 ${
                      isGroupStart ? "border-l border-stone-200 dark:border-stone-700" : ""
                    }`}
                  >
                    {total > 0 ? (
                      <span
                        className="text-actor text-xs tabular-nums font-semibold px-1.5 py-0.5 rounded whitespace-nowrap"
                        style={numberStyle(actor)}
                      >
                        {formatMeasure(total, metric)}
                      </span>
                    ) : (
                      <span className="text-stone-300 dark:text-stone-600 text-xs">—</span>
                    )}
                  </td>
                );
              })}
              {/* Grand total */}
              <td className="py-1.5 px-2 text-center border-l border-stone-200 dark:border-stone-700">
                <span className="text-xs tabular-nums font-bold text-stone-600 dark:text-stone-300 whitespace-nowrap">
                  {grandTotal > 0 && formatMeasure(grandTotal, metric)}
                </span>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {rows.length === 0 && (
        <p className="mt-3 text-sm text-muted">
          {metric === "time"
            ? `No time on stage${about} in this draft.`
            : `No ${metric}${about} in this draft. Choose Time to see the scenes where someone is on stage without speaking.`}
        </p>
      )}
    </div>
  );
}
