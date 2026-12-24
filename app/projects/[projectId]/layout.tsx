"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import ProjectNav from "@/components/ProjectNav/ProjectNav";
import { useProject } from "@/lib/project/ProjectStore";
import { damagedProjectTitle, exportStoredProjects, loadProjectFromStorage, readStoredText } from "@/lib/project/projectStorage";
import { AuditionModeProvider } from "@/lib/ui/AuditionModeContext";
import { EditModeProvider } from "@/lib/ui/EditModeContext";
import { EditNavProvider } from "@/lib/ui/EditNavContext";
import { MetricProvider } from "@/lib/ui/MetricContext";
import { SceneJumpProvider } from "@/lib/ui/SceneJumpContext";
import { SearchProvider } from "@/lib/ui/SearchContext";
import { ViewModeProvider } from "@/lib/ui/ViewModeContext";

export default function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = use(params);
  const { project, activeCut, loadProject } = useProject();
  const [problem, setProblem] = useState<"missing" | "damaged" | null>(null);

  useEffect(() => {
    if (!project || project.id !== projectId) {
      const stored = loadProjectFromStorage(projectId);
      if (stored) loadProject(stored);
      else setProblem(readStoredText(projectId) === null ? "missing" : "damaged");
    }
  }, [projectId, project, loadProject]);

  if (!project || project.id !== projectId) {
    if (problem) {
      return (
        <div className="max-w-md mx-auto px-6 py-24 text-center text-sm text-muted">
          <h1 className="mb-2 text-lg font-semibold text-stone-800 dark:text-stone-100">
            {problem === "missing" ? "This project is not in this app" : damagedProjectTitle(projectId)}
          </h1>
          <p className="mb-6">
            {problem === "missing"
              ? "A project stays in the browser or desktop app it was made in, until that app’s data is cleared. If you have a backup file (.sss.json), open it from the home page."
              : "What is stored for it cannot be read. If you have a backup file (.sss.json), open it from the home page."}
          </p>
          <div className="flex justify-center items-center gap-3">
            <Link href="/" className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-medium transition-colors">
              Go to the home page
            </Link>
            {problem === "damaged" && (
              <button onClick={() => exportStoredProjects([projectId])} className="px-3 py-2 underline hover:text-stone-800 dark:hover:text-stone-200">
                Download the damaged data
              </button>
            )}
          </div>
        </div>
      );
    }
    return (
      <div className="flex items-center justify-center min-h-screen text-muted">
        Loading project…
      </div>
    );
  }

  return (
    <SceneJumpProvider>
      <EditModeProvider>
        <EditNavProvider>
        <MetricProvider>
          <ViewModeProvider>
            <SearchProvider>
              <AuditionModeProvider>
                <ProjectNav project={project} activeCut={activeCut} />
                <div className="flex-1">{children}</div>
              </AuditionModeProvider>
            </SearchProvider>
          </ViewModeProvider>
        </MetricProvider>
        </EditNavProvider>
      </EditModeProvider>
    </SceneJumpProvider>
  );
}
