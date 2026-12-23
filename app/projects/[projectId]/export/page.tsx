"use client";

import { use } from "react";
import { useProject } from "@/lib/project/ProjectStore";
import ExportMenu from "@/components/CueScript/ExportMenu";
import { usePlay } from "@/lib/ui/usePlay";

export default function ExportPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = use(params);
  const { project, activeCut } = useProject();
  const { play, error } = usePlay(project?.playId);

  if (!project || project.id !== projectId || !activeCut) return null;

  if (error) {
    return <div className="text-red-500 dark:text-red-400 text-sm p-6">{error}</div>;
  }

  if (!play) {
    return <div className="text-stone-400 text-sm p-6">Loading play…</div>;
  }

  return (
    <ExportMenu
      projectId={projectId}
      play={play}
      cut={activeCut}
      actors={project.actors}
      assignments={project.assignments}
    />
  );
}
