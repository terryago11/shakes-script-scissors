"use client";

import React, { useState, useEffect, useRef } from "react";
import type { Act, Character, Scene } from "@/types/play";
import type { Actor, ActorAssignment, Cut } from "@/types/project";
import type { CountPair, LineCounts } from "@/types/cut";
import type { StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import { involves, type ScriptItem } from "@/lib/cuts/scriptView";
import { formatMinutes } from "@/lib/ui/formatMinutes";
import { useMetric } from "@/lib/ui/MetricContext";
import { useViewMode } from "@/lib/ui/ViewModeContext";
import SceneBlock from "./SceneBlock";
import PauseIndicator from "./PauseIndicator";

interface Props {
  act: Act;
  /** Neighbouring scenes of this act, in playing order */
  scenes: Scene[];
  /** The act already has a heading further up: a scene of another act was moved into it */
  isContinued: boolean;
  views: Map<string, ScriptItem[]>;
  assignments: ActorAssignment[];
  actors: Actor[];
  castList: Character[];
  activeCut: Cut;
  lineCounts: LineCounts;
  sceneTimes: StageTimeResult["byScene"];
  filteredCharacterIds: Set<string>;
  focusedSceneId: string | null;
  /** Characters with a kept entrance somewhere in the play */
  charsWithEntrance: Set<string>;
  onCutUnit: (unitId: string) => void;
  onRestoreUnits: (unitIds: string[]) => void;
  onRestoreSpeech: (unitId: string) => void;
  onReassign: (unitId: string, characterIds: string[] | null) => void;
  onSplit: (unitId: string, atLineIndex: number, atWordOffset?: number) => void;
  onMerge: (unitId: string) => void;
  onRestoreScene: () => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  collapsedScenes: Set<string>;
  onToggleScene: (sceneId: string) => void;
}

export default function ActBlock({
  act, scenes, isContinued, views, lineCounts, sceneTimes, filteredCharacterIds, focusedSceneId, activeCut,
  collapsed, onToggleCollapsed, collapsedScenes, onToggleScene, ...sceneProps
}: Props) {
  // Increment generation each time act transitions to collapsed → SceneBlocks remount fresh (uncollapsed)
  const [generation, setGeneration] = useState(0);
  const prevCollapsedRef = useRef(collapsed);
  useEffect(() => {
    if (collapsed && !prevCollapsedRef.current) {
      setGeneration((g) => g + 1);
    }
    prevCollapsedRef.current = collapsed;
  }, [collapsed]);
  const { metric, wpm } = useMetric();
  const { viewMode } = useViewMode();
  const isClean = viewMode === "clean";

  const isShown = (scene: Scene) => {
    if (focusedSceneId) return scene.id === focusedSceneId;
    return filteredCharacterIds.size === 0 ||
      views.get(scene.id)!.some((item) => item.type === "speech" && involves(item, filteredCharacterIds));
  };
  const displayScenes = scenes.filter(isShown);

  // Hide act entirely if no scenes to show
  if (displayScenes.length === 0) return null;

  // Only the scenes under this heading, which need not be the whole act
  const sum = (measure: (sceneId: string) => CountPair) => scenes.map((scene) => measure(scene.id)).reduce(
    (total, { original, afterCut }) => ({ original: total.original + original, afterCut: total.afterCut + afterCut }),
    { original: 0, afterCut: 0 }
  );
  const counts = metric === "time" ? null : sum((id) => lineCounts.byScene[id][metric]);
  const timeMins = metric === "time" ? sum((id) => ({ original: sceneTimes[id].originalMinutes, afterCut: sceneTimes[id].minutes })) : null;
  const pctCut = counts && counts.original > 0
    ? Math.round((1 - counts.afterCut / counts.original) * 100)
    : 0;

  return (
    <div className="mb-8">
      <button
        onClick={onToggleCollapsed}
        className="flex items-center gap-2 w-full text-left mb-3 group"
      >
        <span className="text-xs text-stone-400 dark:text-stone-400 group-hover:text-stone-600 dark:group-hover:text-stone-300">
          {collapsed ? "▶" : "▼"}
        </span>
        <h2 className="text-lg font-bold text-stone-700 dark:text-stone-200 uppercase tracking-wide">
          {act.divType === "prologue" ? "PROLOGUE"
            : act.divType === "epilogue" ? "EPILOGUE"
            : act.divType === "induction" ? "INDUCTION"
            : act.title}
          {isContinued && <span className="font-normal normal-case text-stone-400"> (continued)</span>}
        </h2>
        {(counts || timeMins) && (
          <span className="ml-2 text-xs text-stone-400 dark:text-stone-400 tabular-nums font-normal normal-case tracking-normal flex items-center gap-1">
            {timeMins ? (
              <>
                <span className={timeMins.afterCut < timeMins.original - 0.01 ? "text-amber-600 font-medium" : ""}>
                  {formatMinutes(timeMins.afterCut, "m")}
                </span>
                {!isClean && timeMins.afterCut < timeMins.original - 0.01 && (
                  <span className="text-stone-300 dark:text-stone-600">/ {formatMinutes(timeMins.original, "m")}</span>
                )}
                <span className="text-stone-300 dark:text-stone-600">@ {wpm}wpm</span>
              </>
            ) : (
              <>
                {counts!.original !== counts!.afterCut ? (
                  <>
                    <span className="text-amber-600 font-medium">{counts!.afterCut.toLocaleString()}</span>
                    {!isClean && (
                      <span className="text-stone-300 dark:text-stone-600">/ {counts!.original.toLocaleString()}</span>
                    )}
                  </>
                ) : (
                  <span>{counts!.afterCut.toLocaleString()}</span>
                )}
                {!isClean && pctCut > 0 && (
                  <span className="text-amber-500 font-medium">−{pctCut}%</span>
                )}
                <span className="text-stone-300 dark:text-stone-600">{metric}</span>
              </>
            )}
          </span>
        )}
      </button>

      {!collapsed && (
        <div className="space-y-6">
          {displayScenes.map((scene) => {
            const pauseEntry = activeCut.pauses?.[`after:${scene.id}`];
            return (
              <React.Fragment key={`${scene.id}-${generation}`}>
                <SceneBlock
                  {...sceneProps}
                  scene={scene}
                  view={views.get(scene.id)!}
                  activeCut={activeCut}
                  filteredCharacterIds={filteredCharacterIds}
                  sceneCounts={lineCounts.byScene[scene.id]}
                  sceneTime={sceneTimes[scene.id]}
                  collapsed={collapsedScenes.has(scene.id)}
                  onToggleCollapsed={() => onToggleScene(scene.id)}
                />
                {pauseEntry && (
                  <PauseIndicator name={pauseEntry.name} minutes={pauseEntry.minutes} />
                )}
              </React.Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}
