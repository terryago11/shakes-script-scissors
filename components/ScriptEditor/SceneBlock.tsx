"use client";

import { Fragment, useState } from "react";
import type { Character, Scene } from "@/types/play";
import type { Actor, ActorAssignment, Cut } from "@/types/project";
import type { SceneCounts } from "@/types/cut";
import type { Insertion } from "@/types/insertion";
import type { InsertedSD } from "@/types/insertedsd";
import { useMetric } from "@/lib/ui/MetricContext";
import { useViewMode } from "@/lib/ui/ViewModeContext";
import { useEditMode } from "@/lib/ui/EditModeContext";
import { useProject } from "@/lib/project/ProjectStore";
import { getExpectedEntrantsAtUnit, type RunningTime } from "@/lib/cuts/StageTimeEngine";
import { StageTracker } from "@/lib/cuts/onStage";
import { sceneTop } from "@/lib/cuts/expandUtils";
import { buildEditIndex } from "@/lib/cuts/scriptIndex";
import { involves, type ScriptDirection, type ScriptItem, type ScriptSpeech } from "@/lib/cuts/scriptView";
import { formatMinutes } from "@/lib/ui/formatMinutes";
import SpeechBlock from "./SpeechBlock";
import StageDirectionBlock from "./StageDirectionBlock";
import InsertionBlock from "./InsertionBlock";
import InsertionModal from "./InsertionModal";
import InsertedSDBlock from "./InsertedSDBlock";
import InsertedSDModal from "./InsertedSDModal";
import PauseIndicator from "./PauseIndicator";

interface Props {
  scene: Scene;
  /** The scene as this cut has it */
  view: ScriptItem[];
  assignments: ActorAssignment[];
  actors: Actor[];
  castList: Character[];
  activeCut: Cut;
  sceneCounts: SceneCounts;
  sceneTime: RunningTime;
  /** Show only these characters. Empty shows everyone. */
  filteredCharacterIds: Set<string>;
  /** Characters with a kept entrance somewhere in the play */
  charsWithEntrance: Set<string>;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onCutUnit: (unitId: string) => void;
  onRestoreUnits: (unitIds: string[]) => void;
  onRestoreSpeech: (unitId: string) => void;
  onReassign: (unitId: string, characterIds: string[] | null) => void;
  onSplit: (unitId: string, atLineIndex: number, atWordOffset?: number) => void;
  onMerge: (unitId: string) => void;
  /** Called when "restore all" is used */
  onRestoreScene: () => void;
}

/** A thin gap between units that opens into a button when pointed at or reached with the keyboard. */
function InsertZone({ label, tone, onClick }: { label: string; tone: "green" | "sky"; onClick: () => void }) {
  const color = tone === "green"
    ? "border-green-300 bg-green-50 text-green-700 hover:bg-green-100 dark:border-green-700 dark:bg-green-950/50 dark:text-green-400 dark:hover:bg-green-900/50"
    : "border-sky-300 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-400 dark:hover:bg-sky-900/50";
  return (
    <div className="insert-zone group/insert h-2 hover:h-7 focus-within:h-7 pointer-coarse:h-7 transition-[height] flex items-center overflow-hidden">
      <button
        className={`opacity-0 group-hover/insert:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-60 transition-opacity text-xs px-2 py-0.5 rounded border w-full text-left ${color}`}
        onClick={(e) => { e.stopPropagation(); onClick(); }}
      >
        {label}
      </button>
    </div>
  );
}

export default function SceneBlock({
  scene, view, assignments, actors, castList, activeCut, sceneCounts, sceneTime, filteredCharacterIds, charsWithEntrance,
  collapsed, onToggleCollapsed,
  onCutUnit, onRestoreUnits, onRestoreSpeech, onReassign, onSplit, onMerge, onRestoreScene,
}: Props) {
  const { characterAliases } = activeCut;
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

  const { viewMode } = useViewMode();

  const charColor: Record<string, string> = {};
  for (const a of assignments) {
    const actor = actors.find((ac) => ac.id === a.actorId);
    if (actor) charColor[a.characterId] = actor.color;
  }

  const { original: displayOriginal, afterCut: displayKept } = metric === "words" ? sceneCounts.words : sceneCounts.lines;
  const pctCut = displayOriginal > 0
    ? Math.round((1 - displayKept / displayOriginal) * 100)
    : 0;
  const isFullyCut = displayOriginal > 0 && displayKept === 0;

  const cutUnitIds = buildEditIndex(view, activeCut, "cut");
  const sceneUnits = view.flatMap((item) => (item.type === "divider" ? [] : [item.resolved.unit]));

  function handleRestoreAll(e: React.MouseEvent) {
    e.stopPropagation();
    onRestoreUnits(cutUnitIds);
    onRestoreScene();
  }

  // Insert zones are available when the Insert tool is active
  const canInsert = activeTool === "insert" && viewMode !== "diff";
  // Insert SD zones are available when the Edit SDs tool is active
  const canInsertSD = activeTool === "edit-sds" && viewMode !== "diff";

  // Who is on stage just before each unit in this cut (Auto-fill on exits, "ALL" for speakers)
  const onStageAtUnit = new Map<string, Set<string>>();
  const items = view.filter((item) => item.type !== "divider");
  const stage = new StageTracker(items.map((item) => item.resolved));
  for (const item of items) {
    onStageAtUnit.set(item.id, new Set(stage.onStage));
    stage.step(item.resolved);
  }

  // Pre-compute entrance suggestions for each entrance SD (enables ⟳ sync entrances button)
  // Looks at exit SDs later in the scene to find chars who exit but have no prior entrance SD.
  const entranceSuggestionsAtSd: Map<string, Set<string>> = (() => {
    const map = new Map<string, Set<string>>();
    sceneUnits.forEach((unit, idx) => {
      if (unit.type === "stage" && unit.stageType === "entrance") {
        const suggestions = getExpectedEntrantsAtUnit(sceneUnits, idx, activeCut.stageDirectionEdits);
        if (suggestions.size > 0) map.set(unit.id, suggestions);
      }
    });
    return map;
  })();

  function renderItem(item: ScriptSpeech | ScriptDirection) {
    const { id } = item;
    const removeInserted = () => projectDispatch({ type: "REMOVE_INSERTED", sceneUnits, itemId: id });

    if (item.type === "speech") {
      const insertion = activeCut.insertions?.[id];
      if (insertion) {
        return (
          <InsertionBlock
            insertion={insertion}
            castList={castList}
            characterAliases={characterAliases}
            isContinuation={item.isContinuation}
            onRemove={removeInserted}
            onEdit={() => setInsertionModalState({ mode: "edit", insertion })}
          />
        );
      }
      return (
        <SpeechBlock
          item={item}
          cut={activeCut}
          actorColor={charColor[item.resolved.speakers[0]]}
          onCut={() => onCutUnit(id)}
          onRestore={() => onRestoreSpeech(id)}
          castList={castList}
          speechReassignedTo={activeCut.speechReassignments?.[id] ?? null}
          charsWithEntrance={charsWithEntrance}
          onStageAtSpeech={onStageAtUnit.get(id)}
          onReassign={onReassign}
          characterAliases={characterAliases}
          splitRole={activeCut.speechSplits?.[id] ? "part1" : id.endsWith(":s2") ? "part2" : undefined}
          onSplit={onSplit}
          onMerge={id.endsWith(":s2") ? onMerge : undefined}
        />
      );
    }

    const { status, unit } = item.resolved;
    const insertedSD = activeCut.insertedSDs?.[id];
    if (insertedSD) {
      return (
        <InsertedSDBlock
          sd={insertedSD}
          status={status}
          castList={castList}
          characterAliases={characterAliases}
          onRestore={() => onRestoreUnits([id])}
          onRemove={removeInserted}
          onEdit={(sd) => setInsertSDModalState({ mode: "edit", sd })}
        />
      );
    }
    return (
      <StageDirectionBlock
        stage={unit}
        status={status}
        cut={activeCut}
        onCut={() => onCutUnit(id)}
        // A direction inside a cut speech comes back with the speech
        onRestore={activeCut.cutMap[id] === "cut" ? () => onRestoreUnits([id]) : undefined}
        castList={castList}
        onStageAtSd={unit.stageType === "exit" ? onStageAtUnit.get(id) : undefined}
        entranceSuggestionsAtSd={entranceSuggestionsAtSd.get(id)}
      />
    );
  }

  const insertZones = (afterUnitId: string) => (
    <>
      {canInsert && <InsertZone label="+ Insert here" tone="green" onClick={() => setInsertionModalState({ mode: "create", afterUnitId })} />}
      {canInsertSD && <InsertZone label="+ Insert SD" tone="sky" onClick={() => setInsertSDModalState({ mode: "create", afterUnitId })} />}
    </>
  );

  return (
    <div
      id={`scene-${scene.id}`}
      className={`scroll-mt-(--bars-bottom) border rounded-lg transition-colors ${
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
          <span className="ml-auto text-xs text-stone-400 tabular-nums flex items-center gap-1.5">
            {metric === "time" ? (
              <>
                <span className={sceneTime.minutes < sceneTime.originalMinutes - 0.01 ? "text-amber-600 font-medium" : ""}>
                  {formatMinutes(sceneTime.minutes, "m")}
                </span>
                {viewMode !== "clean" && sceneTime.minutes < sceneTime.originalMinutes - 0.01 && (
                  <span className="text-stone-300 dark:text-stone-600">/ {formatMinutes(sceneTime.originalMinutes, "m")}</span>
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
          {insertZones(sceneTop(scene.units))}
          {view.map((item) => {
            if (item.type === "divider") {
              if (viewMode === "clean" && !item.followsKept && !item.pause) return null;
              return (
                <Fragment key={item.id}>
                  {item.pause && <PauseIndicator name={item.pause.name} minutes={item.pause.minutes} />}
                  {(viewMode !== "clean" || item.followsKept) && (
                    <div className="flex items-center gap-2 my-3 px-2 select-none pointer-events-none">
                      <div className="flex-1 h-px bg-amber-300 dark:bg-amber-700" />
                      <span className="text-xs font-bold text-amber-600 dark:text-amber-400 px-1">Part {item.label}</span>
                      <div className="flex-1 h-px bg-amber-300 dark:bg-amber-700" />
                    </div>
                  )}
                </Fragment>
              );
            }
            if (filteredCharacterIds.size > 0 && !involves(item, filteredCharacterIds)) return null;
            if (viewMode === "clean" && item.resolved.status === "cut") return null;
            return (
              <Fragment key={item.id}>
                {renderItem(item)}
                {insertZones(item.id)}
              </Fragment>
            );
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
              projectDispatch({ type: "ADD_INSERTION", sceneUnits, insertion: ins });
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
            projectDispatch(insertSDModalState.mode === "edit" ? { type: "UPDATE_INSERTED_SD", sd } : { type: "INSERT_SD", sceneUnits, sd });
            setInsertSDModalState(null);
          }}
          onClose={() => setInsertSDModalState(null)}
        />
      )}
    </div>
  );
}
