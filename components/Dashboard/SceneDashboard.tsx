"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Play, Act, Character, Scene } from "@/types/play";
import type { Project, Cut, Actor, ActorAssignment } from "@/types/project";
import { fullyCutCharacters } from "@/lib/cuts/CastingUtils";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { runCountIntegrityCheck } from "@/lib/cuts/countIntegrityCheck";
import type { LineCounts } from "@/types/cut";
import { DEFAULT_WPM } from "@/lib/cuts/onStage";
import { buildSubScenes } from "@/lib/cuts/rehearsalBlocks";
import { buildSceneEntries, parseSubSceneId, type EffectiveSceneEntry } from "@/lib/cuts/SceneSubdivisionUtils";
import { buildSceneView } from "@/lib/cuts/scriptView";
import { computeActorTime, computeStageTime, findMissingDirections, type MissingDirections as Missing, type StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import { useProject } from "@/lib/project/ProjectStore";
import { getEffectiveSceneOrder, resolveCharacterName } from "@/lib/project/projectUtils";
import { useMetric } from "@/lib/ui/MetricContext";
import BarChart from "./BarChart";
import { groupByActor } from "./dashboardUtils";
import DashboardMatrix from "./DashboardMatrix";
import PresenceChart from "./PresenceChart";
import SceneList from "./SceneList";
import RehearsalGroupings, { type RehearsalChoices } from "./RehearsalGroupings";
import IntegrityChecks from "./IntegrityChecks";
import PropsTab from "./PropsTab";
import { countMissing, MissingDirectionsNotice } from "@/components/MissingDirections";
import { formatMinutes } from "@/lib/ui/formatMinutes";
import { countOf } from "@/lib/ui/textUtils";

export interface SongDanceItem {
  id: string;
  /** Display label shown in the scene list row */
  label: string;
  isSong: boolean;
  isDance: boolean;
}

/** What an actor has in one scene. A speech or a moment that two of their characters share counts once. */
export interface ActorSceneTotals {
  lines: number;
  words: number;
  minutes: number;
  /** One of them has no written entrance or exit there, so the time is not certain */
  isUncertain?: boolean;
}

interface Props {
  play: Play;
  project: Project;
  activeCut: Cut;
}

type Tab = "scenes" | "matrix" | "chart" | "rehearsal" | "props" | "integrity";

/**
 * Everyone who speaks or is on stage, before or after the cuts; the speakers in playing order. The cast list leaves
 * out groups that only directions name, such as "Attendants". They count when they were given a speech.
 */
function activeCharacters(
  sceneEntries: EffectiveSceneEntry[], lineCounts: LineCounts, stageTime: StageTimeResult, castList: Character[],
): Set<string> {
  const speeches = sceneEntries.flatMap((entry) => entry.units).flatMap((unit) => lineCounts.byUnit[unit.id] ?? []);
  const speakers = speeches.flatMap((s) => [...s.originalSpeakers, ...s.effectiveSpeakers]).filter((charId) => {
    const { original, afterCut } = lineCounts.byCharacter[charId];
    return original > 0 || afterCut > 0;
  });
  const onStage = castList.map((c) => c.id).filter((charId) => {
    const time = stageTime.byCharacter[charId];
    return time && (time.originalMinutes > 0 || time.minutes > 0);
  });
  return new Set([...speakers, ...onStage]);
}

/**
 * The scenes each actor is in after the cuts, by real scene ID even when the scene is subdivided.
 * Being on stage without a line counts too, also if nobody speaks meanwhile.
 */
export function buildActorSceneMatrix(
  byUnit: LineCounts["byUnit"],
  sceneEntries: EffectiveSceneEntry[],
  stageTime: StageTimeResult,
  missingDirections: Map<string, Missing>,
  actors: Actor[],
  assignments: ActorAssignment[],
  /** Whom each scene needs, by scene ID */
  needed: Map<string, Set<string>>,
): Map<string, Map<string, ActorSceneTotals>> {
  const charToActor = new Map(assignments.map((a) => [a.characterId, a.actorId]));
  const matrix = new Map(actors.map((actor) => [actor.id, new Map<string, ActorSceneTotals>()]));

  function ensureCell(actorId: string, sceneId: string): ActorSceneTotals {
    const actorMap = matrix.get(actorId)!;
    if (!actorMap.has(sceneId)) actorMap.set(sceneId, { lines: 0, words: 0, minutes: 0 });
    return actorMap.get(sceneId)!;
  }
  const actorsOf = (charIds: Iterable<string>) =>
    [...new Set([...charIds].map((id) => charToActor.get(id) ?? ""))].filter((actorId) => matrix.has(actorId));

  for (const [sceneId, charIds] of needed) actorsOf(charIds).forEach((actorId) => ensureCell(actorId, sceneId));
  for (const entry of sceneEntries) {
    for (const { id } of entry.units) {
      if (!byUnit[id]?.lines.afterCut) continue;
      for (const actorId of actorsOf(byUnit[id].effectiveSpeakers)) {
        const cell = ensureCell(actorId, entry.realSceneId);
        cell.lines += byUnit[id].lines.afterCut;
        cell.words += byUnit[id].words.afterCut;
      }
    }
  }
  const actorTime = computeActorTime(stageTime, assignments);
  for (const { id: actorId } of actors) {
    for (const { sceneId, minutes } of actorTime[actorId]?.scenes ?? []) {
      if (minutes > 0) ensureCell(actorId, parseSubSceneId(sceneId)?.realSceneId ?? sceneId).minutes += minutes;
    }
  }
  for (const [sceneId, missing] of missingDirections) {
    for (const actorId of actorsOf(Object.values(missing).flat())) {
      const cell = matrix.get(actorId)!.get(sceneId);
      if (cell) cell.isUncertain = true;
    }
  }
  return matrix;
}

/** The songs and dances still in a scene, and anything else that has minutes added to it */
export function findSongsAndDances(scene: Scene, cut: Cut, play: Play): SongDanceItem[] {
  const quote = (text: string) => `"${text.length > 35 ? text.slice(0, 33) + "…" : text}"`;
  const found = buildSceneView(scene, cut, play.castList).flatMap((item) => {
    if (item.type === "divider" || item.resolved.status === "cut") return [];
    const hasMinutes = Boolean(cut.stageDurations?.[item.id]);
    if (item.type === "stage") {
      return item.isSong || item.isDance || hasMinutes
        ? [{ id: item.id, speaker: "", text: item.text, isSong: item.isSong, isDance: item.isDance }]
        : [];
    }
    // Lines that the director marked as sung are listed one by one, a song in the text as a whole. In converted projects
    // a line of such a song can have minutes of its own.
    const sung = item.lines.filter((l) => l.isSong && l.text);
    const marked = sung.filter(({ line }) => (line.isSong ? cut.stageDurations : cut.lineSongOverrides)?.[line.id]);
    const first = sung.find((l) => !marked.includes(l)) ?? (hasMinutes ? item.lines[0] : undefined);
    return [
      ...(first ? [{ id: item.id, text: first.text }] : []),
      ...marked.map((l) => ({ id: l.line.id, text: l.text })),
    ].map(({ id, text }) => ({ id, speaker: item.speaker, text, isSong: true, isDance: false }));
  });
  // A direction can divide a marked line in two. It is still one song, with one id.
  return [...new Map(found.map((song) => [song.id, song])).values()].map(({ id, speaker, isSong, isDance }) => {
    const text = found.filter((song) => song.id === id).map((song) => song.text).join(" ");
    return { id, label: speaker ? `${speaker}: ${quote(text)}` : text, isSong, isDance };
  });
}

export default function SceneDashboard({ play, project, activeCut }: Props) {
  const { dispatch } = useProject();
  const { metric, setMetric } = useMetric();
  const wpm = project.settings?.wordsPerMinute ?? DEFAULT_WPM;
  // The tab is in the address, so that Back returns to it from another page
  const searchParams = useSearchParams();
  const tab = (searchParams.get("tab") as Tab | null) ?? "scenes";
  const [chartMode, setChartMode] = useState<"bar" | "presence">("bar");
  const [rehearsalChoices, setRehearsalChoices] = useState<RehearsalChoices>({ groupBy: "character", divideAt: "entrances" });

  const effectiveSceneOrder = getEffectiveSceneOrder(play, activeCut);

  const sceneById = new Map<string, Scene>();
  const sceneActMap = new Map<string, Act>();
  for (const act of play.acts) {
    for (const scene of act.scenes) {
      sceneById.set(scene.id, scene);
      sceneActMap.set(scene.id, act);
    }
  }

  // The scenes in the order of this draft, each part of a divided one by itself
  const sceneEntries: EffectiveSceneEntry[] = effectiveSceneOrder.flatMap((sceneId) => {
    const scene = sceneById.get(sceneId);
    if (!scene) return [];
    return buildSceneEntries(scene, activeCut, play);
  });

  const suggestedParts = new Map(
    [...sceneById].map(([sceneId, scene]) => [sceneId, buildSubScenes(scene, activeCut, wpm, play.castList)])
  );

  const { lineCounts } = computeCuts(play, activeCut, project.assignments, project.actors);
  const integrityReport = runCountIntegrityCheck(lineCounts);
  if (!integrityReport.ok) {
    // Should never fire — engine is the sole source of truth. Logged (not thrown) so a
    // future regression surfaces in the console without crashing the dashboard for users.
    console.error("[CountIntegrity]", integrityReport);
  }
  const stageTime = computeStageTime(play, activeCut, project.settings);
  const missingDirections = findMissingDirections(play, activeCut);
  const needed = new Map([...sceneById].map(([sceneId, scene]) => (
    [sceneId, buildSubScenes(scene, activeCut, wpm, play.castList, "none")[0]?.charSet ?? new Set<string>()]
  )));
  const actorSceneMatrix = buildActorSceneMatrix(
    lineCounts.byUnit, sceneEntries, stageTime, missingDirections, project.actors, project.assignments, needed
  );

  const gone = fullyCutCharacters(play, activeCut);
  const present = [...activeCharacters(sceneEntries, lineCounts, stageTime, play.castList)].filter((id) => !gone.has(id));
  const actorGroups = groupByActor(new Set(present), play.castList, project.actors, project.assignments);
  // Some speeches in the source name no speaker
  const nameOf = (charId: string) =>
    charId ? resolveCharacterName(charId, activeCut.characterAliases, play.castList) : "Unattributed";

  const songsAndDances = new Map(
    [...sceneById].map(([sceneId, scene]) => [sceneId, findSongsAndDances(scene, activeCut, play)])
  );

  const pauseTotal = stageTime.pauseMinutes;
  const hasCuts = stageTime.totalMinutes - pauseTotal < stageTime.originalTotalMinutes - 0.01;

  const integrityWarningCount = stageTime.warnings.length + countMissing(missingDirections);

  const tabs: Array<{ key: Tab; label: string }> = [
    { key: "scenes", label: "Scenes & Pauses" },
    { key: "matrix", label: "Matrix" },
    { key: "chart", label: "Charts" },
    { key: "rehearsal", label: "Rehearsal" },
    { key: "props", label: "Props" },
    { key: "integrity", label: integrityWarningCount > 0 ? `Integrity ⚠ ${integrityWarningCount}` : "Integrity" },
  ];

  return (
    <div className="max-w-screen-xl mx-auto px-4 md:px-6 py-8">
      {/* Header row: title · metric toggle · running time */}
      <div className="flex flex-wrap items-center justify-between mb-4 gap-3 md:gap-6">
        <div className="shrink-0">
          <h1 className="text-2xl font-bold text-stone-800 dark:text-stone-100 mb-1">Production Dashboard</h1>
          <p className="text-muted text-sm">
            {play.acts.filter((act) => !act.divType).length} acts · {effectiveSceneOrder.length} scenes · {countOf(play.castList.filter((c) => !gone.has(c.id)).length, "character")} · {countOf(project.actors.length, "actor")}
          </p>
        </div>

        {/* Metric tabs — inline with header */}
        <div className="flex gap-1 p-0.5 bg-stone-100 dark:bg-stone-800 rounded-md">
          {(["lines", "words", "time"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMetric(m)}
              className={`text-xs py-1 px-3 rounded transition-colors font-medium capitalize ${
                metric === m
                  ? "bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 shadow-sm"
                  : "text-muted hover:text-stone-800 dark:hover:text-stone-200"
              }`}
            >
              {m === "time" ? "Time" : m === "words" ? "Words" : (
                <span className="flex items-center gap-0.5">
                  Lines
                  <span className="relative group/linetip" onClick={(e) => e.stopPropagation()}>
                    <span className="text-[9px] cursor-help border border-current rounded-full w-3 h-3 inline-flex items-center justify-center leading-none">?</span>
                    <span className="absolute bottom-full right-0 mb-1 hidden group-hover/linetip:block w-52 max-w-[min(13rem,calc(100vw-1rem))] bg-stone-800 text-white text-[10px] leading-snug rounded px-2 py-1.5 whitespace-normal z-50 shadow-lg pointer-events-none text-left font-normal normal-case tracking-normal">
                      Each kept line counts as 1. When two characters share a line, it counts once for each. A line that a stage direction interrupts, or that you split, still counts as 1.
                    </span>
                  </span>
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Running time summary */}
        <div className="text-right shrink-0">
          <div className="text-2xl font-bold text-stone-800 dark:text-stone-100 tabular-nums">
            {formatMinutes(stageTime.totalMinutes)}
          </div>
          {hasCuts && (
            <div className="text-sm text-muted">
              / {formatMinutes(stageTime.originalTotalMinutes)} original
            </div>
          )}
          {pauseTotal > 0 && (
            <div className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
              incl. {formatMinutes(pauseTotal)} pauses
            </div>
          )}
          <div className="text-xs text-muted mt-0.5">
            @ {wpm} wpm
          </div>
        </div>
      </div>

      {/* Subtabs row */}
      <div className="mb-6">
        <div className="grid grid-cols-3 sm:flex border border-stone-200 dark:border-stone-700 rounded-md overflow-hidden">
          {tabs.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => window.history.replaceState(null, "", `?tab=${key}`)}
              className={`text-xs py-1.5 px-2 sm:px-4 transition-colors font-medium border-r border-stone-200 dark:border-stone-700 last:border-r-0 max-sm:nth-3:border-r-0 max-sm:nth-[n+4]:border-t ${
                tab === key
                  ? "bg-stone-700 dark:bg-stone-600 text-white"
                  : "bg-white dark:bg-stone-900 text-muted hover:bg-stone-50 dark:hover:bg-stone-800 hover:text-stone-800 dark:hover:text-stone-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {metric === "time" && (tab === "scenes" || tab === "matrix" || (tab === "chart" && chartMode === "bar") || tab === "rehearsal") && (
        <div className="mb-6">
          <MissingDirectionsNotice
            play={play}
            missing={missingDirections}
            characterAliases={activeCut.characterAliases}
            uncertain="the time on stage"
          />
        </div>
      )}

      {/* Tab: Scenes & Pauses */}
      {tab === "scenes" && (
        <div className="max-w-3xl">
          <SceneList
            play={play}
            project={project}
            activeCut={activeCut}
            effectiveSceneOrder={effectiveSceneOrder}
            sceneById={sceneById}
            sceneActMap={sceneActMap}
            sceneEntries={sceneEntries}
            actorSceneMatrix={actorSceneMatrix}
            lineCounts={lineCounts}
            stageTime={stageTime}
            metric={metric}
            songsAndDances={songsAndDances}
            suggestedParts={suggestedParts}
          />
        </div>
      )}

      {/* Tab: Matrix */}
      {tab === "matrix" && (
        <DashboardMatrix
          project={project}
          activeCut={activeCut}
          actorGroups={actorGroups}
          nameOf={nameOf}
          sceneEntries={sceneEntries}
          sceneActMap={sceneActMap}
          lineCounts={lineCounts}
          stageTime={stageTime}
          missingDirections={missingDirections}
          metric={metric}
        />
      )}

      {/* Tab: Chart */}
      {tab === "chart" && (
        <div>
          {/* Bar | Presence toggle */}
          <div className="flex gap-1 p-0.5 bg-stone-100 dark:bg-stone-800 rounded-md w-fit mb-5">
            {(["bar", "presence"] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => setChartMode(mode)}
                className={`text-xs py-1 px-3 rounded transition-colors font-medium ${
                  chartMode === mode
                    ? "bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 shadow-sm"
                    : "text-muted hover:text-stone-800 dark:hover:text-stone-200"
                }`}
              >
                {mode === "bar" ? "Bar" : "Presence"}
              </button>
            ))}
          </div>

          {chartMode === "bar" && (
            <BarChart
              actorGroups={actorGroups}
              nameOf={nameOf}
              lineCounts={lineCounts}
              stageTime={stageTime}
              metric={metric}
            />
          )}

          {chartMode === "presence" && (
            <PresenceChart
              play={play}
              byUnit={lineCounts.byUnit}
              sceneEntries={sceneEntries}
              actors={project.actors}
              assignments={project.assignments}
              gone={gone}
              nameOf={nameOf}
            />
          )}
        </div>
      )}

      {/* Tab: Rehearsal */}
      {tab === "rehearsal" && (
        <RehearsalGroupings
          play={play}
          effectiveSceneOrder={effectiveSceneOrder}
          sceneEntries={sceneEntries}
          sceneById={sceneById}
          sceneActMap={sceneActMap}
          actors={project.actors}
          assignments={project.assignments}
          actorSceneMatrix={actorSceneMatrix}
          lineCounts={lineCounts}
          metric={metric}
          wpm={wpm}
          characterAliases={activeCut.characterAliases}
          minBlockMinutes={project.settings?.rehearsalMinBlockMinutes ?? 5}
          maxBlockMinutes={project.settings?.rehearsalMaxBlockMinutes ?? 60}
          activeCut={activeCut}
          actDescriptions={project.actDescriptions}
          sceneDescriptions={project.sceneDescriptions}
          choices={rehearsalChoices}
          onChoose={setRehearsalChoices}
        />
      )}

      {/* Tab: Props */}
      {tab === "props" && (
        <PropsTab play={play} activeCut={activeCut} />
      )}

      {/* Tab: Integrity */}
      {tab === "integrity" && (
        <IntegrityChecks
          play={play}
          activeCut={activeCut}
          stageTime={stageTime}
          missingDirections={missingDirections}
          lines={lineCounts.byCharacter}
          gone={gone}
          characterAliases={activeCut.characterAliases}
          projectId={project.id}
          openCharacter={searchParams.get("character") ?? undefined}
          onToggleMarkedForRemoval={(characterId) =>
            dispatch({ type: "TOGGLE_MARK_FOR_REMOVAL", characterId })
          }
        />
      )}
    </div>
  );
}
