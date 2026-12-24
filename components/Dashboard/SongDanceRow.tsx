"use client";

import { useState } from "react";
import { useProject } from "@/lib/project/ProjectStore";
import { formatAddedMinutes } from "@/lib/ui/formatMinutes";
import type { SongDanceItem } from "./SceneDashboard";

// Diagonal violet and cyan stripes, for a song that is danced to
const STRIPES = "repeating-linear-gradient(135deg, color-mix(in srgb, #7c3aed 12%, transparent) 0px, color-mix(in srgb, #7c3aed 12%, transparent) 4px, color-mix(in srgb, #0891b2 12%, transparent) 4px, color-mix(in srgb, #0891b2 12%, transparent) 8px)";

/** A song or dance of a scene. `minutes` are those the director added for it, and can be changed in place. */
export default function SongDanceRow({ item, minutes }: { item: SongDanceItem; minutes?: number }) {
  const { dispatch } = useProject();
  const [typed, setTyped] = useState<string | null>(null);

  function save() {
    const typedMinutes = parseFloat(typed!);
    if (typedMinutes > 0) dispatch({ type: "SET_STAGE_DURATION", stageId: item.id, minutes: typedMinutes });
    else remove();
    setTyped(null);
  }

  function remove() {
    dispatch({ type: "CLEAR_STAGE_DURATION", stageId: item.id });
  }

  const isBoth = item.isSong && item.isDance;
  const kind = isBoth ? "song & dance" : item.isSong ? "song" : "dance";
  const textColor = item.isSong ? "text-violet-600 dark:text-violet-400" : "text-cyan-700 dark:text-cyan-400";
  const borderColor = item.isSong ? "border-violet-200 dark:border-violet-800" : "border-cyan-200 dark:border-cyan-800";
  const background = isBoth ? "" : item.isSong ? "bg-violet-50 dark:bg-violet-950/30" : "bg-cyan-50 dark:bg-cyan-950/30";

  return (
    <div
      className={`mt-1.5 flex items-center gap-2 text-xs rounded px-2 py-1 ${background} border ${borderColor}`}
      style={isBoth ? { background: STRIPES } : undefined}
    >
      {isBoth ? (
        <span className="shrink-0">
          <span className="text-violet-600 dark:text-violet-400">♪</span><span className="text-cyan-700 dark:text-cyan-400">⊛</span>
        </span>
      ) : (
        <span className={`shrink-0 ${textColor}`}>{item.isSong ? "♪" : "⊛"}</span>
      )}
      <span className={`flex-1 italic truncate ${textColor}`} title={item.label}>{item.label}</span>
      {typed !== null ? (
        <div className="flex items-center gap-1 shrink-0">
          <input
            type="number"
            min="0"
            step="0.5"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") setTyped(null);
            }}
            autoFocus
            className={`w-14 text-xs px-1 py-0.5 rounded border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 focus:outline-none focus:ring-1 ${item.isSong ? "focus:ring-violet-400" : "focus:ring-cyan-400"}`}
            placeholder="0"
          />
          <span className="text-muted">min</span>
        </div>
      ) : minutes ? (
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setTyped(String(minutes))}
            className="text-xs px-1.5 py-0.5 rounded border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
            title="Edit duration"
          >
            {formatAddedMinutes(minutes)}
          </button>
          <button
            onClick={remove}
            className="text-muted hover:text-stone-800 dark:hover:text-stone-200 transition-colors"
            title="Remove duration"
          >
            ×
          </button>
        </div>
      ) : (
        <button
          onClick={() => setTyped("")}
          className="shrink-0 text-xs text-muted hover:text-amber-700 dark:hover:text-amber-400 transition-colors"
          title={`Add extra time for this ${kind}`}
        >
          + time
        </button>
      )}
    </div>
  );
}
