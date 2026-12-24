"use client";

import { Fragment, memo, useState } from "react";
import type { Character, Scene, Speech } from "@/types/play";
import type { Actor, ActorAssignment, Cut } from "@/types/project";
import type { SceneCounts } from "@/types/cut";
import type { Insertion } from "@/types/insertion";
import type { InsertedSD } from "@/types/insertedsd";
import { useMetric } from "@/lib/ui/MetricContext";
import { useViewMode } from "@/lib/ui/ViewModeContext";
import { useEditMode } from "@/lib/ui/EditModeContext";
import { useProject } from "@/lib/project/ProjectStore";
import type { RunningTime } from "@/lib/cuts/StageTimeEngine";
import { StageTracker } from "@/lib/cuts/onStage";
import { sceneTop, wholeSpeechId } from "@/lib/cuts/expandUtils";
import type { CharacterNames } from "@/lib/cuts/directionText";
import { buildEditIndex } from "@/lib/cuts/scriptIndex";
import { involves, type ScriptDirection, type ScriptItem, type ScriptSpeech } from "@/lib/cuts/scriptView";
import HeadingCount from "./HeadingCount";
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
  characterNames: CharacterNames;
  activeCut: Cut;
  sceneCounts: SceneCounts;
  sceneTime: RunningTime;
  /** Show only these characters. Empty shows everyone. */
  filteredCharacterIds: Set<string>;
  /** Characters with a kept entrance somewhere in the play */
  charsWithEntrance: Set<string>;
  collapsed: boolean;
  onToggle: (sceneId: string) => void;
  /** Called when "restore all" is used */
  onRestoreScene: () => void;
}

/**
 * The gap between units. Its button lies over the gap when it is pointed at or reached with the keyboard, so the
 * text does not move. On a touch screen every gap is as high as its button.
 */
function InsertZone({ label, tone, onClick }: { label: string; tone: "green" | "sky"; onClick: () => void }) {
  const color = tone === "green"
    ? "border-green-300 bg-green-50 text-green-700 hover:bg-green-100 dark:border-green-700 dark:bg-green-950 dark:text-green-400 dark:hover:bg-green-900"
    : "border-sky-300 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-400 dark:hover:bg-sky-900";
  return (
    <div className="group/insert relative h-2 pointer-coarse:h-7">
      <button
        className={`absolute inset-x-0 top-1/2 -translate-y-1/2 z-10 opacity-0 pointer-events-none group-hover/insert:opacity-100 group-hover/insert:pointer-events-auto focus-visible:opacity-100 pointer-coarse:opacity-100 pointer-coarse:pointer-events-auto transition-opacity text-xs px-2 py-0.5 rounded border text-left ${color}`}
        onClick={(e) => { e.stopPropagation(); onClick(); }}
      >
        {label}
      </button>
    </div>
  );
}

/** `memo` helps only while every prop stays the same object: pass no function made in place. */
export default memo(function SceneBlock({
  scene, view, assignments, actors, castList, characterNames, activeCut, sceneCounts, sceneTime, filteredCharacterIds, charsWithEntrance,
  collapsed, onToggle, onRestoreScene,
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
  const { metric } = useMetric();
  const { activeTool } = useEditMode();
  const { dispatch: projectDispatch } = useProject();

  const { viewMode } = useViewMode();

  const charColor: Record<string, string> = {};
  for (const a of assignments) {
    const actor = actors.find((ac) => ac.id === a.actorId);
    if (actor) charColor[a.characterId] = actor.color;
  }

  const counts = metric === "time"
    ? { original: sceneTime.originalMinutes, afterCut: sceneTime.minutes }
    : sceneCounts[metric];
  const isFullyCut = sceneCounts.lines.original > 0 && sceneCounts.lines.afterCut === 0;

  const cutUnitIds = buildEditIndex(view, activeCut, "cut");
  const sceneUnits = view.flatMap((item) => (item.type === "divider" ? [] : [item.resolved.unit]));

  /** The speech as the play has it, for any part of it on screen */
  const wholeSpeech = (unitId: string) => scene.units.find((u): u is Speech => u.type === "speech" && u.id === wholeSpeechId(unitId))!;
  const cutUnit = (unitId: string) => projectDispatch({ type: "APPLY_CUTS", sceneUnits, unitIds: [unitId], ops: [] });
  const restoreUnits = (unitIds: string[]) => projectDispatch({ type: "RESTORE_UNITS", sceneUnits, unitIds });

  function handleRestoreAll(e: React.MouseEvent) {
    e.stopPropagation();
    restoreUnits(cutUnitIds);
    onRestoreScene();
  }

  // Insert zones are available when the Insert tool is active
  const canInsert = activeTool === "insert";
  // Insert SD zones are available when the Edit SDs tool is active
  const canInsertSD = activeTool === "edit-sds";

  // Who is on stage just before each unit in this cut (⟳ sync exits, "ALL" for speakers), and who
  // could come on at each entrance (⟳ sync entrances): the scene has no entrance for them, and they
  // have not spoken or left yet
  const onStageAtUnit = new Map<string, Set<string>>();
  const couldEnterAt = new Map<string, Set<string>>();
  const items = view.filter((item) => item.type !== "divider");
  const stage = new StageTracker(items.map((item) => item.resolved));
  const withoutEntrance = new Set(stage.onStage);
  for (const item of items) {
    onStageAtUnit.set(item.id, new Set(stage.onStage));
    if (item.type === "speech") {
      if (item.resolved.status === "kept") item.resolved.speakers.forEach((id) => withoutEntrance.delete(id));
    } else if (item.resolved.unit.stageType === "entrance") {
      if (withoutEntrance.size > 0) couldEnterAt.set(item.id, new Set(withoutEntrance));
    }
    stage.step(item.resolved).left.forEach((id) => withoutEntrance.delete(id));
  }

  function renderItem(item: ScriptSpeech | ScriptDirection) {
    const { id } = item;
    const removeInserted = () => projectDispatch({ type: "REMOVE_INSERTED", sceneUnits, itemId: id });

    if (item.type === "speech") {
      const insertion = activeCut.insertions?.[id];
      if (insertion) {
        return (
          <InsertionBlock
            insertion={insertion}
            lines={item.lines}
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
          castList={castList}
          actorColor={charColor[item.resolved.speakers[0]]}
          editing={{
            sceneUnits,
            charsWithEntrance,
            onStage: onStageAtUnit.get(id)!,
            onCut: () => cutUnit(id),
            onRestore: () => projectDispatch({ type: "RESTORE_SPEECH", sceneUnits, unitId: id }),
            onReassign: (characterIds) => projectDispatch({ type: "REASSIGN_SPEECH", sceneUnits, unitId: id, characterIds }),
            onSplit: (lineIndex, wordOffset) => projectDispatch({ type: "SPLIT_SPEECH", speech: wholeSpeech(id), unitId: id, lineIndex, wordOffset }),
            onMerge: id.endsWith(":s2") ? () => projectDispatch({ type: "MERGE_SPEECH", speech: wholeSpeech(id), unitId: id }) : undefined,
          }}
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
          onRestore={() => restoreUnits([id])}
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
        onCut={() => cutUnit(id)}
        // A direction inside a cut speech comes back with the speech
        onRestore={activeCut.cutMap[id] === "cut" ? () => restoreUnits([id]) : undefined}
        castList={castList}
        onStageAtSd={unit.stageType === "exit" ? onStageAtUnit.get(id) : undefined}
        couldEnter={couldEnterAt.get(id)}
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
      <div className="group flex items-center rounded-lg">
        <button
          onClick={() => onToggle(scene.id)}
          className="flex items-center gap-3 flex-1 text-left px-4 py-3 hover:bg-stone-50 dark:hover:bg-stone-800 rounded-lg"
        >
          <span className="text-xs text-muted">{collapsed ? "▶" : "▼"}</span>
          <span className={`font-semibold text-sm ${isFullyCut ? "text-muted line-through" : "text-stone-600 dark:text-stone-300"}`}>
            {scene.sceneType === "chorus" ? "CHORUS"
              : scene.sceneType === "epilogue" ? "EPILOGUE"
              : scene.sceneType === "prologue" ? "PROLOGUE"
              : scene.title}
          </span>
          {(scene.sceneType === "chorus" || scene.sceneType === "epilogue" || scene.sceneType === "prologue") && (
            <span className="text-xs text-muted font-normal italic">{scene.sceneType}</span>
          )}
          {isFullyCut && (
            <span className="text-xs text-stone-600 bg-stone-200 dark:text-stone-300 dark:bg-stone-700 px-1.5 py-0.5 rounded font-normal">
              fully cut
            </span>
          )}
          <HeadingCount {...counts} className="ml-auto" />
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
                      <span className="text-xs font-bold text-amber-700 dark:text-amber-400 px-1">Part {item.label}</span>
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
          scene={scene}
          castList={castList}
          characterNames={characterNames}
          characterAliases={characterAliases}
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
});
