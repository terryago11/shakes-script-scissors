"use client";

import { useState } from "react";
import { useProject } from "@/lib/project/ProjectStore";

interface Pause {
  name: string;
  minutes: number;
}

interface Props {
  /** The scene or part before it, as `pauseAfter` has it */
  afterSceneId: string;
  pause?: Pause;
}

/** The pause after a scene or part of one, changed in place, or a button to add it. */
export default function PauseRow({ afterSceneId, pause }: Props) {
  const { dispatch } = useProject();
  /** The pause as typed so far, while people change it */
  const [typed, setTyped] = useState<Pause | null>(null);

  function save({ name, minutes }: Pause) {
    dispatch({ type: "SET_PAUSE", afterSceneId, name: name.trim() || "Intermission", minutes: Math.max(0, minutes) });
    setTyped(null);
  }

  if (typed) {
    const handleKey = (e: React.KeyboardEvent) => {
      if (e.key === "Enter") save(typed);
      if (e.key === "Escape") setTyped(null);
    };
    return (
      <div className="my-2 flex flex-wrap items-center gap-2 px-3 py-2 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40">
        <span className="text-amber-700 dark:text-amber-400 text-xs shrink-0">⏸</span>
        <input
          type="text"
          value={typed.name}
          onChange={(e) => setTyped({ ...typed, name: e.target.value })}
          onKeyDown={handleKey}
          className="flex-1 min-w-32 text-sm border border-amber-200 dark:border-amber-800 rounded px-2 py-0.5 bg-white dark:bg-stone-900 focus:outline-none focus:ring-1 focus:ring-amber-400 text-stone-700 dark:text-stone-200"
          placeholder="Pause name"
          autoFocus
          onFocus={(e) => e.target.select()}
        />
        <input
          type="number"
          value={typed.minutes}
          onChange={(e) => setTyped({ ...typed, minutes: Number(e.target.value) })}
          onKeyDown={handleKey}
          min={0}
          step={1}
          className="w-16 text-sm border border-amber-200 dark:border-amber-800 rounded px-2 py-0.5 bg-white dark:bg-stone-900 focus:outline-none focus:ring-1 focus:ring-amber-400 text-stone-700 dark:text-stone-200 tabular-nums"
        />
        <span className="text-xs text-amber-700 dark:text-amber-400 shrink-0">min</span>
        <div className="flex gap-2 ml-auto">
          <button
            onClick={() => save(typed)}
            className="text-xs px-2 py-0.5 bg-amber-500 text-stone-950 rounded hover:bg-amber-400 transition-colors"
          >
            Save
          </button>
          <button
            onClick={() => setTyped(null)}
            className="text-xs px-2 py-0.5 border border-stone-200 dark:border-stone-700 rounded text-muted hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (pause) {
    return (
      <div className="my-2 flex items-center gap-2 px-3 py-1.5 rounded border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40">
        <span className="text-amber-700 dark:text-amber-400 text-xs shrink-0">⏸</span>
        <span className="text-sm font-medium text-amber-800 dark:text-amber-300 flex-1">{pause.name}</span>
        <span className="text-xs text-amber-700 dark:text-amber-400 tabular-nums shrink-0">{pause.minutes} min</span>
        <button
          onClick={() => setTyped(pause)}
          className="text-xs text-muted hover:text-stone-800 dark:hover:text-stone-200 transition-colors shrink-0 ml-1"
          title="Edit pause"
        >
          ✎
        </button>
        <button
          onClick={() => dispatch({ type: "REMOVE_PAUSE", afterSceneId })}
          className="text-xs text-muted hover:text-red-600 dark:hover:text-red-400 transition-colors shrink-0"
          title="Remove pause"
        >
          ✕
        </button>
      </div>
    );
  }

  return (
    <div className="my-1 flex justify-center">
      <button
        onClick={() => setTyped({ name: "Intermission", minutes: 15 })}
        className="text-xs text-muted hover:text-amber-700 dark:hover:text-amber-400 transition-colors px-3 py-1 rounded border border-dashed border-stone-200 dark:border-stone-700 hover:border-amber-300 dark:hover:border-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/40"
        title="Add intermission / pause after this scene"
      >
        + Add pause
      </button>
    </div>
  );
}
