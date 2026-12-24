"use client";

import React from "react";
import type { Act, Character, Scene } from "@/types/play";
import type { Actor, ActorAssignment, Cut } from "@/types/project";
import type { CountPair, LineCounts } from "@/types/cut";
import type { StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import { involves, type ScriptItem } from "@/lib/cuts/scriptView";
import type { CharacterNames } from "@/lib/cuts/directionText";
import { useMetric } from "@/lib/ui/MetricContext";
import HeadingCount from "./HeadingCount";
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
  characterNames: CharacterNames;
  activeCut: Cut;
  lineCounts: LineCounts;
  sceneTimes: StageTimeResult["byScene"];
  filteredCharacterIds: Set<string>;
  focusedSceneId: string | null;
  /** Characters with a kept entrance somewhere in the play */
  charsWithEntrance: Set<string>;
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
  const { metric } = useMetric();

  const isShown = (scene: Scene) => {
    if (focusedSceneId) return scene.id === focusedSceneId;
    return filteredCharacterIds.size === 0 ||
      views.get(scene.id)!.some((item) => item.type === "speech" && involves(item, filteredCharacterIds));
  };
  const displayScenes = scenes.filter(isShown);

  // Hide act entirely if no scenes to show
  if (displayScenes.length === 0) return null;

  // Only the scenes under this heading, which need not be the whole act
  const counts = scenes.map(({ id }): CountPair => {
    if (metric !== "time") return lineCounts.byScene[id][metric];
    return { original: sceneTimes[id].originalMinutes, afterCut: sceneTimes[id].minutes };
  });
  const sum = (part: keyof CountPair) => counts.reduce((total, pair) => total + pair[part], 0);

  return (
    <div className="mb-8">
      <button
        onClick={onToggleCollapsed}
        className="flex items-center gap-2 w-full text-left mb-3 group"
      >
        <span className="text-xs text-muted group-hover:text-stone-800 dark:group-hover:text-stone-200">
          {collapsed ? "▶" : "▼"}
        </span>
        <h2 className="text-lg font-bold text-stone-700 dark:text-stone-200 uppercase tracking-wide">
          {act.divType === "prologue" ? "PROLOGUE"
            : act.divType === "epilogue" ? "EPILOGUE"
            : act.divType === "induction" ? "INDUCTION"
            : act.title}
          {isContinued && <span className="font-normal normal-case text-muted"> (continued)</span>}
        </h2>
        <HeadingCount original={sum("original")} afterCut={sum("afterCut")} className="ml-2" />
      </button>

      {!collapsed && (
        <div className="space-y-6">
          {displayScenes.map((scene) => {
            const pauseEntry = activeCut.pauses?.[`after:${scene.id}`];
            return (
              <React.Fragment key={scene.id}>
                <SceneBlock
                  {...sceneProps}
                  scene={scene}
                  view={views.get(scene.id)!}
                  activeCut={activeCut}
                  filteredCharacterIds={filteredCharacterIds}
                  sceneCounts={lineCounts.byScene[scene.id]}
                  sceneTime={sceneTimes[scene.id]}
                  collapsed={collapsedScenes.has(scene.id)}
                  onToggle={onToggleScene}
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
