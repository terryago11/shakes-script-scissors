"use client";

import React, { useState } from "react";
import type { Act, Play, Scene } from "@/types/play";
import type { LineCounts } from "@/types/cut";
import type { StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import type { Actor, Cut } from "@/types/project";
import type { ActorSceneTotals, SongDanceItem } from "./SceneDashboard";
import type { SubScene } from "@/lib/cuts/rehearsalBlocks";
import type { EffectiveSceneEntry } from "@/lib/cuts/SceneSubdivisionUtils";
import { PART_LABELS } from "@/lib/cuts/SceneSubdivisionUtils";
import NoteEditor from "./NoteEditor";
import PauseRow from "./PauseRow";
import SplitDialog from "./SplitDialog";
import { actorText } from "@/lib/ui/actorText";
import { formatAddedMinutes, formatMinutesSeconds } from "@/lib/ui/formatMinutes";
import { countOf } from "@/lib/ui/textUtils";
import { UNCERTAIN_TIME } from "@/components/MissingDirections";

interface Props {
  effectiveSceneOrder: string[];
  sceneById: Map<string, Scene>;
  sceneActMap: Map<string, Act>;
  actors: Actor[];
  actorSceneMatrix: Map<string, Map<string, ActorSceneTotals>>;
  lineCounts: LineCounts;
  stageTime: StageTimeResult;
  pauses?: Record<string, { name: string; minutes: number }>;
  onSetPause: (afterSceneId: string, name: string, minutes: number) => void;
  onRemovePause: (afterSceneId: string) => void;
  onSetSceneOrder?: (newOrder: string[]) => void;
  metric: "lines" | "words" | "time";
  /** Song/dance items (speeches + SDs) in each scene, for duration editing */
  sceneSongDanceSDs?: Map<string, SongDanceItem[]>;
  /** Current extra durations keyed by SD id */
  stageDurations?: Record<string, number>;
  onSetStageDuration?: (stageId: string, minutes: number) => void;
  onClearStageDuration?: (stageId: string) => void;
  /** Production notes per act, keyed by act ID */
  actDescriptions?: Record<string, string>;
  /** Production notes per scene, keyed by scene ID */
  sceneDescriptions?: Record<string, string>;
  onSetActDescription?: (actId: string, description: string | null) => void;
  onSetSceneDescription?: (sceneId: string, description: string | null) => void;
  /** Scene subdivision support */
  activeCut?: Cut;
  play?: Play;
  onAddSceneSplit?: (realSceneId: string, afterUnitId: string) => void;
  onRemoveSceneSplit?: (realSceneId: string, splitId: string) => void;
  /** Expanded column entries — includes virtual sub-scene IDs when scenes are subdivided */
  columnEntries?: EffectiveSceneEntry[];
  /** Naturally detected subdivisions for scenes not yet manually split */
  detectedSubdivisions?: Map<string, SubScene[]>;
}

export default function SceneList({
  effectiveSceneOrder,
  sceneById,
  sceneActMap,
  actors,
  actorSceneMatrix,
  lineCounts,
  stageTime,
  pauses,
  onSetPause,
  onRemovePause,
  onSetSceneOrder,
  metric,
  sceneSongDanceSDs,
  stageDurations,
  onSetStageDuration,
  onClearStageDuration,
  actDescriptions,
  sceneDescriptions,
  onSetActDescription,
  onSetSceneDescription,
  activeCut,
  play,
  onAddSceneSplit,
  onRemoveSceneSplit,
  columnEntries,
  detectedSubdivisions,
}: Props) {
  const [dropTarget, setDropTarget] = useState<{ sceneId: string; isAfter: boolean } | null>(null);
  const [editingDuration, setEditingDuration] = useState<string | null>(null); // SD id being edited
  const [durationInput, setDurationInput] = useState("");
  // The scene being divided in the dialog
  const [splitSceneId, setSplitSceneId] = useState<string | null>(null);
  // Which scene suggestion disclosures are expanded
  const [expandedSuggestions, setExpandedSuggestions] = useState<Set<string>>(new Set());
  function toggleSuggestion(sceneId: string) {
    setExpandedSuggestions((prev) => {
      const next = new Set(prev);
      next.has(sceneId) ? next.delete(sceneId) : next.add(sceneId);
      return next;
    });
  }

  // Build a map of realSceneId → sub-scene entries (only for subdivided scenes)
  const subScenesByRealId = new Map<string, EffectiveSceneEntry[]>();
  if (columnEntries && activeCut) {
    for (const entry of columnEntries) {
      if (entry.partCount > 1) {
        const arr = subScenesByRealId.get(entry.realSceneId) ?? [];
        arr.push(entry);
        subScenesByRealId.set(entry.realSceneId, arr);
      }
    }
  }

  /** What a scene, or part of one, is measured by: lines, words or running time */
  function measure(sceneId: string): { original: number; afterCut: number } {
    if (metric === "time") {
      const time = stageTime.byScene[sceneId];
      return { original: time?.originalMinutes ?? 0, afterCut: time?.minutes ?? 0 };
    }
    return lineCounts.byScene[sceneId]?.[metric] ?? { original: 0, afterCut: 0 };
  }

  function handleDragStart(e: React.DragEvent, sceneId: string) {
    e.dataTransfer.setData("text/plain", sceneId);
    e.dataTransfer.effectAllowed = "move";
  }

  function handleDragOver(e: React.DragEvent, sceneId: string) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDropTarget({ sceneId, isAfter: isOnLowerHalf(e) });
  }

  /** The lower half of a row means after it, so a scene can also be dropped at the very end */
  function isOnLowerHalf(e: React.DragEvent): boolean {
    const { top, height } = e.currentTarget.getBoundingClientRect();
    return e.clientY > top + height / 2;
  }

  function handleDragLeave() {
    setDropTarget(null);
  }

  function handleDrop(e: React.DragEvent, targetSceneId: string) {
    e.preventDefault();
    setDropTarget(null);
    if (!onSetSceneOrder) return;
    const draggedId = e.dataTransfer.getData("text/plain");
    if (!effectiveSceneOrder.includes(draggedId) || draggedId === targetSceneId) return;
    const newOrder = effectiveSceneOrder.filter((id) => id !== draggedId);
    newOrder.splice(newOrder.indexOf(targetSceneId) + (isOnLowerHalf(e) ? 1 : 0), 0, draggedId);
    if (newOrder.some((id, i) => id !== effectiveSceneOrder[i])) onSetSceneOrder(newOrder);
  }

  function handleDragEnd() {
    setDropTarget(null);
  }

  function startEditDuration(sdId: string) {
    const current = stageDurations?.[sdId];
    setDurationInput(current != null ? String(current) : "");
    setEditingDuration(sdId);
  }

  function commitDuration(sdId: string) {
    const mins = parseFloat(durationInput);
    if (!isNaN(mins) && mins > 0) {
      onSetStageDuration?.(sdId, mins);
    } else {
      onClearStageDuration?.(sdId);
    }
    setEditingDuration(null);
    setDurationInput("");
  }

  function handleDurationKey(e: React.KeyboardEvent, sdId: string) {
    if (e.key === "Enter") commitDuration(sdId);
    if (e.key === "Escape") { setEditingDuration(null); setDurationInput(""); }
  }

  const canReorder = !!onSetSceneOrder;

  return (
    <div className="space-y-0">
      {splitSceneId && play && activeCut && (
        <SplitDialog
          play={play}
          scene={sceneById.get(splitSceneId)!}
          cut={activeCut}
          onSplit={(afterUnitId) => onAddSceneSplit?.(splitSceneId, afterUnitId)}
          onClose={() => setSplitSceneId(null)}
        />
      )}

      {canReorder && (
        <p className="text-xs text-muted mb-3 flex items-center gap-1">
          <span>⠿</span> Drag scenes to reorder · click split icon to subdivide scene · add notes as needed · add a pause after any scene or part
        </p>
      )}
      {(() => {
        let lastActId: string | null = null;
        return effectiveSceneOrder.map((sceneId, idx) => {
        const scene = sceneById.get(sceneId);
        const act = sceneActMap.get(sceneId);
        if (!scene || !act) return null;

        // Render act header row when act changes
        const actChanged = act.id !== lastActId;
        lastActId = act.id;

        const { original, afterCut } = measure(sceneId);

        const pctKept = original > 0 ? (afterCut / original) * 100 : 100;
        const hasCuts = afterCut < original - (metric === "time" ? 0.01 : 0.5);

        const pauseKey = `after:${sceneId}`;
        const pause = pauses?.[pauseKey];

        const actorPresence = actors.flatMap((actor) => {
          const cell = actorSceneMatrix.get(actor.id)?.get(sceneId);
          return cell ? [{ actor, cell }] : [];
        });

        const isDragOver = dropTarget?.sceneId === sceneId;

        return (
          <React.Fragment key={sceneId}>
            {actChanged && onSetActDescription && (
              <div className="pt-3 pb-1 group/note">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-widest text-muted">
                    {act.title}
                  </span>
                  <NoteEditor
                    note={actDescriptions?.[act.id]}
                    placeholder="Add act note…"
                    onSave={(note) => onSetActDescription(act.id, note)}
                  />
                </div>
              </div>
            )}
          <div>
            <div
              className={`relative py-3 border-b border-stone-100 dark:border-stone-800 transition-colors group group/note ${
                canReorder ? "cursor-grab" : ""
              } ${isDragOver ? "bg-amber-50 dark:bg-amber-950/30" : "hover:bg-stone-50/60 dark:hover:bg-stone-800/40"}`}
              draggable={canReorder}
              onDragStart={canReorder ? (e) => handleDragStart(e, sceneId) : undefined}
              onDragOver={canReorder ? (e) => handleDragOver(e, sceneId) : undefined}
              onDragLeave={canReorder ? handleDragLeave : undefined}
              onDrop={canReorder ? (e) => handleDrop(e, sceneId) : undefined}
              onDragEnd={canReorder ? handleDragEnd : undefined}
            >
              {/* Drop indicator */}
              {isDragOver && (
                <div className={`pointer-events-none absolute left-0 right-0 h-0.5 bg-amber-400 rounded-full ${dropTarget.isAfter ? "-bottom-0.5" : "-top-0.5"}`} />
              )}

              {/* Act label + scene title + drag handle */}
              <div className="flex items-baseline gap-2 mb-1.5">
                {canReorder && (
                  <span className="opacity-0 group-hover:opacity-100 text-muted text-xs select-none shrink-0 transition-opacity cursor-grab">
                    ⠿
                  </span>
                )}
                <span className="text-xs text-muted shrink-0">{act.title}</span>
                <span className="text-sm font-medium text-stone-700 dark:text-stone-200 truncate">{scene.title}</span>
                {/* Split button — shown when splitting is available and max 3 parts not reached */}
                {onAddSceneSplit && activeCut && (subScenesByRealId.get(sceneId)?.length ?? 1) < 3 && (
                  <button
                    onClick={(e) => { e.stopPropagation(); setSplitSceneId(sceneId); }}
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
                <span className="ml-auto text-xs tabular-nums text-muted shrink-0">
                  {metric === "time"
                    ? formatMinutesSeconds(afterCut)
                    : afterCut.toLocaleString()}
                  {hasCuts && (
                    <span className="text-muted ml-1">
                      / {metric === "time" ? formatMinutesSeconds(original) : original.toLocaleString()}
                    </span>
                  )}
                </span>
              </div>

              {/* Cut bar */}
              <div className="h-1.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden mb-2">
                <div
                  className={`h-full rounded-full transition-all ${hasCuts ? "bg-amber-400" : "bg-stone-300"}`}
                  style={{ width: `${Math.min(100, pctKept)}%` }}
                />
              </div>

              {onSetSceneDescription && (
                <div className="mb-1.5">
                  <NoteEditor
                    note={sceneDescriptions?.[sceneId]}
                    placeholder="Add a production note…"
                    onSave={(note) => onSetSceneDescription(sceneId, note)}
                  />
                </div>
              )}

              {/* Song / dance sub-rows (speech songs + song/dance SDs) */}
              {sceneSongDanceSDs?.get(sceneId)?.map((item) => {
                const isBoth = item.isSong && item.isDance;
                const colorClass = item.isSong
                  ? "text-violet-600 dark:text-violet-400"
                  : "text-cyan-700 dark:text-cyan-400";
                const borderColor = isBoth
                  ? "border-violet-200 dark:border-violet-800"
                  : item.isSong ? "border-violet-200 dark:border-violet-800" : "border-cyan-200 dark:border-cyan-800";
                const bgColor = isBoth ? "" : item.isSong ? "bg-violet-50 dark:bg-violet-950/30" : "bg-cyan-50 dark:bg-cyan-950/30";
                // Diagonal stripe for song+dance: violet→cyan at 135°
                const bgStyle = isBoth
                  ? { background: "repeating-linear-gradient(135deg, color-mix(in srgb, #7c3aed 12%, transparent) 0px, color-mix(in srgb, #7c3aed 12%, transparent) 4px, color-mix(in srgb, #0891b2 12%, transparent) 4px, color-mix(in srgb, #0891b2 12%, transparent) 8px)" }
                  : undefined;
                const focusRing = item.isSong ? "focus:ring-violet-400" : "focus:ring-cyan-400";
                const current = stageDurations?.[item.id];
                const isEditing = editingDuration === item.id;
                const canEdit = !!onSetStageDuration;

                return (
                  <div key={item.id} className={`mt-1.5 flex items-center gap-2 text-xs rounded px-2 py-1 ${bgColor} border ${borderColor}`} style={bgStyle}>
                    {isBoth ? (
                      <span className="shrink-0">
                        <span className="text-violet-600 dark:text-violet-400">♪</span><span className="text-cyan-700 dark:text-cyan-400">⊛</span>
                      </span>
                    ) : (
                      <span className={`shrink-0 ${colorClass}`}>{item.isSong ? "♪" : "⊛"}</span>
                    )}
                    <span className={`flex-1 italic truncate ${colorClass}`} title={item.label}>{item.label}</span>
                    {canEdit && (
                      isEditing ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={durationInput}
                            onChange={(e) => setDurationInput(e.target.value)}
                            onBlur={() => commitDuration(item.id)}
                            onKeyDown={(e) => handleDurationKey(e, item.id)}
                            autoFocus
                            className={`w-14 text-xs px-1 py-0.5 rounded border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 focus:outline-none focus:ring-1 ${focusRing}`}
                            placeholder="0"
                          />
                          <span className="text-muted">min</span>
                        </div>
                      ) : current ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => startEditDuration(item.id)}
                            className="text-xs px-1.5 py-0.5 rounded border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
                            title="Edit duration"
                          >
                            {formatAddedMinutes(current)}
                          </button>
                          <button
                            onClick={() => onClearStageDuration?.(item.id)}
                            className="text-muted hover:text-stone-800 dark:hover:text-stone-200 transition-colors"
                            title="Remove duration"
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => startEditDuration(item.id)}
                          className="shrink-0 text-xs text-muted hover:text-amber-700 dark:hover:text-amber-400 transition-colors"
                          title={`Add extra time for this ${item.isSong && item.isDance ? "song & dance" : item.isSong ? "song" : "dance"}`}
                        >
                          + time
                        </button>
                      )
                    )}
                    {!canEdit && current && (
                      <span className="text-xs text-amber-700 dark:text-amber-400 shrink-0">{formatAddedMinutes(current)}</span>
                    )}
                  </div>
                );
              })}

              {/* Actor presence strip */}
              {actorPresence.length > 0 && (
                <div className="flex gap-1 flex-wrap">
                  {actorPresence.map(({ actor, cell }) => (
                    <div
                      key={actor.id}
                      className="flex items-center gap-1 text-xs px-1.5 py-0.5 rounded-full border"
                      style={{
                        borderColor: actor.color + "60",
                        backgroundColor: actor.color + "18",
                      }}
                      title={`${actor.name}: ${formatMinutesSeconds(cell.minutes)} on stage${cell.isUncertain ? `, ${UNCERTAIN_TIME}` : ""}`}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: actor.color }}
                      />
                      <span className="text-actor" style={actorText(actor.color)}>
                        {actor.name}{cell.isUncertain && " ⚠"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Sub-scene rows — rendered when this scene has been subdivided */}
            {subScenesByRealId.has(sceneId) && subScenesByRealId.get(sceneId)!.map((entry) => {
              const { original: subOrig, afterCut: subAfterCut } = measure(entry.id);
              const subHasCuts = subAfterCut < subOrig - (metric === "time" ? 0.01 : 0.5);
              const isLastPart = entry.partIndex === entry.partCount - 1;

              return (
                <React.Fragment key={entry.id}>
                  <div className="ml-4 pl-3 border-l-2 border-amber-200 dark:border-amber-800 py-2 border-b border-stone-100 dark:border-stone-800 group/subsc">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/40 px-1.5 py-0.5 rounded shrink-0">
                        {entry.label}
                      </span>
                      <span className="text-xs text-muted truncate">{entry.title}</span>
                      {/* Remove split button (visible on hover, only for parts B and C) */}
                      {entry.splitId && onRemoveSceneSplit && (
                        <button
                          onClick={() => onRemoveSceneSplit(sceneId, entry.splitId!)}
                          title={`Remove split before Part ${entry.label}`}
                          className="opacity-0 group-hover/subsc:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 text-xs text-muted hover:text-red-600 dark:hover:text-red-400 transition-opacity shrink-0"
                        >
                          ×
                        </button>
                      )}
                      <span className="ml-auto text-xs tabular-nums text-muted shrink-0">
                        {metric === "time" ? formatMinutesSeconds(subAfterCut) : subAfterCut.toLocaleString()}
                        {subHasCuts && (
                          <span className="text-muted ml-1">
                            / {metric === "time" ? formatMinutesSeconds(subOrig) : subOrig.toLocaleString()}
                          </span>
                        )}
                      </span>
                    </div>
                  </div>
                  {/* Pause slot between sub-scenes (not after the last sub-scene — that uses the parent's pause slot) */}
                  {!isLastPart && (
                    <PauseRow
                      afterSceneId={entry.pauseAfter}
                      pause={entry.pause}
                      onSet={onSetPause}
                      onRemove={onRemovePause}
                    />
                  )}
                </React.Fragment>
              );
            })}

            {/* Suggested splits — shown for scenes with no existing splits + detected natural subdivisions */}
            {!subScenesByRealId.has(sceneId) && detectedSubdivisions?.has(sceneId) && (() => {
              const subs = detectedSubdivisions.get(sceneId)!;
              const isExpanded = expandedSuggestions.has(sceneId);
              return (
                <div className="ml-4 mt-1 mb-2">
                  <button
                    onClick={() => toggleSuggestion(sceneId)}
                    className="flex items-center gap-1 text-xs text-muted hover:text-stone-800 dark:hover:text-stone-200"
                  >
                    <span>⊕</span>
                    <span>{countOf(subs.length - 1, "place")} to divide this scene</span>
                    <span className="text-muted">[{isExpanded ? "Hide" : "Show"}]</span>
                  </button>
                  {isExpanded && (
                    <div className="mt-1 space-y-1 border-l-2 border-stone-200 dark:border-stone-700 pl-3">
                      {subs.slice(0, -1).map((sub, i) => (
                        <div key={sub.id} className="flex items-center justify-between text-xs text-muted">
                          <span>
                            {PART_LABELS[i]}→{PART_LABELS[i + 1]}:{" "}
                            {countOf(sub.charSet.size, "character")} · ~{Math.round(sub.minutes)}m
                          </span>
                          {sub.splitAfterUnitId && onAddSceneSplit && (
                            <button
                              onClick={() => onAddSceneSplit(sceneId, sub.splitAfterUnitId!)}
                              className="ml-2 px-2 py-0.5 text-xs bg-amber-100 dark:bg-amber-900/40 border border-amber-300 dark:border-amber-700 rounded hover:bg-amber-200 dark:hover:bg-amber-900/70 transition-colors"
                            >
                              Apply split here
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            <PauseRow
              afterSceneId={sceneId}
              pause={pause}
              onSet={onSetPause}
              onRemove={onRemovePause}
            />

            {/* Spacer between items (except last) */}
            {idx < effectiveSceneOrder.length - 1 && pause && (
              <div className="h-1" />
            )}
          </div>
          </React.Fragment>
        );
      });
      })()}
    </div>
  );
}
