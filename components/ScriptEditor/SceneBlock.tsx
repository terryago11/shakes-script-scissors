"use client";

import { useState } from "react";
import type { Character, Scene } from "@/types/play";
import type { Actor, ActorAssignment, Cut } from "@/types/project";
import type { ScriptUnitWithStatus, SceneCounts } from "@/types/cut";
import type { SpeechEdit } from "@/types/edit";
import type { Insertion } from "@/types/insertion";
import type { InsertedSD } from "@/types/insertedsd";
import { useMetric } from "@/lib/ui/MetricContext";
import { useViewMode } from "@/lib/ui/ViewModeContext";
import { useEditMode } from "@/lib/ui/EditModeContext";
import { useProject } from "@/lib/project/ProjectStore";
import { getExpectedEntrantsAtUnit } from "@/lib/cuts/StageTimeEngine";
import { StageTracker } from "@/lib/cuts/onStage";
import { buildSceneView } from "@/lib/cuts/scriptView";
import SpeechBlock from "./SpeechBlock";
import StageDirectionBlock from "./StageDirectionBlock";
import InsertionBlock from "./InsertionBlock";
import InsertionModal from "./InsertionModal";
import InsertedSDBlock from "./InsertedSDBlock";
import InsertedSDModal from "./InsertedSDModal";
import PauseIndicator from "./PauseIndicator";

interface Props {
  scene: Scene;
  units: ScriptUnitWithStatus[];
  assignments: ActorAssignment[];
  actors: Actor[];
  castList: Character[];
  speechEdits?: Record<string, SpeechEdit>;
  activeCut: Cut;
  onCutUnit: (unitId: string) => void;
  onRestoreUnits: (unitIds: string[]) => void;
  onRestoreSpeech: (unitId: string) => void;
  filteredCharacterIds?: Set<string>;
  sceneCounts?: SceneCounts;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /** unitId → speaker override (string[] = set of effective speakers) */
  speechReassignments?: Record<string, string[]>;
  /** Character IDs that appear in at least one kept entrance SD */
  charsWithEntrance?: Set<string>;
  onReassign?: (unitId: string, characterIds: string[] | null) => void;
  /** Cut-level character display-name aliases */
  characterAliases?: Record<string, string>;
  /** stageId → effective character list overrides; used to compute on-stage set for SD Auto-fill */
  stageDirectionEdits?: Record<string, string[]>;
  /** Called when user clicks a split zone in SpeechBlock */
  onSplit?: (unitId: string, atLineIndex: number, atWordOffset?: number) => void;
  /** Called when user clicks merge on a Part 2 SpeechBlock */
  onMerge?: (unitId: string) => void;
  /** All insertions for the active cut — SceneBlock renders ones whose afterUnitId is in this scene */
  insertions?: Record<string, Insertion>;
  onAddInsertion?: (insertion: Insertion) => void;
  /** Called when at least one unit is restored via "restore all" */
  onRestoreScene?: () => void;
}

export default function SceneBlock({
  scene, units, assignments, actors, castList, activeCut, speechEdits,
  onCutUnit, onRestoreUnits, onRestoreSpeech,
  filteredCharacterIds, sceneCounts,
  collapsed, onToggleCollapsed,
  speechReassignments, charsWithEntrance, onReassign,
  characterAliases, stageDirectionEdits,
  onSplit, onMerge,
  insertions, onAddInsertion,
  onRestoreScene,
}: Props) {
  // Unified insertion modal state: null = closed, create = new insertion, edit = editing existing
  type InsertionModalState =
    | null
    | { mode: "create"; afterUnitId: string }
    | { mode: "edit"; insertion: Insertion };

  type InsertSDModalState =
    | null
    | { mode: "create"; afterUnitId: string }
    | { mode: "edit"; sd: InsertedSD };

  const [insertionModalState, setInsertionModalState] = useState<InsertionModalState>(null);
  const [insertSDModalState, setInsertSDModalState] = useState<InsertSDModalState>(null);
  const { metric, wpm } = useMetric();
  const { activeTool } = useEditMode();
  const { dispatch: projectDispatch } = useProject();

  function fmtMins(m: number): string {
    const r = Math.round(m);
    if (r < 60) return `${r}m`;
    return `${Math.floor(r / 60)}h ${r % 60}m`;
  }
  const { viewMode } = useViewMode();

  const charColor: Record<string, string> = {};
  for (const a of assignments) {
    const actor = actors.find((ac) => ac.id === a.actorId);
    if (actor) charColor[a.characterId] = actor.color;
  }

  if (filteredCharacterIds && filteredCharacterIds.size > 0) {
    const hasMatch = units.some(
      (u) => u.unit.type === "speech" && filteredCharacterIds.has(u.unit.characterId)
    );
    if (!hasMatch) return null;
  }

  // Counts — prefer sceneCounts (from CutEngine) for word-mode accuracy
  const counts = sceneCounts
    ? metric === "lines" ? sceneCounts.lines
    : metric === "words" ? sceneCounts.words
    : null
    : null;
  const timeMins = metric === "time" && sceneCounts?.words
    ? { afterCut: sceneCounts.words.afterCut / wpm, original: sceneCounts.words.original / wpm }
    : null;

  // Fallback: compute line counts from units (always available)
  const fallbackTotal = units
    .filter((u) => u.unit.type === "speech")
    .reduce((sum, u) => sum + (u.unit.type === "speech" ? u.unit.lineCount : 0), 0);
  const fallbackKept = units
    .filter((u) => u.unit.type === "speech" && u.status === "kept")
    .reduce((sum, u) => {
      if (u.unit.type !== "speech") return sum;
      if (u.lineStatuses) return sum + u.lineStatuses.filter((ls) => ls.status === "kept").length;
      return sum + u.unit.lineCount;
    }, 0);

  const displayOriginal = counts ? counts.original : fallbackTotal;
  const displayKept = counts ? counts.afterCut : fallbackKept;
  const pctCut = displayOriginal > 0
    ? Math.round((1 - displayKept / displayOriginal) * 100)
    : 0;
  const isFullyCut = displayOriginal > 0 && displayKept === 0;

  const view = buildSceneView(scene, activeCut, castList);
  const viewById = new Map(view.map((item) => [item.id, item]));

  const cutUnitIds = units.flatMap(({ unit, status }) => {
    const hasCutWords = unit.type === "speech" && (
      unit.lines.some((l) => activeCut.lineCutMap?.[l.id] === "cut") ||
      speechEdits?.[unit.id]?.ops.some((op) => op.type === "cut")
    );
    return status === "cut" || hasCutWords ? [unit.id] : [];
  });

  function handleRestoreAll(e: React.MouseEvent) {
    e.stopPropagation();
    onRestoreUnits(cutUnitIds);
    onRestoreScene?.();
  }

  // Insert zones are available when the Insert tool is active
  const canInsert = activeTool === "insert" && viewMode !== "diff" && !!onAddInsertion;
  // Insert SD zones are available when the Edit SDs tool is active
  const canInsertSD = activeTool === "edit-sds" && viewMode !== "diff";

  // Who is on stage just before each unit in this cut (Auto-fill on exits, "ALL" for speakers)
  const onStageAtUnit = new Map<string, Set<string>>();
  const stage = new StageTracker();
  for (const item of view) {
    if (item.type === "divider") continue;
    onStageAtUnit.set(item.id, new Set(stage.onStage));
    stage.step(item.resolved);
  }

  // Pre-compute entrance suggestions for each entrance SD (enables ⟳ sync entrances button)
  // Looks at exit SDs later in the scene to find chars who exit but have no prior entrance SD.
  const entranceSuggestionsAtSd: Map<string, Set<string>> = (() => {
    const map = new Map<string, Set<string>>();
    const sceneUnits = units.map((u) => u.unit);
    sceneUnits.forEach((unit, idx) => {
      if (unit.type === "stage" && unit.stageType === "entrance") {
        const suggestions = getExpectedEntrantsAtUnit(sceneUnits, idx, stageDirectionEdits);
        if (suggestions.size > 0) map.set(unit.id, suggestions);
      }
    });
    return map;
  })();

  return (
    <div
      id={`scene-${scene.id}`}
      className={`border rounded-lg transition-colors ${
        isFullyCut ? "border-stone-200 bg-stone-50 dark:border-stone-700 dark:bg-stone-900" : "border-stone-100 bg-white dark:border-stone-800 dark:bg-stone-900"
      }`}
    >
      {/* Header row: collapse button + restore-all + focus */}
      <div className={`group flex items-center rounded-lg ${isFullyCut ? "opacity-50" : ""}`}>
        <button
          onClick={() => onToggleCollapsed()}
          className="flex items-center gap-3 flex-1 text-left px-4 py-3 hover:bg-stone-50 dark:hover:bg-stone-800 rounded-lg"
        >
          <span className="text-xs text-stone-400 dark:text-stone-400">{collapsed ? "▶" : "▼"}</span>
          <span className={`font-semibold text-sm ${isFullyCut ? "text-stone-400 dark:text-stone-400 line-through" : "text-stone-600 dark:text-stone-300"}`}>
            {scene.sceneType === "chorus" ? "CHORUS"
              : scene.sceneType === "epilogue" ? "EPILOGUE"
              : scene.sceneType === "prologue" ? "PROLOGUE"
              : scene.title}
          </span>
          {(scene.sceneType === "chorus" || scene.sceneType === "epilogue" || scene.sceneType === "prologue") && (
            <span className="text-xs text-stone-400 dark:text-stone-500 font-normal italic">{scene.sceneType}</span>
          )}
          {isFullyCut && (
            <span className="text-xs text-stone-400 bg-stone-200 dark:text-stone-400 dark:bg-stone-700 px-1.5 py-0.5 rounded font-normal">
              fully cut
            </span>
          )}
          {(
            <span className="ml-auto text-xs text-stone-400 tabular-nums flex items-center gap-1.5">
              {timeMins ? (
                <>
                  <span className={timeMins.afterCut < timeMins.original - 0.01 ? "text-amber-600 font-medium" : ""}>
                    {fmtMins(timeMins.afterCut)}
                  </span>
                  {viewMode !== "clean" && timeMins.afterCut < timeMins.original - 0.01 && (
                    <span className="text-stone-300 dark:text-stone-600">/ {fmtMins(timeMins.original)}</span>
                  )}
                  <span className="text-stone-300 dark:text-stone-600">@ {wpm}wpm</span>
                </>
              ) : (
                <>
                  {displayKept === displayOriginal ? (
                    <span>{displayOriginal.toLocaleString()}</span>
                  ) : (
                    <>
                      <span className="text-amber-600 font-medium">{displayKept.toLocaleString()}</span>
                      {viewMode !== "clean" && (
                        <span className="text-stone-300 dark:text-stone-600">/ {displayOriginal.toLocaleString()}</span>
                      )}
                    </>
                  )}
                  {viewMode !== "clean" && pctCut > 0 && (
                    <span className="text-amber-500 font-medium">−{pctCut}%</span>
                  )}
                  <span className="text-stone-300 dark:text-stone-600">{metric}</span>
                </>
              )}
            </span>
          )}
        </button>

        {/* Restore all — only in Restore mode; always-visible (not hover-only) */}
        {cutUnitIds.length > 0 && activeTool === "restore" && (
          <button
            onClick={handleRestoreAll}
            className="mr-3 text-sm px-3 py-1 rounded border border-green-300 bg-green-50 text-green-700 hover:bg-green-100 hover:border-green-400 dark:border-green-700 dark:bg-green-950/50 dark:text-green-400 dark:hover:bg-green-900/50 dark:hover:border-green-600 transition-all shrink-0 font-medium"
            title="Restore all cuts in this scene"
          >
            ↩ restore all
          </button>
        )}
      </div>

      {!collapsed && (
        <div className="px-4 pb-4 space-y-0.5">
          {units.flatMap(({ unit, status }) => {
            const isFiltering = filteredCharacterIds && filteredCharacterIds.size > 0;
            const elements: React.ReactNode[] = [];
            const item = viewById.get(unit.id)!;

            if (unit.type === "speech" && item.type === "speech") {
              if (isFiltering && !filteredCharacterIds!.has(unit.characterId)) return [];

              // Check if this is a synthetic insertion unit
              const insertionData = insertions?.[unit.id];

              if (insertionData) {
                elements.push(
                  <InsertionBlock
                    key={unit.id}
                    insertion={insertionData}
                    castList={castList}
                    characterAliases={characterAliases}
                    isContinuation={item.isContinuation}
                    onRemove={(id) => projectDispatch({ type: "REMOVE_INSERTED", itemId: id })}
                    onEdit={(ins) => setInsertionModalState({ mode: "edit", insertion: ins })}
                  />
                );
              } else {
                const splitRole = activeCut.speechSplits?.[unit.id] ? "part1" : unit.id.endsWith(":s2") ? "part2" : undefined;
                elements.push(
                  <SpeechBlock
                    key={unit.id}
                    item={item}
                    cut={activeCut}
                    actorColor={charColor[item.resolved.speakers[0]]}
                    onRestore={() => onRestoreSpeech(unit.id)}
                    castList={castList}
                    speechReassignedTo={speechReassignments?.[unit.id] ?? null}
                    charsWithEntrance={charsWithEntrance}
                    onStageAtSpeech={onStageAtUnit.get(unit.id)}
                    onReassign={onReassign}
                    characterAliases={characterAliases}
                    splitRole={splitRole}
                    onSplit={onSplit}
                    onMerge={unit.id.endsWith(":s2") ? onMerge : undefined}
                  />
                );
              }
            } else if (unit.type === "stage" && item.type === "stage") {
              if (isFiltering) {
                // Show entrance/exit SDs that mention a filtered character; hide all others
                const hasFilteredChar = filteredCharacterIds && item.resolved.characters.some((id) => filteredCharacterIds.has(id));
                if (!hasFilteredChar) return [];
              }
              if (status === "cut" && viewMode === "clean") return [];
              const insertedSD = activeCut.insertedSDs?.[unit.id];
              elements.push(insertedSD ? (
                <InsertedSDBlock
                  key={unit.id}
                  sd={insertedSD}
                  status={status}
                  castList={castList}
                  characterAliases={characterAliases}
                  onRestore={() => onRestoreUnits([unit.id])}
                  onRemove={(id) => projectDispatch({ type: "REMOVE_INSERTED", itemId: id })}
                  onEdit={(sd) => setInsertSDModalState({ mode: "edit", sd })}
                />
              ) : (
                <StageDirectionBlock
                  key={unit.id}
                  stage={unit}
                  status={status}
                  cut={activeCut}
                  onCut={() => onCutUnit(unit.id)}
                  // A direction inside a cut speech comes back with the speech
                  onRestore={activeCut.cutMap[unit.id] === "cut" ? () => onRestoreUnits([unit.id]) : undefined}
                  castList={castList}
                  onStageAtSd={unit.stageType === "exit" ? onStageAtUnit.get(unit.id) : undefined}
                  entranceSuggestionsAtSd={entranceSuggestionsAtSd.get(unit.id)}
                />
              ));
            }

            // Helper renderers for insert zones
            function renderInsertZone(afterId: string) {
              if (!canInsert) return null;
              return (
                <div
                  key={`insert-zone-${afterId}`}
                  className="group/insert h-2 hover:h-7 transition-[height] flex items-center overflow-hidden"
                >
                  <button
                    className="opacity-0 group-hover/insert:opacity-100 transition-opacity text-xs px-2 py-0.5 rounded border border-green-300 bg-green-50 text-green-700 hover:bg-green-100 dark:border-green-700 dark:bg-green-950/50 dark:text-green-400 dark:hover:bg-green-900/50 w-full text-left"
                    onClick={(e) => { e.stopPropagation(); setInsertionModalState({ mode: "create", afterUnitId: afterId }); }}
                  >
                    + Insert here
                  </button>
                </div>
              );
            }
            function renderInsertSDZone(afterId: string) {
              if (!canInsertSD) return null;
              return (
                <div
                  key={`insert-sd-zone-${afterId}`}
                  className="group/insert-sd h-2 hover:h-7 transition-[height] flex items-center overflow-hidden"
                >
                  <button
                    className="opacity-0 group-hover/insert-sd:opacity-100 transition-opacity text-xs px-2 py-0.5 rounded border border-sky-300 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-400 dark:hover:bg-sky-900/50 w-full text-left"
                    onClick={(e) => { e.stopPropagation(); setInsertSDModalState({ mode: "create", afterUnitId: afterId }); }}
                  >
                    + Insert SD
                  </button>
                </div>
              );
            }

            const insertZone = renderInsertZone(unit.id) ?? renderInsertSDZone(unit.id);
            if (insertZone) elements.push(insertZone);

            const divider = viewById.get(`${unit.id}:divider`);
            if (divider?.type === "divider") {
              if (divider.pause) {
                elements.push(<PauseIndicator key={`${divider.id}-pause`} name={divider.pause.name} minutes={divider.pause.minutes} />);
              }
              if (viewMode !== "clean" || divider.followsKept) {
                elements.push(
                  <div key={divider.id} className="flex items-center gap-2 my-3 px-2 select-none pointer-events-none">
                    <div className="flex-1 h-px bg-amber-300 dark:bg-amber-700" />
                    <span className="text-xs font-bold text-amber-600 dark:text-amber-400 px-1">Part {divider.label}</span>
                    <div className="flex-1 h-px bg-amber-300 dark:bg-amber-700" />
                  </div>
                );
              }
            }

            return elements;
          })}
        </div>
      )}

      {/* Insertion modal — rendered outside the collapsed check so it stays mounted */}
      {insertionModalState && (
        <InsertionModal
          afterUnitId={
            insertionModalState.mode === "create"
              ? insertionModalState.afterUnitId
              : insertionModalState.insertion.afterUnitId
          }
          existingInsertion={insertionModalState.mode === "edit" ? insertionModalState.insertion : undefined}
          castList={castList}
          characterAliases={characterAliases}
          onSave={(ins) => {
            if (insertionModalState.mode === "edit") {
              projectDispatch({ type: "UPDATE_INSERTION", insertionId: ins.id, characterId: ins.characterId, lines: ins.lines });
            } else {
              onAddInsertion?.(ins);
            }
            setInsertionModalState(null);
          }}
          onCancel={() => setInsertionModalState(null)}
        />
      )}

      {/* Insert SD modal — rendered outside the collapsed check so it stays mounted */}
      {insertSDModalState && (
        <InsertedSDModal
          afterUnitId={
            insertSDModalState.mode === "create"
              ? insertSDModalState.afterUnitId
              : insertSDModalState.sd.afterUnitId
          }
          castList={castList}
          existing={insertSDModalState.mode === "edit" ? insertSDModalState.sd : undefined}
          onConfirm={(sd) => {
            projectDispatch({ type: insertSDModalState.mode === "edit" ? "UPDATE_INSERTED_SD" : "INSERT_SD", sd });
            setInsertSDModalState(null);
          }}
          onClose={() => setInsertSDModalState(null)}
        />
      )}
    </div>
  );
}
