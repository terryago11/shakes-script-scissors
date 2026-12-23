"use client";

import { useProject } from "@/lib/project/ProjectStore";
import { exportProject } from "@/lib/project/projectIO";
import { useAskBeforeUnload } from "@/lib/ui/useAskBeforeUnload";

/** Stays on every page for as long as the open project has edits that could not be saved. */
export default function UnsavedNotice() {
  const { project, unsaved } = useProject();
  useAskBeforeUnload(unsaved);
  if (!project || !unsaved) return null;

  return (
    <div role="alert" className="no-print fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-max max-w-[calc(100%-2rem)] flex items-center gap-3 px-4 py-2.5 rounded-lg border border-red-300 bg-red-50 text-red-800 shadow-lg dark:border-red-800 dark:bg-red-950 dark:text-red-200 text-sm">
      <span>
        <strong>Your latest changes are not saved</strong>, because this app&rsquo;s storage is full or turned off.
        Download a backup, then delete old projects on the home page to make room.
      </span>
      <button
        onClick={() => exportProject(project)}
        className="shrink-0 px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white font-medium transition-colors"
      >
        Download backup
      </button>
    </div>
  );
}
