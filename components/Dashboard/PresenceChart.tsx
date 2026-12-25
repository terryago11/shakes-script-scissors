"use client";

import { useState } from "react";
import type { Play } from "@/types/play";
import type { LineCounts } from "@/types/cut";
import type { Actor, ActorAssignment } from "@/types/project";
import type { EffectiveSceneEntry } from "@/lib/cuts/SceneSubdivisionUtils";
import { buildPresence, type SpeechBar } from "@/lib/cuts/presence";
import { actorText } from "@/lib/ui/actorText";
import { countOf } from "@/lib/ui/textUtils";
import { groupByActor, toggled, UNCAST_COLOR } from "./dashboardUtils";

interface Props {
  play: Play;
  byUnit: LineCounts["byUnit"];
  sceneEntries: EffectiveSceneEntry[];
  actors: Actor[];
  assignments: ActorAssignment[];
  /** Characters who are no longer in the draft: they have no row */
  gone: Set<string>;
  nameOf: (charId: string) => string;
}

export default function PresenceChart({
  play,
  byUnit,
  sceneEntries,
  actors,
  assignments,
  gone,
  nameOf,
}: Props) {
  const [selectedCharIds, setSelectedCharIds] = useState<Set<string>>(new Set());
  const [chosenSceneIds, setChosenSceneIds] = useState<Set<string>>(new Set());
  // They stay chosen in another draft, which may divide its scenes differently and lack some of them
  const selectedSceneIds = new Set(sceneEntries.map((entry) => entry.id).filter((id) => chosenSceneIds.has(id)));

  function toggleChars(...charIds: string[]) {
    setSelectedCharIds((ids) => toggled(ids, ...charIds));
  }

  function toggleScene(sceneId: string) {
    setChosenSceneIds((ids) => toggled(ids, sceneId));
  }

  function clearFilters() {
    setSelectedCharIds(new Set());
    setChosenSceneIds(new Set());
  }

  const actorOf = new Map(assignments.map((a) => [a.characterId, actors.find((actor) => actor.id === a.actorId)]));

  const { scenes, acts, totalLines } = buildPresence(play, sceneEntries, byUnit);

  const charSpeeches = new Map<string, SpeechBar[]>();
  for (const bar of scenes.flatMap((scene) => scene.bars)) {
    for (const charId of bar.charIds) charSpeeches.set(charId, [...(charSpeeches.get(charId) ?? []), bar]);
  }

  const present = new Set([...charSpeeches.keys()].filter((id) => !gone.has(id)));
  const actorGroups = groupByActor(present, play.castList, actors, assignments);

  // ── Scene → character membership (for scene filter) ───────────────────────
  const sceneToCharIds = new Map(scenes.map(({ id, bars }) => [id, new Set(bars.flatMap((bar) => bar.charIds))]));

  // ── Places on the axis of Panel 1 ─────────────────────────────────────────
  const percent = (lines: number) => (lines / totalLines) * 100;
  const tickStep = totalLines <= 500 ? 100 : totalLines <= 1000 ? 200 : 500;
  const ticks = Array.from({ length: Math.floor(totalLines / tickStep) }, (_, i) => (i + 1) * tickStep);

  const maxSceneLines = Math.max(...scenes.map((scene) => scene.lines));

  /** Solid for the share of the speech that is left, faint for the rest */
  function barFill(bar: SpeechBar, color: string): string {
    const kept = (bar.keptLines / bar.lines) * 100;
    return `linear-gradient(to right, ${color}d1 ${kept}%, ${color}26 ${kept}%)`;
  }

  function barTitle(bar: SpeechBar): string {
    const lines = countOf(bar.lines, "line");
    const left = bar.keptLines === 0 ? `${lines} (cut)` : bar.keptLines < bar.lines ? `${bar.keptLines} of ${lines} left` : lines;
    return `${bar.charIds.map(nameOf).join(" & ")} · ${bar.sceneLabel} · ${left}`;
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-10">
      {/* ── Panel 1: Play-level swimlane ───────────────────────────────── */}
      <div>
        <div className="flex items-center gap-3 mb-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
            By line number
          </h3>
          {(selectedCharIds.size > 0 || selectedSceneIds.size > 0) && (
            <button
              onClick={clearFilters}
              className="text-xs text-muted underline hover:text-stone-800 dark:hover:text-stone-200"
            >
              Clear filters
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <div className="relative" style={{ minWidth: "560px" }}>
            {/* Act dividers — rendered behind rows */}
            <div className="absolute inset-0 pointer-events-none" style={{ top: "1.5rem" }}>
              {acts.map(({ start }) => (
                <div
                  key={start}
                  className="absolute top-0 bottom-5 border-l border-stone-200 dark:border-stone-700"
                  style={{ left: `calc(7.5rem + (100% - 7.5rem) * ${start / totalLines})` }}
                />
              ))}
            </div>

            {/* Act header row */}
            <div className="flex items-stretch gap-2 mb-1">
              {/* Spacer matching name column */}
              <div className="w-28 shrink-0" />
              {/* Act spans */}
              <div className="flex-1 relative h-5 overflow-hidden rounded">
                {acts.map(({ act, start, lines }) => (
                  <div
                    key={start}
                    className="absolute inset-y-0 text-[10px] leading-4 font-semibold text-muted bg-stone-100 dark:bg-stone-800 px-1.5 py-0.5 border-r border-white dark:border-stone-950 truncate"
                    style={{ left: `${percent(start)}%`, width: `${percent(lines)}%` }}
                    title={act.title}
                  >
                    {act.title}
                  </div>
                ))}
              </div>
            </div>

            {/* Actor → character rows */}
            {actorGroups.map(({ actor, charIds }) => (
              <div key={actor?.id ?? "uncast"} className="mb-2">
                {/* Actor header */}
                <div
                  className="text-actor text-[10px] font-semibold uppercase tracking-wide mb-0.5 pl-1"
                  style={{ ...actorText(actor?.color), paddingLeft: "calc(7rem + 0.5rem + 2px)" }}
                >
                  {actor?.name ?? "Uncast"}
                </div>

                {/* Character swimlanes */}
                {charIds.map((charId) => {
                  const color = actor?.color ?? UNCAST_COLOR;
                  const speeches = charSpeeches.get(charId) ?? [];
                  const dimmed =
                    (selectedCharIds.size > 0 && !selectedCharIds.has(charId)) ||
                    (selectedSceneIds.size > 0 && ![...selectedSceneIds].some((sid) => sceneToCharIds.get(sid)?.has(charId)));
                  return (
                    <div
                      key={charId}
                      className="flex items-center mb-px gap-2"
                      style={{ opacity: dimmed ? 0.2 : 1, transition: "opacity 0.15s" }}
                    >
                      {/* Name label — clickable filter */}
                      <button
                        className="text-actor w-28 shrink-0 text-right text-xs truncate pr-1 hover:underline cursor-pointer bg-transparent border-0 p-0"
                        style={{ ...actorText(actor?.color), fontWeight: selectedCharIds.has(charId) ? 700 : 400 }}
                        title={`Filter to ${nameOf(charId)}`}
                        aria-label={`Filter to ${nameOf(charId)}`}
                        onClick={() => toggleChars(charId)}
                      >
                        {nameOf(charId)}
                      </button>

                      {/* Track */}
                      <div className="flex-1 relative h-4 bg-stone-100 dark:bg-stone-800 rounded overflow-hidden">
                        {speeches.map((bar) => (
                          <div
                            key={bar.id}
                            className="absolute top-0 h-full"
                            style={{ left: `${percent(bar.start)}%`, width: `${Math.max(0.2, percent(bar.lines))}%`, background: barFill(bar, color) }}
                            title={barTitle(bar)}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}

            {/* X-axis ticks */}
            <div className="flex items-center mt-1" style={{ paddingLeft: "7.5rem" }}>
              <div className="flex-1 relative h-4 border-t border-stone-200 dark:border-stone-700">
                {ticks.map((tick) => (
                  <span
                    key={tick}
                    className="absolute top-0.5 text-[9px] text-muted -translate-x-1/2"
                    style={{ left: `${percent(tick)}%` }}
                  >
                    {tick}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Panel 2: Scene-level strips ────────────────────────────────── */}
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted mb-3">
          By scene
        </h3>
        <div className="space-y-px">
          {scenes.map(({ id, label, bars, lines }) => {
            const sceneSelected = selectedSceneIds.has(id);
            const sceneDimmed = selectedSceneIds.size > 0 && !sceneSelected;
            return (
              <div
                key={id}
                className="flex items-center gap-2"
                style={{ opacity: sceneDimmed ? 0.25 : 1, transition: "opacity 0.15s" }}
              >
                {/* Scene label — clickable filter */}
                <button
                  className={`w-36 shrink-0 text-xs truncate text-right bg-transparent border-0 p-0 cursor-pointer hover:underline ${sceneSelected ? "font-bold text-stone-700 dark:text-stone-100" : ""}`}
                  title={`Filter to ${label}`}
                  aria-label={`Filter to ${label}`}
                  onClick={() => toggleScene(id)}
                >
                  {label}
                </button>

                {/* Speech strip — width proportional to scene vs longest scene */}
                <div
                  className="flex h-5 rounded overflow-hidden bg-stone-100 dark:bg-stone-800"
                  style={{ width: `${(lines / maxSceneLines) * 100}%` }}
                >
                  {bars.map((bar) => {
                    const color = actorOf.get(bar.charIds[0])?.color ?? UNCAST_COLOR;
                    const dimmed = selectedCharIds.size > 0 && !bar.charIds.some((id) => selectedCharIds.has(id));
                    return (
                      <div
                        key={bar.id}
                        className="h-full shrink-0 cursor-pointer"
                        style={{
                          width: `${(bar.lines / lines) * 100}%`,
                          minWidth: "3px",
                          background: barFill(bar, color),
                          opacity: dimmed ? 0.1 : 1,
                          transition: "opacity 0.15s",
                        }}
                        title={barTitle(bar)}
                        onClick={() => toggleChars(...bar.charIds)}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
