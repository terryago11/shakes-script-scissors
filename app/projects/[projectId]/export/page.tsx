"use client";

import { use, useEffect, useState } from "react";
import { useProject } from "@/lib/project/ProjectStore";
import ExportMenu from "@/components/CueScript/ExportMenu";
import { fetchOrExplain } from "@/lib/ui/download";
import type { Play } from "@/types/play";

export default function ExportPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = use(params);
  const { project, activeCut } = useProject();
  const [play, setPlay] = useState<Play | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const playId = project?.playId;

  useEffect(() => {
    if (!playId) return;
    fetchOrExplain(`/api/play/${playId}`)
      .then((r) => r.json())
      .then(setPlay)
      .catch((e: Error) => setLoadError(e.message));
  }, [playId]);

  if (!project || project.id !== projectId || !activeCut) return null;

  if (loadError) {
    return <div className="text-red-500 dark:text-red-400 text-sm p-6">{loadError}</div>;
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
