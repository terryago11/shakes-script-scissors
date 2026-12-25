"use client";

import React, { useState } from "react";
import type { CountPair, LineCounts } from "@/types/cut";
import type { Act, Play, Scene } from "@/types/play";
import type { Cut, Project } from "@/types/project";
import { expandScene } from "@/lib/cuts/expandUtils";
import type { SubScene } from "@/lib/cuts/rehearsalBlocks";
import type { EffectiveSceneEntry } from "@/lib/cuts/SceneSubdivisionUtils";
import type { StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import { useProject } from "@/lib/project/ProjectStore";
import { actorText } from "@/lib/ui/actorText";
import { formatMinutesSeconds } from "@/lib/ui/formatMinutes";
import type { Metric } from "@/lib/ui/MetricContext";
import { UNCERTAIN_TIME } from "@/components/MissingDirections";
import { formatMeasure, measureScene } from "./dashboardUtils";
import NoteEditor from "./NoteEditor";
import PauseRow from "./PauseRow";
import type { ActorSceneTotals, SongDanceItem } from "./SceneDashboard";
import SongDanceRow from "./SongDanceRow";
import SplitDialog from "./SplitDialog";
import SplitSuggestions from "./SplitSuggestions";

interface Props {
  play: Play;
  project: Project;
  activeCut: Cut;
  effectiveSceneOrder: string[];
  sceneById: Map<string, Scene>;
  sceneActMap: Map<string, Act>;
  /** The scenes in the order of this draft, each part of a divided one by itself */
  sceneEntries: EffectiveSceneEntry[];
  /** Actor ID → real scene ID → lines, words and stage time */
  actorSceneMatrix: Map<string, Map<string, ActorSceneTotals>>;
  lineCounts: LineCounts;
  stageTime: StageTimeResult;
  metric: Metric;
  /** By scene ID */
  songsAndDances: Map<string, SongDanceItem[]>;
  /** The parts that the entrances would divide each scene into, by scene ID */
  suggestedParts: Map<string, SubScene[]>;
}

/** Times are sums of fractions, so two equal ones can differ a little */
const isShortened = ({ original, afterCut }: CountPair) => afterCut < original - 0.01;

function SceneSize({ size, metric }: { size: CountPair; metric: Metric }) {
  return (
    <span className="ml-auto text-xs tabular-nums text-muted shrink-0">
      {formatMeasure(size.afterCut, metric)}
      {isShortened(size) && <span className="text-muted ml-1">/ {formatMeasure(size.original, metric)}</span>}
    </span>
  );
}

/** The kind of data that a dragged scene carries. Words dragged out of a text field carry another. */
const SCENE_ID = "application/x-scene-id";

/** Everything below the middle of a scene's row means after it, so a scene can also be dropped at the very end */
function isAfterScene(e: React.DragEvent): boolean {
  const { top, height } = e.currentTarget.querySelector("[draggable]")!.getBoundingClientRect();
  return e.clientY > top + height / 2;
}

export default function SceneList({
  play,
  project,
  activeCut,
  effectiveSceneOrder,
  sceneById,
  sceneActMap,
  sceneEntries,
  actorSceneMatrix,
  lineCounts,
  stageTime,
  metric,
  songsAndDances,
  suggestedParts,
}: Props) {
  const { dispatch } = useProject();
  const [dropTarget, setDropTarget] = useState<{ sceneId: string; isAfter: boolean } | null>(null);
  // The scene being divided in the dialog
  const [splitScene, setSplitScene] = useState<Scene | null>(null);

  const scenes = effectiveSceneOrder.flatMap((sceneId) => sceneById.get(sceneId) ?? []);
  const sizeOf = (sceneId: string) => measureScene(sceneId, metric, lineCounts, stageTime);
  const unitsOf = (scene: Scene) => expandScene(scene.units, activeCut, play.castList);

  function addSplit(scene: Scene, afterUnitId: string) {
    dispatch({ type: "ADD_SCENE_SPLIT", realSceneId: scene.id, sceneUnits: unitsOf(scene), afterUnitId });
  }

  function removeSplit(scene: Scene, splitId: string) {
    dispatch({ type: "REMOVE_SCENE_SPLIT", realSceneId: scene.id, sceneUnits: unitsOf(scene), splitId });
  }

  function handleDragStart(e: React.DragEvent, sceneId: string) {
    // Words marked in a field can be dragged too. Marked words of the row itself are the target of a drag that moves the scene.
    if (e.target instanceof HTMLInputElement) return;
    e.dataTransfer.setData(SCENE_ID, sceneId);
    e.dataTransfer.effectAllowed = "move";
  }

  function handleDragOver(e: React.DragEvent, sceneId: string) {
    if (!e.dataTransfer.types.includes(SCENE_ID)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDropTarget({ sceneId, isAfter: isAfterScene(e) });
  }

  function handleDrop(e: React.DragEvent, targetSceneId: string) {
    setDropTarget(null);
    const draggedId = e.dataTransfer.getData(SCENE_ID);
    if (!effectiveSceneOrder.includes(draggedId) || draggedId === targetSceneId) return;
    e.preventDefault();
    const newOrder = effectiveSceneOrder.filter((id) => id !== draggedId);
    newOrder.splice(newOrder.indexOf(targetSceneId) + (isAfterScene(e) ? 1 : 0), 0, draggedId);
    if (newOrder.some((id, i) => id !== effectiveSceneOrder[i])) dispatch({ type: "SET_SCENE_ORDER", sceneOrder: newOrder });
  }

  return (
    <div className="space-y-0">
      {splitScene && (
        <SplitDialog
          play={play}
          scene={splitScene}
          cut={activeCut}
          onSplit={(afterUnitId) => addSplit(splitScene, afterUnitId)}
          onClose={() => setSplitScene(null)}
        />
      )}

      <p className="text-xs text-muted mb-3 flex items-center gap-1">
        <span>⠿</span> Drag scenes to reorder · click split icon to subdivide scene · add notes as needed · add a pause after any scene or part
      </p>
      {scenes.map((scene, i) => {
        const act = sceneActMap.get(scene.id)!;
        // A moved scene can give an act two headings
        const needsActHeading = i === 0 || act !== sceneActMap.get(scenes[i - 1].id);
        const parts = sceneEntries.filter((entry) => entry.realSceneId === scene.id);
        const isDivided = parts.length > 1;
        const size = sizeOf(scene.id);
        const percentLeft = size.original > 0 ? Math.min(100, (size.afterCut / size.original) * 100) : 100;
        const pause = activeCut.pauses?.[`after:${scene.id}`];
        const isDropTarget = dropTarget?.sceneId === scene.id;
        const actorsInScene = project.actors.flatMap((actor) => {
          const cell = actorSceneMatrix.get(actor.id)?.get(scene.id);
          return cell ? [{ actor, cell }] : [];
        });

        return (
          <div
            key={scene.id}
            className="relative flow-root"
            onDragOver={(e) => handleDragOver(e, scene.id)}
            onDragLeave={() => setDropTarget(null)}
            onDrop={(e) => handleDrop(e, scene.id)}
          >
            {/* Drop indicator */}
            {isDropTarget && (
              <div className={`pointer-events-none absolute left-0 right-0 h-0.5 bg-amber-400 rounded-full ${dropTarget.isAfter ? "-bottom-0.5" : "-top-0.5"}`} />
            )}

            {needsActHeading && (
              <div className="pt-3 pb-1 group/note">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-widest text-muted">
                    {act.title}
                  </span>
                  <NoteEditor
                    note={project.actDescriptions?.[act.id]}
                    placeholder="Add act note…"
                    onSave={(description) => dispatch({ type: "SET_ACT_DESCRIPTION", actId: act.id, description })}
                  />
                </div>
              </div>
            )}
            <div
              className={`py-3 border-b border-stone-100 dark:border-stone-800 transition-colors group group/note cursor-grab ${
                isDropTarget ? "bg-amber-50 dark:bg-amber-950/30" : "hover:bg-stone-50/60 dark:hover:bg-stone-800/40"
              }`}
              draggable
              // Dragging across a text field marks the words in it
              onMouseDown={(e) => { e.currentTarget.draggable = !(e.target instanceof HTMLInputElement); }}
              onDragStart={(e) => handleDragStart(e, scene.id)}
              onDragEnd={() => setDropTarget(null)}
            >
              {/* Drag handle, act, scene title, split button and size */}
              <div className="flex items-baseline gap-2 mb-1.5">
                <span className="opacity-0 group-hover:opacity-100 text-muted text-xs select-none shrink-0 transition-opacity cursor-grab">
                  ⠿
                </span>
                <span className="text-xs text-muted shrink-0">{act.title}</span>
                <span className="text-sm font-medium text-stone-700 dark:text-stone-200 truncate">{scene.title}</span>
                {parts.length < 3 && (
                  <button
                    onClick={(e) => { e.stopPropagation(); setSplitScene(scene); }}
                    title="Subdivide scene by line no"
                    className="group/split flex items-center gap-1 text-muted hover:text-amber-700 dark:hover:text-amber-400 transition-colors shrink-0 ml-1"
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="1" y="1" width="10" height="4" rx="1"/>
                      <rect x="1" y="7" width="10" height="4" rx="1"/>
                    </svg>
                    <span className="hidden sm:inline opacity-0 group-hover/split:opacity-100 transition-opacity text-xs">
                      Subdivide scene by line no
                    </span>
                  </button>
                )}
                <SceneSize size={size} metric={metric} />
              </div>

              {/* Cut bar */}
              <div className="h-1.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden mb-2">
                <div
                  className={`h-full rounded-full transition-all ${isShortened(size) ? "bg-amber-400" : "bg-stone-300"}`}
                  style={{ width: `${percentLeft}%` }}
                />
              </div>

              <div className="mb-1.5">
                <NoteEditor
                  note={project.sceneDescriptions?.[scene.id]}
                  placeholder="Add a production note…"
                  onSave={(description) => dispatch({ type: "SET_SCENE_DESCRIPTION", sceneId: scene.id, description })}
                />
              </div>

              {songsAndDances.get(scene.id)!.map((item) => (
                <SongDanceRow key={item.id} item={item} minutes={activeCut.stageDurations?.[item.id]} />
              ))}

              {/* Actor presence strip */}
              {actorsInScene.length > 0 && (
                <div className="flex gap-1 flex-wrap">
                  {actorsInScene.map(({ actor, cell }) => (
                    <div
                      key={actor.id}
                      className="flex items-center gap-1 text-xs px-1.5 py-0.5 rounded-full border"
                      style={{ borderColor: `${actor.color}60`, backgroundColor: `${actor.color}18` }}
                      title={`${actor.name}: ${formatMinutesSeconds(cell.minutes)} on stage${cell.isUncertain ? `, ${UNCERTAIN_TIME}` : ""}`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: actor.color }} />
                      <span className="text-actor" style={actorText(actor.color)}>
                        {actor.name}{cell.isUncertain && " ⚠"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {isDivided && parts.map((part) => (
              <React.Fragment key={part.id}>
                <div className="ml-4 pl-3 border-l-2 border-amber-200 dark:border-amber-800 py-2 border-b border-stone-100 dark:border-stone-800 group/subsc">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/40 px-1.5 py-0.5 rounded shrink-0">
                      {part.label}
                    </span>
                    <span className="text-xs text-muted truncate">{part.title}</span>
                    {part.splitId && (
                      <button
                        onClick={() => removeSplit(scene, part.splitId!)}
                        title={`Remove split before Part ${part.label}`}
                        className="opacity-0 group-hover/subsc:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 text-xs text-muted hover:text-red-600 dark:hover:text-red-400 transition-opacity shrink-0"
                      >
                        ×
                      </button>
                    )}
                    <SceneSize size={sizeOf(part.id)} metric={metric} />
                  </div>
                </div>
                {/* The pause after the last part is the one after the scene, below */}
                {part.partIndex < part.partCount - 1 && <PauseRow afterSceneId={part.pauseAfter} pause={part.pause} />}
              </React.Fragment>
            ))}

            <SplitSuggestions
              parts={isDivided ? [] : suggestedParts.get(scene.id)!}
              onSplit={(afterUnitId) => addSplit(scene, afterUnitId)}
            />

            <PauseRow afterSceneId={scene.id} pause={pause} />

            {/* Spacer between items (except last) */}
            {i < scenes.length - 1 && pause && <div className="h-1" />}
          </div>
        );
      })}
    </div>
  );
}
