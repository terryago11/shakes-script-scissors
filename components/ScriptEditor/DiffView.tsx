"use client";

import { useMemo } from "react";
import type { Act, Character, Play, Scene } from "@/types/play";
import type { Actor, ActorAssignment, Cut } from "@/types/project";
import { buildSceneView, ORIGINAL_TEXT, pairViews, type ScriptItem } from "@/lib/cuts/scriptView";
import { ViewModeProvider } from "@/lib/ui/ViewModeContext";
import SpeechBlock from "./SpeechBlock";
import StageDirectionBlock from "./StageDirectionBlock";
import InsertionBlock from "./InsertionBlock";
import InsertedSDBlock from "./InsertedSDBlock";

interface Props {
  play: Play;
  /** Scenes in the left cut's order */
  orderedGroups: Array<{ act: Act; scenes: Scene[] }>;
  leftCut: Cut;
  /** Null to compare with the original text */
  rightCut: Cut | null;
  assignments: ActorAssignment[];
  actors: Actor[];
  filteredCharacterIds?: Set<string>;
  focusedSceneId: string | null;
  /** Null when the left column is not the active cut, so nothing in it can be edited */
  onCutUnit: ((unitId: string) => void) | null;
  onRestoreUnits: ((unitIds: string[]) => void) | null;
  onRestoreSpeech: ((unitId: string) => void) | null;
  /** All cuts in the project, for the pickers */
  cuts: Cut[];
  activeCutId: string;
  /** Currently selected left-column cut ID (null = active cut) */
  diffLeftId: string | null;
  /** Currently selected right-column cut ID (null = original text) */
  diffRightId: string | null;
  onSetDiffLeft: (id: string | null) => void;
  onSetDiffRight: (id: string | null) => void;
}

/** One side of a row: the parts of a unit as one version has them. */
function Column({ items, cut, castList, charColor, onCutUnit, onRestoreUnits, onRestoreSpeech }: {
  items: ScriptItem[];
  cut: Cut;
  castList: Character[];
  charColor: Record<string, string>;
} & Partial<Pick<Props, "onCutUnit" | "onRestoreUnits" | "onRestoreSpeech">>) {
  return items.map((item) => {
    if (item.type === "divider") {
      return (
        <div key={item.id} className="text-center text-xs font-bold text-amber-600 dark:text-amber-400 my-2">
          Part {item.label}
        </div>
      );
    }
    if (item.type === "speech") {
      const insertion = cut.insertions?.[item.id];
      return insertion ? (
        <InsertionBlock
          key={item.id}
          insertion={insertion}
          castList={castList}
          characterAliases={cut.characterAliases}
          isContinuation={item.isContinuation}
        />
      ) : (
        <SpeechBlock
          key={item.id}
          item={item}
          cut={cut}
          actorColor={charColor[item.resolved.speakers[0]]}
          castList={castList}
          characterAliases={cut.characterAliases}
          speechReassignedTo={cut.speechReassignments?.[item.id] ?? null}
          onRestore={onRestoreSpeech ? () => onRestoreSpeech(item.id) : undefined}
        />
      );
    }
    const insertedSD = cut.insertedSDs?.[item.id];
    const { status, unit } = item.resolved;
    return insertedSD ? (
      <InsertedSDBlock key={item.id} sd={insertedSD} status={status} castList={castList} characterAliases={cut.characterAliases} />
    ) : (
      <StageDirectionBlock
        key={item.id}
        stage={unit}
        status={status}
        cut={cut}
        castList={castList}
        onCut={onCutUnit ? () => onCutUnit(item.id) : undefined}
        onRestore={onRestoreUnits && cut.cutMap[item.id] === "cut" ? () => onRestoreUnits([item.id]) : undefined}
      />
    );
  });
}

function isCut(item: ScriptItem): boolean {
  return item.type !== "divider" && item.resolved.status === "cut";
}

function involves(item: ScriptItem, characterIds: Set<string>): boolean {
  if (item.type === "divider") return false;
  const present = item.type === "speech" ? item.resolved.speakers : item.resolved.characters;
  return present.some((id) => characterIds.has(id));
}

export default function DiffView({
  play, orderedGroups, leftCut, rightCut, assignments, actors, filteredCharacterIds, focusedSceneId,
  onCutUnit, onRestoreUnits, onRestoreSpeech,
  cuts, activeCutId, diffLeftId, diffRightId, onSetDiffLeft, onSetDiffRight,
}: Props) {
  const right = rightCut ?? ORIGINAL_TEXT;
  const rowsByScene = useMemo(() => new Map(play.acts.flatMap((act) => act.scenes.map((scene) => [
    scene.id,
    pairViews(buildSceneView(scene, leftCut, play.castList), buildSceneView(scene, right, play.castList)),
  ]))), [play, leftCut, right]);

  const charColor: Record<string, string> = {};
  for (const a of assignments) {
    const actor = actors.find((ac) => ac.id === a.actorId);
    if (actor) charColor[a.characterId] = actor.color;
  }
  const filter = filteredCharacterIds?.size ? filteredCharacterIds : null;
  const shared = { castList: play.castList, charColor };

  const selectCls = "text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 rounded px-1.5 py-0.5 focus:outline-none focus:ring-1 focus:ring-amber-400 max-w-[180px] truncate";
  const effectiveLeftId = diffLeftId ?? activeCutId;
  const sameCut = effectiveLeftId === diffRightId;

  return (
    <div className="px-4 py-6">
      {/* Column header strip — shows cut pickers when multiple cuts exist */}
      <div className="flex items-stretch mb-4 gap-0">
        <div className="flex-1 min-w-0 flex items-center gap-2 px-1 text-xs font-medium text-stone-400 dark:text-stone-400">
          <span className="shrink-0">Left:</span>
          {cuts && cuts.length > 1 && onSetDiffLeft ? (
            <select
              value={effectiveLeftId ?? ""}
              onChange={(e) => onSetDiffLeft(e.target.value || null)}
              className={selectCls}
            >
              {cuts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}{c.id === activeCutId ? " ●" : ""}
                </option>
              ))}
            </select>
          ) : (
            <span>{cuts?.find((c) => c.id === effectiveLeftId)?.name ?? "Active cut"}</span>
          )}
        </div>
        <div className="w-px bg-stone-100 dark:bg-stone-800 shrink-0" />
        <div className="flex-1 min-w-0 flex items-center gap-2 px-1 text-xs font-medium text-stone-400 dark:text-stone-400">
          <span className="shrink-0">Right:</span>
          {cuts && onSetDiffRight ? (
            <select
              value={diffRightId ?? ""}
              onChange={(e) => onSetDiffRight(e.target.value || null)}
              className={selectCls}
            >
              <option value="">Original text</option>
              {cuts.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          ) : (
            <span>Original</span>
          )}
        </div>
      </div>

      {sameCut && (
        <div className="mb-4 text-xs text-stone-400 dark:text-stone-500 italic px-1">
          Both columns showing the same cut.
        </div>
      )}

      {orderedGroups.map((group) => {
        const scenes = group.scenes
          .filter((s) => !focusedSceneId || s.id === focusedSceneId)
          .map((scene) => ({
            scene,
            rows: rowsByScene.get(scene.id)!.filter((row) => !filter || [...row.left, ...row.right].some((item) => involves(item, filter))),
          }))
          .filter(({ rows }) => rows.length > 0);
        if (scenes.length === 0) return null;

        return (
          <div key={`${group.act.id}-${scenes[0].scene.id}`} className="mb-8">
            <div className="mb-3">
              <span className="text-xs font-semibold uppercase tracking-widest text-stone-400 dark:text-stone-400">
                {group.act.title}
              </span>
            </div>

            {scenes.map(({ scene, rows }) => (
              <div key={scene.id} id={`scene-${scene.id}`} className="mb-6">
                <div className="font-semibold text-sm text-stone-600 dark:text-stone-300 mb-1 pb-1.5 border-b border-stone-200 dark:border-stone-700">
                  {scene.title}
                </div>
                {/* Each unit of the play is one row, so the two columns stay level */}
                <div className="border border-stone-100 dark:border-stone-800 rounded-lg overflow-hidden divide-y divide-stone-50 dark:divide-stone-900">
                  {rows.map((row) => {
                    const leftIsCut = row.left.length > 0 && row.left.every(isCut);
                    const rightIsCut = row.right.length > 0 && row.right.every(isCut);
                    return (
                      <div key={row.key} className={`flex items-stretch ${leftIsCut ? "bg-red-50/30 dark:bg-red-950/20" : ""}`}>
                        <div className={`flex-1 min-w-0 border-l-2 ${
                          !row.isChanged ? "border-transparent"
                          : leftIsCut || row.left.length === 0 ? "border-red-300"
                          : row.right.length === 0 ? "border-green-300"
                          : "border-amber-300"
                        }`}>
                          <Column items={row.left} cut={leftCut} {...shared}
                            onCutUnit={onCutUnit} onRestoreUnits={onRestoreUnits} onRestoreSpeech={onRestoreSpeech} />
                        </div>
                        <div className="w-px bg-stone-100 dark:bg-stone-800 shrink-0" />
                        <ViewModeProvider forceValue="standard">
                          <div className={`flex-1 min-w-0 bg-stone-50/50 dark:bg-stone-900/50 ${
                            rightIsCut ? "bg-red-50/30 dark:bg-red-950/20" : row.isChanged ? "" : "opacity-50"
                          }`}>
                            <Column items={row.right} cut={right} {...shared} />
                          </div>
                        </ViewModeProvider>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
