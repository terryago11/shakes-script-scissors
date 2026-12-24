"use client";

import React from "react";
import type { Act, Character, Scene } from "@/types/play";
import type { Actor, ActorAssignment, Cut } from "@/types/project";
import type { CountPair, LineCounts } from "@/types/cut";
import type { StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import type { ScriptItem } from "@/lib/cuts/scriptView";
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
  /** Whether the filtered characters have a part in this scene */
  isShown: (sceneId: string) => boolean;
  /** The speeches and directions of the filter, or null to show all */
  filteredIds: Set<string> | null;
  /** Directions, and speeches with a note, that still have the name of someone who is no longer in the draft */
  toReword: Set<string>;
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
  act, scenes, isContinued, views, lineCounts, sceneTimes, isShown, focusedSceneId, activeCut,
  collapsed, onToggleCollapsed, collapsedScenes, onToggleScene, ...sceneProps
}: Props) {
  const { metric } = useMetric();

  const displayScenes = scenes.filter(({ id }) => (focusedSceneId ? id === focusedSceneId : isShown(id)));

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
