"use client";

import { useState, useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { useProject } from "@/lib/project/ProjectStore";
import { importProjectFromFile } from "@/lib/project/projectIO";
import { damagedProjectTitle, exportStoredProjects, listStoredProjectIds, loadProjectFromStorage, matchesStored, readStoredText } from "@/lib/project/projectStorage";
import { generateId } from "@/lib/project/projectUtils";
import { fetchJson } from "@/lib/ui/usePlay";
import type { PlayMeta } from "@/lib/folger/FolgerClient";
import type { Project } from "@/types/project";
import Dialog from "@/components/Dialog";
import ThemeToggle from "@/components/ThemeToggle";

/** `project` is null when what is stored cannot be read */
interface StoredProject {
  id: string;
  project: Project | null;
}

const newerLabel = <strong className="text-stone-800 dark:text-stone-100"> (newer)</strong>;

export default function HomePage() {
  const router = useRouter();
  const { project: openedProject, unsaved, createProject, loadProject, deleteProjects } = useProject();
  const [plays, setPlays] = useState<PlayMeta[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [playsError, setPlaysError] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [storedProjects, setStoredProjects] = useState<StoredProject[]>([]);
  /** A file being opened whose project is already stored here, and that stored version */
  const [conflict, setConflict] = useState<{ file: Project; stored: Project | null } | null>(null);

  // Pending-play modal state
  const [pendingPlay, setPendingPlay] = useState<PlayMeta | null>(null);
  const [projectName, setProjectName] = useState("");

  /** The project, or all of them, that the user is asked to confirm deleting */
  const [confirmDelete, setConfirmDelete] = useState<string | "all" | null>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const projectList = useRef<HTMLUListElement>(null);

  // What is stored lacks the last edits to the open project, or all of it, while they cannot be saved
  const unsavedProject = unsaved ? openedProject : null;
  const projects = unsavedProject
    ? [{ id: unsavedProject.id, project: unsavedProject }, ...storedProjects.filter(({ id }) => id !== unsavedProject.id)]
    : storedProjects;

  useEffect(() => {
    fetchJson<PlayMeta[]>("/api/plays")
      .then(setPlays, () => setPlaysError(true))
      .finally(() => setLoading(false));
  }, []);

  // Also when edits that did not fit before have been saved
  useEffect(refreshProjects, [unsaved]);

  function refreshProjects() {
    setStoredProjects(
      listStoredProjectIds()
        .map((id) => ({ id, project: loadProjectFromStorage(id) }))
        .sort((a, b) => (b.project?.updatedAt ?? "").localeCompare(a.project?.updatedAt ?? ""))
    );
  }

  const filtered = plays.filter((p) =>
    p.title.toLowerCase().includes(search.toLowerCase())
  );

  function handleSelectPlay(play: PlayMeta) {
    setPendingPlay(play);
    setProjectName(play.title);
  }

  function handleConfirmCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingPlay) return;
    const name = projectName.trim() || pendingPlay.title;
    const project = createProject(pendingPlay.id, pendingPlay.title, name);
    handleCancelCreate(); // the next page takes a moment, and a second press would make a second project
    router.push(`/projects/${project.id}`);
  }

  function handleCancelCreate() {
    setPendingPlay(null);
    setProjectName("");
  }

  function openProject(project: Project) {
    loadProject(project);
    router.push(`/projects/${project.id}`);
  }

  async function handleImport() {
    setImportError(null);
    try {
      const file = await importProjectFromFile();
      const isUnsaved = unsavedProject?.id === file.id;
      if (isUnsaved) setConflict({ file, stored: unsavedProject });
      else if (readStoredText(file.id) === null) openProject(file);
      else if (matchesStored(file)) router.push(`/projects/${file.id}`);
      else setConflict({ file, stored: loadProjectFromStorage(file.id) });
    } catch (e) {
      if (e instanceof Error && e.message !== "Cancelled") {
        setImportError(e.message);
      }
    }
  }

  /** Its buttons go away with the question, so the keyboard focus moves to the project that is in its place then. */
  function closeDeleteQuestion(projectIds: string[]) {
    const place = projects.findIndex(({ id }) => id === confirmDelete);
    flushSync(() => {
      deleteProjects(projectIds);
      refreshProjects();
      setConfirmDelete(null);
    });
    const cards = projectList.current?.children ?? [];
    const neighbour = cards[Math.min(place, cards.length - 1)];
    (neighbour?.querySelector("button") ?? openButton.current)?.focus();
  }

  return (
    <main className="max-w-4xl mx-auto px-6 py-12">
      <div className="fixed top-4 right-4"><ThemeToggle /></div>
      <div className="mb-10">
        <div className="mb-2">
          <h1 className="text-2xl sm:text-4xl font-bold text-stone-800 dark:text-stone-100">
            ✂ ShakesScriptScissors
          </h1>
        </div>
        <p className="text-stone-500 dark:text-stone-400 text-lg">
          Cut Shakespeare scripts, track line counts, generate cue scripts.
        </p>
      </div>

      <div className="flex gap-3 mb-8">
        <button
          ref={openButton}
          onClick={handleImport}
          className="px-4 py-2 rounded-lg border border-stone-400 dark:border-stone-600 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 text-sm font-semibold shadow-sm"
        >
          ↑ Open Project
        </button>
        {importError && (
          <span className="text-red-600 dark:text-red-400 text-sm self-center">{importError}</span>
        )}
      </div>

      {projects.length > 0 && (
        <section className="mb-10">
          <div className="mb-4 flex items-start gap-3 px-3 py-2.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs leading-snug">
            <span className="shrink-0 mt-0.5">⚠</span>
            <span className="flex-1">Projects below are saved in <strong>this app only</strong> — not on disk. Clear app data and they&rsquo;re gone. Save backups regularly.</span>
            <button
              onClick={() => exportStoredProjects(projects.map((p) => p.id), unsavedProject)}
              className="shrink-0 px-2.5 py-1 rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 font-medium whitespace-nowrap transition-colors"
            >
              ↓ Save all
            </button>
          </div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold text-stone-700 dark:text-stone-200">
              Locally Cached Projects
            </h2>
            {confirmDelete === "all" ? (
              <span className="flex items-center gap-2 text-sm">
                <span className="text-stone-500 dark:text-stone-400">Delete all projects from this app?</span>
                <button
                  onClick={() => closeDeleteQuestion(projects.map((p) => p.id))}
                  className="px-2 py-0.5 rounded bg-red-100 dark:bg-red-950/50 text-red-700 dark:text-red-400 hover:bg-red-200 dark:hover:bg-red-950 font-medium"
                >
                  Yes, delete
                </button>
                <button
                  autoFocus
                  onClick={() => closeDeleteQuestion([])}
                  className="px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700"
                >
                  Cancel
                </button>
              </span>
            ) : (
              <button
                onClick={() => setConfirmDelete("all")}
                className="text-xs text-stone-400 hover:text-red-500 transition-colors"
              >
                Delete all
              </button>
            )}
          </div>
          <ul ref={projectList} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {projects.map(({ id, project }) => {
              const title = project ? project.name || project.playTitle : damagedProjectTitle(id);
              const cardButton = "shrink-0 px-3 border-l border-stone-200 dark:border-stone-700 text-stone-400 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors text-xs flex flex-col items-center justify-center gap-0.5";
              return (
                <li key={id} className="flex rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 overflow-hidden hover:border-amber-300 dark:hover:border-amber-700 transition-colors">
                  {confirmDelete === id ? (
                    <div className="flex-1 flex items-center gap-2 px-4 py-3 text-sm">
                      <span className="flex-1 text-stone-500 dark:text-stone-400">Delete &ldquo;{title}&rdquo; from this app?</span>
                      <button
                        onClick={() => closeDeleteQuestion([id])}
                        className="px-2 py-0.5 rounded bg-red-100 dark:bg-red-950/50 text-red-700 dark:text-red-400 hover:bg-red-200 dark:hover:bg-red-950 font-medium"
                      >
                        Yes, delete
                      </button>
                      <button
                        autoFocus
                        onClick={() => closeDeleteQuestion([])}
                        className="px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* Main open area */}
                      <button
                        onClick={() => router.push(`/projects/${id}`)}
                        className="flex-1 text-left px-4 py-3 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors"
                      >
                        <div className="text-stone-800 dark:text-stone-100 text-sm font-medium">{title}</div>
                        {project?.name && project.name !== project.playTitle && (
                          <div className="text-stone-400 dark:text-stone-400 text-xs">{project.playTitle}</div>
                        )}
                        <div className="text-stone-400 dark:text-stone-400 text-xs mt-0.5">
                          {!project ? "It cannot be read" : id === unsavedProject?.id ? "Latest changes not saved" : `Last saved ${new Date(project.updatedAt).toLocaleDateString()}`}
                        </div>
                      </button>
                      <button
                        onClick={() => exportStoredProjects([id], unsavedProject)}
                        className={`${cardButton} hover:text-stone-600 dark:hover:text-stone-300`}
                        title="Save project file"
                      >
                        <span className="text-base leading-none">↓</span>
                        <span>Save</span>
                      </button>
                      <button
                        onClick={() => setConfirmDelete(id)}
                        className={`${cardButton} hover:text-red-500`}
                        title="Delete this project from this app"
                      >
                        <span className="text-base leading-none">×</span>
                        <span>Delete</span>
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <h2 className="text-xl font-semibold text-stone-700 dark:text-stone-200 mb-4">
        Start a new project — choose a play
      </h2>

      <input
        type="search"
        placeholder="Search plays…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="w-full mb-4 px-4 py-2 border border-stone-300 dark:border-stone-700 rounded-lg text-sm bg-white dark:bg-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-400"
      />

      {loading ? (
        <div className="text-stone-400 dark:text-stone-400 text-sm">Loading plays…</div>
      ) : playsError ? (
        <div className="text-red-600 dark:text-red-400 text-sm">
          The list of plays could not be loaded. Check your connection, then reload the page.
        </div>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {filtered.map((play) => (
            <li key={play.id}>
              <button
                onClick={() => handleSelectPlay(play)}
                className={`w-full text-left px-4 py-3 rounded-lg border text-sm font-medium transition-colors ${
                  pendingPlay?.id === play.id
                    ? "border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                    : "border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-amber-50 dark:hover:bg-amber-950/20 hover:border-amber-300 dark:hover:border-amber-800 text-stone-800 dark:text-stone-200"
                }`}
              >
                {play.title}
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Attribution footer */}
      <footer className="mt-16 pt-6 border-t border-stone-200 dark:border-stone-800 text-xs text-stone-400 dark:text-stone-400 space-y-1">
        <p>
          Shakespeare texts (37 plays) are provided by{" "}
          <a
            href="https://dracor.org/shake"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-stone-600"
          >
            DraCor
          </a>
          . <em>The Two Noble Kinsmen</em> is taken directly from the{" "}
          <a
            href="https://www.folger.edu/explore/shakespeares-works/"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-stone-600"
          >
            Folger Digital Texts
          </a>
          . All texts are based on the Folger Shakespeare editions, edited by Barbara Mowat, Paul Werstine, Michael Poston, and Rebecca Niles.
          Licensed{" "}
          <a
            href="https://creativecommons.org/licenses/by-sa/4.0/"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-stone-600"
          >
            CC BY-SA 4.0
          </a>
          .
        </p>
        <p>
          ShakesScriptScissors is a non-commercial tool for production dramaturgy.
          Built with{" "}
          <a
            href="https://nextjs.org"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-stone-600"
          >
            Next.js
          </a>
          . Concept by Natan Skop, implemented with{" "}
          <a
            href="https://claude.ai/code"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-stone-600"
          >
            Claude Code
          </a>
          .{" "}
          <a
            href="https://github.com/terryago11/shakes-script-scissors/blob/main/LICENSE"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-stone-600"
          >
            CC BY-NC-SA 4.0
          </a>
          {" "}— free for non-commercial use with attribution; share-alike.
          {process.env.NEXT_PUBLIC_COMMIT_DATE ? (
            <> · v{process.env.NEXT_PUBLIC_APP_VERSION} · updated {process.env.NEXT_PUBLIC_COMMIT_DATE}</>
          ) : null}
        </p>
      </footer>

      {/* New project name modal */}
      {pendingPlay && (
        <Dialog label="New project" onClose={handleCancelCreate} className="max-w-sm">
          <div className="p-6">
            <h3 className="font-semibold text-stone-800 dark:text-stone-100 mb-1">New project</h3>
            <p className="text-sm text-stone-500 dark:text-stone-400 mb-4">
              {pendingPlay.title}
            </p>
            <form onSubmit={handleConfirmCreate}>
              <label htmlFor="project-name" className="block text-xs font-medium text-stone-500 dark:text-stone-400 uppercase tracking-wider mb-1.5">
                Project name
              </label>
              <input
                id="project-name"
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder={pendingPlay.title}
                className="w-full px-3 py-2 border border-stone-300 dark:border-stone-700 rounded-lg text-sm bg-white dark:bg-stone-800 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-400 mb-4"
                onFocus={(e) => e.target.select()}
              />
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={handleCancelCreate}
                  className="px-4 py-2 text-sm text-stone-500 dark:text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium bg-amber-500 text-white hover:bg-amber-600 rounded-lg transition-colors"
                >
                  Create project
                </button>
              </div>
            </form>
          </div>
        </Dialog>
      )}

      {conflict && (
        <Dialog label="This project is already in this app" onClose={() => setConflict(null)} className="max-w-md">
          <div className="p-6 text-sm text-stone-500 dark:text-stone-400">
            <h3 className="font-semibold text-base text-stone-800 dark:text-stone-100 mb-3">
              &ldquo;{conflict.file.name || conflict.file.playTitle}&rdquo; is already in this app
            </h3>
            {conflict.stored ? (
              <ul className="mb-3">
                <li>In this app: last changed {new Date(conflict.stored.updatedAt).toLocaleString()}{conflict.stored.updatedAt > conflict.file.updatedAt && newerLabel}</li>
                <li>In the file: last changed {new Date(conflict.file.updatedAt).toLocaleString()}{conflict.file.updatedAt > conflict.stored.updatedAt && newerLabel}</li>
              </ul>
            ) : (
              <p className="mb-3">The one in this app is damaged and cannot be read.</p>
            )}
            <p className="mb-4">
              Keep both to open the file as a separate project. If you replace, the version in this app is lost.
            </p>
            <div className="flex flex-wrap gap-2 justify-end">
              <button
                onClick={() => setConflict(null)}
                className="px-4 py-2 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => openProject(conflict.file)}
                className="px-4 py-2 text-red-700 dark:text-red-400 border border-red-300 dark:border-red-800 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors"
              >
                Replace
              </button>
              <button
                data-autofocus
                onClick={() => openProject({
                  ...conflict.file,
                  id: generateId(),
                  name: `${conflict.file.name || conflict.file.playTitle} (from file)`,
                })}
                className="px-4 py-2 font-medium bg-amber-500 text-white hover:bg-amber-600 rounded-lg transition-colors"
              >
                Keep both
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </main>
  );
}
