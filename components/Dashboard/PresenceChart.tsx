"use client";

import { useState } from "react";
import type { Act, Character, Play, Speech } from "@/types/play";
import type { LineCounts } from "@/types/cut";
import type { Actor, ActorAssignment } from "@/types/project";
import type { EffectiveSceneEntry } from "@/lib/cuts/SceneSubdivisionUtils";
import { resolveCharacterName } from "@/lib/project/projectUtils";

/** One speech as a bar: how long it was, and how much of it is left */
interface SpeechBar {
  id: string;
  /** Who speaks it in this cut */
  charIds: string[];
  ftln: number;
  lines: number;
  keptLines: number;
  sceneLabel: string;
}

interface Props {
  play: Play;
  byUnit: LineCounts["byUnit"];
  columnEntries: EffectiveSceneEntry[];
  actors: Actor[];
  assignments: ActorAssignment[];
  characters: Character[];
  characterAliases?: Record<string, string>;
}

export default function PresenceChart({
  play,
  byUnit,
  columnEntries,
  actors,
  assignments,
  characters,
  characterAliases,
}: Props) {
  const [selectedCharIds, setSelectedCharIds] = useState<Set<string>>(new Set());
  const [selectedSceneIds, setSelectedSceneIds] = useState<Set<string>>(new Set());

  function toggleChar(charId: string) {
    setSelectedCharIds((prev) => {
      const next = new Set(prev);
      if (next.has(charId)) next.delete(charId);
      else next.add(charId);
      return next;
    });
  }

  function toggleScene(sceneId: string) {
    setSelectedSceneIds((prev) => {
      const next = new Set(prev);
      if (next.has(sceneId)) next.delete(sceneId);
      else next.add(sceneId);
      return next;
    });
  }

  function clearFilters() {
    setSelectedCharIds(new Set());
    setSelectedSceneIds(new Set());
  }

  // ── Lookups ──────────────────────────────────────────────────────────────
  const charToActor = new Map(assignments.map((a) => [a.characterId, a.actorId]));
  const actorById = new Map(actors.map((a) => [a.id, a]));

  function getActor(charId: string): Actor | null {
    const actorId = charToActor.get(charId);
    return actorId ? (actorById.get(actorId) ?? null) : null;
  }

  // ── Scene → Act lookup (for labels) ──────────────────────────────────────
  const sceneActMap = new Map<string, Act>();
  for (const act of play.acts) {
    for (const scene of act.scenes) sceneActMap.set(scene.id, act);
  }

  // ── Collect the speeches of each scene, and of each character ────────────
  const sceneStrips = columnEntries.map((entry) => {
    const act = sceneActMap.get(entry.realSceneId);
    const sceneLabel = act ? `${act.title} · ${entry.title}` : entry.title;
    const speeches = entry.units.filter((u): u is Speech => u.type === "speech" && u.lines.length > 0);
    // A speech the director added has no number, so it goes where the one before it is
    let ftln = speeches.find((s) => s.lines[0].ftln)?.lines[0].ftln ?? 0;
    const bars = speeches.map((speech): SpeechBar => {
      const { lines, effectiveSpeakers } = byUnit[speech.id];
      ftln = speech.lines[0].ftln || ftln;
      return { id: speech.id, charIds: effectiveSpeakers, ftln, lines: speech.lineCount, keptLines: lines.afterCut, sceneLabel };
    });
    return { entry, sceneLabel, bars, total: bars.reduce((sum, bar) => sum + bar.lines, 0) };
  }).filter((strip) => strip.total > 0);

  const charSpeeches = new Map<string, SpeechBar[]>();
  for (const bar of sceneStrips.flatMap((strip) => strip.bars)) {
    for (const charId of bar.charIds) charSpeeches.set(charId, [...(charSpeeches.get(charId) ?? []), bar]);
  }

  // ── Active character IDs (any speech in the play) ─────────────────────────
  const activeCharIds = new Set(charSpeeches.keys());

  // ── Actor groups (mirror DashboardMatrix grouping) ────────────────────────
  const actorToChars = new Map<string, string[]>();
  for (const a of assignments) {
    if (!actorToChars.has(a.actorId)) actorToChars.set(a.actorId, []);
    actorToChars.get(a.actorId)!.push(a.characterId);
  }
  const castCharIds = new Set(assignments.map((a) => a.characterId));

  const actorGroups: Array<{ actor: Actor | null; charIds: string[] }> = [];
  for (const actor of actors) {
    const charIds = (actorToChars.get(actor.id) ?? []).filter((id) => activeCharIds.has(id));
    if (charIds.length > 0) actorGroups.push({ actor, charIds });
  }
  // Uncast characters, and last the speakers the cast list leaves out
  const uncastCharIds = [...new Set([...characters.map((c) => c.id), ...activeCharIds])]
    .filter((id) => activeCharIds.has(id) && !castCharIds.has(id));
  if (uncastCharIds.length > 0) actorGroups.push({ actor: null, charIds: uncastCharIds });

  // ── Scene → character membership (for scene filter) ───────────────────────
  const sceneToCharIds = new Map(sceneStrips.map(({ entry, bars }) => [entry.id, new Set(bars.flatMap((bar) => bar.charIds))]));

  // ── FTLN range (Panel 1 x-axis) ───────────────────────────────────────────
  let minFtln = Infinity;
  let maxFtln = -Infinity;
  for (const act of play.acts) {
    for (const scene of act.scenes) {
      for (const unit of scene.units) {
        if (unit.type !== "speech") continue;
        const speech = unit as Speech;
        for (const line of speech.lines) {
          if (line.ftln < minFtln) minFtln = line.ftln;
          if (line.ftln > maxFtln) maxFtln = line.ftln;
        }
      }
    }
  }
  if (!isFinite(minFtln)) minFtln = 0;
  if (!isFinite(maxFtln)) maxFtln = 1;
  const ftlnRange = maxFtln - minFtln || 1;

  // ── Act boundaries (first speech FTLN per act) ────────────────────────────
  const actBoundaries: Array<{ act: Act; ftln: number; pct: number }> = [];
  for (const act of play.acts) {
    let firstFtln: number | null = null;
    outer: for (const scene of act.scenes) {
      for (const unit of scene.units) {
        if (unit.type === "speech" && (unit as Speech).lines.length > 0) {
          firstFtln = (unit as Speech).lines[0].ftln;
          break outer;
        }
      }
    }
    if (firstFtln !== null) {
      actBoundaries.push({
        act,
        ftln: firstFtln,
        pct: ((firstFtln - minFtln) / ftlnRange) * 100,
      });
    }
  }

  // ── FTLN tick marks ───────────────────────────────────────────────────────
  const tickStep = ftlnRange <= 500 ? 100 : ftlnRange <= 1000 ? 200 : 500;
  const tickStart = Math.ceil(minFtln / tickStep) * tickStep;
  const ftlnTicks: number[] = [];
  for (let t = tickStart; t <= maxFtln; t += tickStep) ftlnTicks.push(t);

  // ── Helpers ───────────────────────────────────────────────────────────────
  function barLeft(bar: SpeechBar): number {
    return ((bar.ftln - minFtln) / ftlnRange) * 100;
  }

  function barWidth(bar: SpeechBar): number {
    return Math.max(0.2, (bar.lines / ftlnRange) * 100);
  }

  /** Solid for the share of the speech that is left, faint for the rest */
  function barFill(bar: SpeechBar, color: string): string {
    const kept = (bar.keptLines / bar.lines) * 100;
    return `linear-gradient(to right, ${color}d1 ${kept}%, ${color}26 ${kept}%)`;
  }

  function barTitle(bar: SpeechBar): string {
    const lines = `${bar.lines} line${bar.lines !== 1 ? "s" : ""}`;
    const left = bar.keptLines === 0 ? `${lines} (cut)` : bar.keptLines < bar.lines ? `${bar.keptLines} of ${lines} left` : lines;
    return `${bar.charIds.map(charName).join(" & ")} · ${bar.sceneLabel} · ${left}`;
  }

  function charName(charId: string): string {
    // Some speeches in the source name no speaker
    return charId ? resolveCharacterName(charId, characterAliases, characters) : "Unattributed";
  }

  if (actorGroups.length === 0) {
    return (
      <p className="text-sm text-stone-400 dark:text-stone-400 py-4">
        No character data to display.
      </p>
    );
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-10">
      {/* ── Panel 1: Play-level swimlane ───────────────────────────────── */}
      <div>
        <div className="flex items-center gap-3 mb-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-400 dark:text-stone-500">
            By line number
          </h3>
          {(selectedCharIds.size > 0 || selectedSceneIds.size > 0) && (
            <button
              onClick={clearFilters}
              className="text-xs text-stone-400 dark:text-stone-500 underline hover:text-stone-600 dark:hover:text-stone-300"
            >
              Clear filters
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <div className="relative" style={{ minWidth: "560px" }}>
            {/* Act dividers — rendered behind rows */}
            <div className="absolute inset-0 pointer-events-none" style={{ top: "1.5rem" }}>
              {actBoundaries.map(({ act, pct }) => (
                <div
                  key={act.id}
                  className="absolute top-0 bottom-5 border-l border-stone-200 dark:border-stone-700"
                  style={{ left: `calc(${pct}% + 7rem + 0.5rem)` }}
                />
              ))}
            </div>

            {/* Act header row */}
            <div className="flex items-stretch gap-2 mb-1">
              {/* Spacer matching name column */}
              <div className="w-28 shrink-0" />
              {/* Act spans */}
              <div className="flex-1 flex overflow-hidden rounded">
                {actBoundaries.map(({ act, pct }, i) => {
                  const nextPct = actBoundaries[i + 1]?.pct ?? 100;
                  const widthPct = nextPct - pct;
                  return (
                    <div
                      key={act.id}
                      className="shrink-0 text-[10px] font-semibold text-stone-500 dark:text-stone-400 bg-stone-100 dark:bg-stone-800 px-1.5 py-0.5 border-r border-white dark:border-stone-950 truncate"
                      style={{ width: `${widthPct}%` }}
                      title={act.title}
                    >
                      {act.title}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Actor → character rows */}
            {actorGroups.map(({ actor, charIds }) => (
              <div key={actor?.id ?? "uncast"} className="mb-2">
                {/* Actor header */}
                <div
                  className="text-[10px] font-semibold uppercase tracking-wide mb-0.5 pl-1"
                  style={{ color: actor?.color ?? "#78716c", paddingLeft: "calc(7rem + 0.5rem + 2px)" }}
                >
                  {actor?.name ?? "Uncast"}
                </div>

                {/* Character swimlanes */}
                {charIds.map((charId) => {
                  const color = actor?.color ?? "#a8a29e";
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
                        className="w-28 shrink-0 text-right text-xs truncate pr-1 hover:underline cursor-pointer bg-transparent border-0 p-0 text-right"
                        style={{ color, fontWeight: selectedCharIds.has(charId) ? 700 : 400 }}
                        title={`Filter to ${charName(charId)}`}
                        aria-label={`Filter to ${charName(charId)}`}
                        onClick={() => toggleChar(charId)}
                      >
                        {charName(charId)}
                      </button>

                      {/* Track */}
                      <div className="flex-1 relative h-4 bg-stone-100 dark:bg-stone-800 rounded overflow-hidden">
                        {speeches.map((bar) => (
                          <div
                            key={bar.id}
                            className="absolute top-0 h-full"
                            style={{ left: `${barLeft(bar)}%`, width: `${barWidth(bar)}%`, background: barFill(bar, color) }}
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
            <div className="flex items-center mt-1" style={{ paddingLeft: "calc(7rem + 0.5rem + 2px)" }}>
              <div className="flex-1 relative h-4 border-t border-stone-200 dark:border-stone-700">
                {ftlnTicks.map((ftln) => (
                  <span
                    key={ftln}
                    className="absolute top-0.5 text-[9px] text-stone-400 dark:text-stone-500 -translate-x-1/2"
                    style={{ left: `${((ftln - minFtln) / ftlnRange) * 100}%` }}
                  >
                    {ftln}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Panel 2: Scene-level strips ────────────────────────────────── */}
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-400 dark:text-stone-500 mb-3">
          By scene
        </h3>
        {(() => {
          const maxSceneLines = Math.max(1, ...sceneStrips.map((strip) => strip.total));

          return (
            <div className="space-y-px">
              {sceneStrips.map(({ entry, sceneLabel, bars, total }) => {
                const sceneSelected = selectedSceneIds.has(entry.id);
                const sceneDimmed = selectedSceneIds.size > 0 && !sceneSelected;
                return (
                <div
                  key={entry.id}
                  className="flex items-center gap-2"
                  style={{ opacity: sceneDimmed ? 0.25 : 1, transition: "opacity 0.15s" }}
                >
                  {/* Scene label — clickable filter */}
                  <button
                    className="w-36 shrink-0 text-xs truncate text-right bg-transparent border-0 p-0 cursor-pointer hover:underline"
                    style={{
                      color: sceneSelected ? "#44403c" : undefined,
                      fontWeight: sceneSelected ? 700 : 400,
                    }}
                    title={`Filter to ${sceneLabel}`}
                    aria-label={`Filter to ${sceneLabel}`}
                    onClick={() => toggleScene(entry.id)}
                  >
                    {sceneLabel}
                  </button>

                  {/* Speech strip — width proportional to scene vs longest scene */}
                  <div
                    className="flex h-5 rounded overflow-hidden bg-stone-100 dark:bg-stone-800"
                    style={{ width: `${(total / maxSceneLines) * 100}%` }}
                  >
                    {bars.map((bar) => {
                      const color = getActor(bar.charIds[0])?.color ?? "#a8a29e";
                      const dimmed = selectedCharIds.size > 0 && !bar.charIds.some((id) => selectedCharIds.has(id));
                      return (
                        <div
                          key={bar.id}
                          className="h-full shrink-0 cursor-pointer"
                          style={{
                            width: `${(bar.lines / total) * 100}%`,
                            minWidth: "3px",
                            background: barFill(bar, color),
                            opacity: dimmed ? 0.1 : 1,
                            transition: "opacity 0.15s",
                          }}
                          title={barTitle(bar)}
                          onClick={() => bar.charIds.forEach(toggleChar)}
                        />
                      );
                    })}
                  </div>
                </div>
                );
              })}
            </div>
          );
        })()}
      </div>
    </div>
  );
}
