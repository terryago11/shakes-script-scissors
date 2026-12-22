import type { Project } from "@/types/project";
import { upgradeProject } from "./upgradeProject";

const PREFIX = "sss_project_";

/** The stored text of a project, or null when there is none or the browser blocks storage. */
export function readStoredText(projectId: string): string | null {
  try {
    return localStorage.getItem(PREFIX + projectId);
  } catch {
    return null;
  }
}

export function listStoredProjectIds(): string[] {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .map((k) => k.slice(PREFIX.length));
  } catch {
    return [];
  }
}

export function deleteStoredProject(projectId: string): void {
  localStorage.removeItem(PREFIX + projectId);
}

/** Null when nothing is stored, and also when it is damaged: `readStoredText` tells which. */
export function loadProjectFromStorage(projectId: string): Project | null {
  const text = readStoredText(projectId);
  return text === null ? null : parseStored(text, projectId);
}

/** Projects of every earlier version must keep opening, so this checks only what nothing works without. */
function parseStored(text: string, projectId: string): Project | null {
  try {
    const project = JSON.parse(text) as Project;
    if (project.id !== projectId || !project.cuts[0]) return null;
    // speechReassignments: older projects stored one character ID instead of a list
    for (const cut of project.cuts) {
      if (!cut.speechReassignments) continue;
      cut.speechReassignments = Object.fromEntries(
        Object.entries(cut.speechReassignments).map(([unitId, ids]) => [unitId, [ids].flat()])
      );
    }
    return upgradeProject(project);
  } catch {
    return null;
  }
}

/**
 * One tab's link to the stored copy of the project it has open. A tab saves every edit at once,
 * so stored text that this tab did not itself read or write comes from another tab.
 */
export class StoredCopy {
  id: string | null = null;
  /** The newest version that could not be saved, or null when all is saved */
  unsaved: Project | null = null;
  /** The stored text as this tab last read or wrote it */
  private seen: string | null = null;

  /** Link to a project. What is stored for it now may be overwritten by the next `save`. */
  open(projectId: string | null): void {
    this.id = projectId;
    this.unsaved = null;
    this.seen = projectId === null ? null : readStoredText(projectId);
  }

  /**
   * What another tab saved since this one last looked, or null. Also null while this tab has
   * edits it could not save, because taking the other version over would lose them.
   */
  takeChanges(): Project | null {
    if (this.id === null || this.unsaved) return null;
    const text = readStoredText(this.id);
    if (text === null || text === this.seen) return null;
    const project = parseStored(text, this.id);
    if (project) this.seen = text;
    return project;
  }

  /** Store the project, unless another tab saved a version that this one has not taken over. */
  save(project: Project): void {
    if (project.id !== this.id) this.open(project.id);
    const text = JSON.stringify(project);
    const stored = readStoredText(project.id);
    this.unsaved = project;
    if (stored !== null && stored !== this.seen) return;
    try {
      if (text !== stored) localStorage.setItem(PREFIX + project.id, text);
      this.seen = text;
      this.unsaved = null;
    } catch {
      // Storage is full or blocked: `unsaved` tells the user
    }
  }
}
