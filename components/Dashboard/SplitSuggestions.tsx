"use client";

import { useState } from "react";
import type { SubScene } from "@/lib/cuts/rehearsalBlocks";
import { PART_LABELS } from "@/lib/cuts/SceneSubdivisionUtils";
import { countOf } from "@/lib/ui/textUtils";

interface Props {
  /** The parts that the entrances would divide the scene into */
  parts: SubScene[];
  onSplit: (afterUnitId: string) => void;
}

/** The places where a scene could be divided. Shows nothing when there are none. */
export default function SplitSuggestions({ parts, onSplit }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  if (parts.length < 2) return null;

  return (
    <div className="ml-4 mt-1 mb-2">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1 text-xs text-muted hover:text-stone-800 dark:hover:text-stone-200"
      >
        <span>⊕</span>
        <span>{countOf(parts.length - 1, "place")} to divide this scene</span>
        <span className="text-muted">[{isOpen ? "Hide" : "Show"}]</span>
      </button>
      {isOpen && (
        <div className="mt-1 space-y-1 border-l-2 border-stone-200 dark:border-stone-700 pl-3">
          {parts.slice(0, -1).map((part, i) => (
            <div key={part.id} className="flex items-center justify-between text-xs text-muted">
              <span>
                {PART_LABELS[i]}→{PART_LABELS[i + 1]}:{" "}
                {countOf(part.charSet.size, "character")} · ~{Math.round(part.minutes)}m
              </span>
              <button
                onClick={() => onSplit(part.splitAfterUnitId!)}
                className="ml-2 px-2 py-0.5 text-xs bg-amber-100 dark:bg-amber-900/40 border border-amber-300 dark:border-amber-700 rounded hover:bg-amber-200 dark:hover:bg-amber-900/70 transition-colors"
              >
                Apply split here
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
