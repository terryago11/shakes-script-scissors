"use client";

import { useState } from "react";
import type { Play, Scene } from "@/types/play";
import type { Cut } from "@/types/project";
import Dialog from "@/components/Dialog";
import { addSceneSplit, findUnitAtLine, getSplitUnitIds, PART_LABELS } from "@/lib/cuts/SceneSubdivisionUtils";
import { buildSceneView } from "@/lib/cuts/scriptView";

interface SplitPreview {
  afterUnitId: string;
  linesBefore: Array<{ speaker: string; text: string }>;
  linesAfter: Array<{ speaker: string; text: string }>;
  totalLines: number;
  /** Index of the part that would begin here: 1 for Part B */
  partIndex: number;
}

/** What a split after this line would do, or why it cannot be made. Null while nothing is typed. */
function previewSplit(play: Play, scene: Scene, cut: Cut, typed: string): SplitPreview | string | null {
  if (!typed) return null;
  const lineNumber = Number(typed);
  if (!Number.isInteger(lineNumber) || lineNumber < 1) return "Enter a valid line number";

  const view = buildSceneView(scene, cut, play.castList);
  const speeches = view.filter((item) => item.type === "speech");
  const totalLines = Math.max(0, ...speeches.flatMap((s) => s.lines.map((l) => l.originalNumber ?? 0)));
  const afterUnitId = findUnitAtLine(view, lineNumber);
  if (!afterUnitId) return `Line must be between 1 and ${totalLines}`;

  const boundary = speeches.findIndex((s) => s.id === afterUnitId);
  if (boundary === speeches.length - 1) return "That is the last speech, so no part could follow it";

  const sceneUnits = view.flatMap((item) => (item.type === "divider" ? [] : [item.resolved.unit]));
  const divided = addSceneSplit(cut, scene.id, sceneUnits, { id: "", afterUnitId });
  if (divided === cut) return "The scene is already divided there";

  // Up to two speeches on either side
  const firstLine = (s: (typeof speeches)[number]) => ({ speaker: s.speaker, text: s.lines[0]?.line.text ?? "" });
  return {
    afterUnitId,
    linesBefore: speeches.slice(Math.max(0, boundary - 1), boundary + 1).map(firstLine),
    linesAfter: speeches.slice(boundary + 1, boundary + 3).map(firstLine),
    totalLines,
    partIndex: getSplitUnitIds(scene, divided, play.castList).indexOf(afterUnitId) + 1,
  };
}

function PreviewLines({ lines }: { lines: SplitPreview["linesBefore"] }) {
  return lines.map((line, i) => (
    <p key={i} className="text-muted truncate">
      <span className="font-medium text-stone-600 dark:text-stone-300">{line.speaker}:</span> {line.text}
    </p>
  ));
}

interface Props {
  play: Play;
  scene: Scene;
  cut: Cut;
  onSplit: (afterUnitId: string) => void;
  onClose: () => void;
}

/** Asks after which line to divide a scene, and shows what that would do. */
export default function SplitDialog({ play, scene, cut, onSplit, onClose }: Props) {
  const [typed, setTyped] = useState("");
  // Worked out while rendering, so that "Split here" always goes by the number in the field
  const result = previewSplit(play, scene, cut, typed);
  const preview = typeof result === "string" ? null : result;

  // Without a preview the button is disabled, and then Enter does nothing either
  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSplit(preview!.afterUnitId);
    onClose();
  }

  return (
    <Dialog label={`Split ${scene.title}`} onClose={onClose} className="max-w-sm">
      <form onSubmit={handleSubmit} className="p-5">
        <h3 className="text-sm font-semibold text-stone-800 dark:text-stone-100 mb-1">
          Split &ldquo;{scene.title}&rdquo;
        </h3>
        <p className="text-xs text-muted mb-3">
          The next part begins after the speech that has this line.
        </p>
        <div className="flex items-center gap-2 mb-3">
          <label htmlFor="split-line" className="text-xs text-stone-600 dark:text-stone-400 shrink-0">Split after line:</label>
          <input
            id="split-line"
            type="number"
            min="1"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="…"
            data-autofocus
            className="w-20 text-sm px-2 py-1 rounded border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 focus:outline-none focus:ring-1 focus:ring-amber-400"
          />
          {preview && <span className="text-xs text-muted">of {preview.totalLines}</span>}
        </div>

        {typeof result === "string" && (
          <p className="text-xs text-red-600 dark:text-red-400 mb-2">{result}</p>
        )}

        {preview && (
          <div className="text-xs rounded border border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50 p-2 mb-3 space-y-0.5">
            <PreviewLines lines={preview.linesBefore} />
            <div className="flex items-center gap-1 my-1">
              <div className="flex-1 h-px bg-amber-300 dark:bg-amber-700" />
              <span className="text-amber-700 dark:text-amber-400 text-xs font-medium px-1">Part {PART_LABELS[preview.partIndex]} begins</span>
              <div className="flex-1 h-px bg-amber-300 dark:bg-amber-700" />
            </div>
            <PreviewLines lines={preview.linesAfter} />
          </div>
        )}

        <div className="flex justify-end gap-2 mt-2">
          <button
            type="button"
            onClick={onClose}
            className="text-xs px-3 py-1.5 rounded border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!preview}
            className="text-xs px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 disabled:bg-stone-200 dark:disabled:bg-stone-700 disabled:text-stone-400 dark:disabled:text-stone-500 text-stone-950 transition-colors font-medium"
          >
            Split here
          </button>
        </div>
      </form>
    </Dialog>
  );
}
