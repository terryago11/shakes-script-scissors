"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import type { Play, Act, Scene } from "@/types/play";
import type { Project, Cut, Actor, ActorAssignment } from "@/types/project";
import { fullyCutCharacters } from "@/lib/cuts/CastingUtils";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { runCountIntegrityCheck } from "@/lib/cuts/countIntegrityCheck";
import type { LineCounts } from "@/types/cut";
import { expandScene } from "@/lib/cuts/expandUtils";
import { DEFAULT_WPM } from "@/lib/cuts/onStage";
import { buildSubScenes, type SubScene } from "@/lib/cuts/rehearsalBlocks";
import { buildSceneEntries, parseSubSceneId, type EffectiveSceneEntry } from "@/lib/cuts/SceneSubdivisionUtils";
import { buildSceneView } from "@/lib/cuts/scriptView";
import { computeActorTime, computeStageTime, findMissingDirections, type MissingDirections as Missing, type StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import { useProject } from "@/lib/project/ProjectStore";
import { getEffectiveSceneOrder } from "@/lib/project/projectUtils";
import { useMetric } from "@/lib/ui/MetricContext";
import DashboardMatrix from "./DashboardMatrix";
import type { CharSceneData } from "./DashboardMatrix";
import PresenceChart from "./PresenceChart";
import SceneList from "./SceneList";
import RehearsalGroupings from "./RehearsalGroupings";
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

/** Build character × scene matrix by re-bucketing CutEngine's per-unit counts onto column
 *  entry IDs. CutEngine is the only place that interprets cutMap / lineCutMap / speechEdits /
 *  speechReassignments — this function is purely a re-bucketing pass. Columns may use virtual
 *  sub-scene IDs when scenes are subdivided. */
function buildCharSceneMatrix(
  byUnit: LineCounts["byUnit"],
  columnEntries: EffectiveSceneEntry[],
): Map<string, Map<string, CharSceneData>> {
  const matrix = new Map<string, Map<string, CharSceneData>>();

  function ensureEntry(charId: string, sceneKey: string): CharSceneData {
    if (!matrix.has(charId)) matrix.set(charId, new Map());
    const charMap = matrix.get(charId)!;
    if (!charMap.has(sceneKey)) charMap.set(sceneKey, { linesOrig: 0, linesAfterCut: 0, wordsOrig: 0, wordsAfterCut: 0 });
    return charMap.get(sceneKey)!;
  }

  for (const entry of columnEntries) {
    for (const unit of entry.units) {
      if (unit.type !== "speech") continue;
      const u = byUnit[unit.id];
      if (!u) continue;

      for (const charId of u.originalSpeakers) {
        const data = ensureEntry(charId, entry.id);
        data.linesOrig += u.lines.original;
        data.wordsOrig += u.words.original;
      }
      for (const charId of u.effectiveSpeakers) {
        const data = ensureEntry(charId, entry.id);
        data.linesAfterCut += u.lines.afterCut;
        data.wordsAfterCut += u.words.afterCut;
      }
    }
  }

  return matrix;
}

/**
 * The scenes each actor is in after the cuts, by real scene ID even when the scene is subdivided.
 * Being on stage without a line counts too, also if nobody speaks meanwhile.
 */
export function buildActorSceneMatrix(
  byUnit: LineCounts["byUnit"],
  columnEntries: EffectiveSceneEntry[],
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
  for (const entry of columnEntries) {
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
  const { metric, setMetric, wpm, setWpm } = useMetric();
  const searchParams = useSearchParams();
  const initialTab = (searchParams.get("tab") as Tab | null) ?? "scenes";
  const [tab, setTab] = useState<Tab>(initialTab);
  // The character whose card on the Casting page brought people here, until they look at another tab
  const [openCharacter, setOpenCharacter] = useState(searchParams.get("character") ?? undefined);
  const [chartMode, setChartMode] = useState<"bar" | "presence">("bar");

  useEffect(() => {
    setWpm(project.settings?.wordsPerMinute ?? DEFAULT_WPM);
  }, [project.settings?.wordsPerMinute, setWpm]);

  const effectiveSceneOrder = getEffectiveSceneOrder(play, activeCut);

  const sceneById = new Map<string, Scene>();
  const sceneActMap = new Map<string, Act>();
  for (const act of play.acts) {
    for (const scene of act.scenes) {
      sceneById.set(scene.id, scene);
      sceneActMap.set(scene.id, act);
    }
  }

  // Build column entries — expand subdivided scenes into virtual A/B/C sub-columns
  const columnEntries: EffectiveSceneEntry[] = effectiveSceneOrder.flatMap((sceneId) => {
    const scene = sceneById.get(sceneId);
    if (!scene) return [];
    return buildSceneEntries(scene, activeCut, play);
  });

  // Detect natural subdivision points for scenes that haven't been manually split yet
  const detectedSubdivisions = new Map<string, SubScene[]>();
  for (const act of play.acts) {
    for (const scene of act.scenes) {
      const subs = buildSubScenes(scene, activeCut, wpm, play.castList);
      if (subs.length > 1) detectedSubdivisions.set(scene.id, subs);
    }
  }

  const { lineCounts } = computeCuts(play, activeCut, project.assignments, project.actors);
  const integrityReport = runCountIntegrityCheck(lineCounts);
  if (!integrityReport.ok) {
    // Should never fire — engine is the sole source of truth. Logged (not thrown) so a
    // future regression surfaces in the console without crashing the dashboard for users.
    console.error("[CountIntegrity]", integrityReport);
  }
  const stageTime = computeStageTime(play, activeCut, project.settings);
  const cellMatrix = buildCharSceneMatrix(lineCounts.byUnit, columnEntries);
  const missingDirections = findMissingDirections(play, activeCut);
  const needed = new Map([...sceneById].map(([sceneId, scene]) => (
    [sceneId, buildSubScenes(scene, activeCut, project.settings?.wordsPerMinute ?? DEFAULT_WPM, play.castList, "none")[0]?.charSet ?? new Set<string>()]
  )));
  const actorSceneMatrix = buildActorSceneMatrix(
    lineCounts.byUnit, columnEntries, stageTime, missingDirections, project.actors, project.assignments, needed
  );

  // Scene totals — include virtual sub-scene IDs when subdivided
  const sceneTimings = new Map<string, number>();
  const sceneLineTotals = new Map<string, number>();
  const sceneWordTotals = new Map<string, number>();
  for (const [sceneKey, sc] of Object.entries(lineCounts.byScene)) {
    sceneTimings.set(sceneKey, stageTime.byScene[sceneKey]?.minutes ?? 0);
    sceneLineTotals.set(sceneKey, sc.lines.afterCut);
    sceneWordTotals.set(sceneKey, sc.words.afterCut);
  }

  // Fully-cut scenes: had lines originally but afterCut = 0
  // Uses columnEntries so virtual sub-scene IDs are correctly checked
  const cutSceneIds = new Set<string>(
    columnEntries
      .map((e) => e.id)
      .filter((id) => {
        const sc = lineCounts.byScene[id];
        return sc && sc.lines.original > 0 && sc.lines.afterCut === 0;
      })
  );

  const sceneSongDanceItems = new Map(
    [...sceneById].map(([sceneId, scene]) => [sceneId, findSongsAndDances(scene, activeCut, play)])
  );

  function expandedUnits(sceneId: string) {
    return expandScene(sceneById.get(sceneId)!.units, activeCut, play.castList);
  }

  function handleAddSceneSplit(realSceneId: string, afterUnitId: string) {
    dispatch({ type: "ADD_SCENE_SPLIT", realSceneId, sceneUnits: expandedUnits(realSceneId), afterUnitId });
  }

  function handleRemoveSceneSplit(realSceneId: string, splitId: string) {
    dispatch({ type: "REMOVE_SCENE_SPLIT", realSceneId, sceneUnits: expandedUnits(realSceneId), splitId });
  }

  function handleSetPause(afterSceneId: string, name: string, minutes: number) {
    dispatch({ type: "SET_PAUSE", afterSceneId, name, minutes });
  }

  function handleRemovePause(afterSceneId: string) {
    dispatch({ type: "REMOVE_PAUSE", afterSceneId });
  }

  function handleSetSceneOrder(newOrder: string[]) {
    dispatch({ type: "SET_SCENE_ORDER", sceneOrder: newOrder });
  }

  function handleSetStageDuration(stageId: string, minutes: number) {
    dispatch({ type: "SET_STAGE_DURATION", stageId, minutes });
  }

  function handleClearStageDuration(stageId: string) {
    dispatch({ type: "CLEAR_STAGE_DURATION", stageId });
  }

  function handleSetActDescription(actId: string, description: string | null) {
    dispatch({ type: "SET_ACT_DESCRIPTION", actId, description });
  }

  function handleSetSceneDescription(sceneId: string, description: string | null) {
    dispatch({ type: "SET_SCENE_DESCRIPTION", sceneId, description });
  }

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
            {play.acts.filter((act) => !act.divType).length} acts · {effectiveSceneOrder.length} scenes · {play.castList.length} characters · {countOf(project.actors.length, "actor")}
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
            @ {project.settings?.wordsPerMinute ?? DEFAULT_WPM} wpm
          </div>
        </div>
      </div>

      {/* Subtabs row */}
      <div className="overflow-x-auto mb-6">
        <div className="flex min-w-max border border-stone-200 dark:border-stone-700 rounded-md overflow-hidden">
          {tabs.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => { setTab(key); setOpenCharacter(undefined); }}
              className={`text-xs py-1.5 px-4 transition-colors font-medium border-r border-stone-200 dark:border-stone-700 last:border-r-0 ${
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
            effectiveSceneOrder={effectiveSceneOrder}
            sceneById={sceneById}
            sceneActMap={sceneActMap}
            actors={project.actors}
            actorSceneMatrix={actorSceneMatrix}
            lineCounts={lineCounts}
            stageTime={stageTime}
            pauses={activeCut.pauses}
            onSetPause={handleSetPause}
            onRemovePause={handleRemovePause}
            onSetSceneOrder={handleSetSceneOrder}
            metric={metric}
            sceneSongDanceSDs={sceneSongDanceItems}
            stageDurations={activeCut.stageDurations}
            onSetStageDuration={handleSetStageDuration}
            onClearStageDuration={handleClearStageDuration}
            actDescriptions={project.actDescriptions}
            sceneDescriptions={project.sceneDescriptions}
            onSetActDescription={handleSetActDescription}
            onSetSceneDescription={handleSetSceneDescription}
            activeCut={activeCut}
            play={play}
            onAddSceneSplit={handleAddSceneSplit}
            onRemoveSceneSplit={handleRemoveSceneSplit}
            columnEntries={columnEntries}
            detectedSubdivisions={detectedSubdivisions}
          />
        </div>
      )}

      {/* Tab: Matrix */}
      {tab === "matrix" && (
        <DashboardMatrix
          effectiveSceneOrder={effectiveSceneOrder}
          columnEntries={columnEntries}
          sceneById={sceneById}
          sceneActMap={sceneActMap}
          characters={play.castList}
          actors={project.actors}
          assignments={project.assignments}
          cellMatrix={cellMatrix}
          stageTimeByChar={stageTime.byCharacter}
          missingDirections={missingDirections}
          pauses={activeCut.pauses}
          metric={metric}
          cutSceneIds={cutSceneIds}
          characterAliases={activeCut.characterAliases}
          viewType="table"
          sceneTimings={sceneTimings}
          sceneLineTotals={sceneLineTotals}
          sceneWordTotals={sceneWordTotals}
          actDescriptions={project.actDescriptions}
          sceneDescriptions={project.sceneDescriptions}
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
            <DashboardMatrix
              effectiveSceneOrder={effectiveSceneOrder}
              columnEntries={columnEntries}
              sceneById={sceneById}
              sceneActMap={sceneActMap}
              characters={play.castList}
              actors={project.actors}
              assignments={project.assignments}
              cellMatrix={cellMatrix}
              stageTimeByChar={stageTime.byCharacter}
              missingDirections={missingDirections}
              pauses={activeCut.pauses}
              metric={metric}
              cutSceneIds={cutSceneIds}
              characterAliases={activeCut.characterAliases}
              viewType="chart"
              sceneTimings={sceneTimings}
              sceneLineTotals={sceneLineTotals}
              sceneWordTotals={sceneWordTotals}
              actDescriptions={project.actDescriptions}
              sceneDescriptions={project.sceneDescriptions}
            />
          )}

          {chartMode === "presence" && (
            <PresenceChart
              play={play}
              byUnit={lineCounts.byUnit}
              columnEntries={columnEntries}
              actors={project.actors}
              assignments={project.assignments}
              characters={play.castList}
              characterAliases={activeCut.characterAliases}
            />
          )}
        </div>
      )}

      {/* Tab: Rehearsal */}
      {tab === "rehearsal" && (
        <RehearsalGroupings
          play={play}
          effectiveSceneOrder={effectiveSceneOrder}
          columnEntries={columnEntries}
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
          fullyCut={fullyCutCharacters(play, activeCut, lineCounts.byCharacter)}
          characterAliases={activeCut.characterAliases}
          openCharacter={openCharacter}
          onToggleMarkedForRemoval={(characterId) =>
            dispatch({ type: "TOGGLE_MARK_FOR_REMOVAL", characterId })
          }
        />
      )}
    </div>
  );
}
