import { useEffect, useState } from "react";
import type { Cut, Project } from "@/types/project";
import { exportProject, exportScriptHtml } from "@/lib/project/projectIO";
import { downloadExport } from "@/lib/ui/download";
import { fetchPlay } from "@/lib/ui/usePlay";
import { useViewMode } from "@/lib/ui/ViewModeContext";

/** The files that Settings makes, and the message that says how each went. */
export function useScriptExports(activeCut: Cut | null) {
  const { showLineNumbers } = useViewMode();
  /** Both can be under way at once */
  const [exporting, setExporting] = useState({ HTML: false, Word: false });
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  useEffect(() => {
    if (!message || message.isError) return;
    const timer = setTimeout(() => setMessage(null), 8000);
    return () => clearTimeout(timer);
  }, [message]);

  // A browser puts the file in its downloads folder or asks where to save it, and does not tell the page which
  const succeeded = (fileName: string) =>
    setMessage({ text: `“${fileName}” is ready. It goes to your downloads, or where you choose to save it.`, isError: false });

  /** `make` gives the name of the file */
  async function run(kind: "HTML" | "Word", make: (cut: Cut) => Promise<string>) {
    if (!activeCut) return;
    setExporting((now) => ({ ...now, [kind]: true }));
    setMessage(null);
    try {
      succeeded(await make(activeCut));
    } catch (e) {
      setMessage({ text: `The ${kind} script was not exported. ${(e as Error).message}`, isError: true });
    } finally {
      setExporting((now) => ({ ...now, [kind]: false }));
    }
  }

  return {
    exporting,
    message,
    dismissMessage: () => setMessage(null),
    saveProject: (project: Project) => succeeded(exportProject(project)),
    exportHtml: (project: Project) => run("HTML", async (cut) =>
      exportScriptHtml(await fetchPlay(project.playId), cut, project.name, project.actors, project.assignments)),
    exportWord: (project: Project, viewMode: "clean" | "standard") => run("Word", async (cut) =>
      (await downloadExport("script-docx", { playId: project.playId, cut, viewMode, projectName: project.name, showLineNumbers })).fileName),
  };
}

export type ScriptExports = ReturnType<typeof useScriptExports>;
