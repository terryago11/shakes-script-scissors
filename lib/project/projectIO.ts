import { z } from "zod";
import type { Project, Cut, Actor, ActorAssignment } from "@/types/project";
import type { Play } from "@/types/play";
import { generateScriptHtml } from "@/lib/cuts/HtmlExporter";
import { sanitizeName } from "@/lib/export/fileNames";
import { loadProjectFromStorage, readStoredText } from "@/lib/project/projectStorage";
import { exportDateSuffix } from "@/lib/project/projectUtils";
import { upgradeProject } from "@/lib/project/upgradeProject";
import { saveFile } from "@/lib/ui/download";

// --- Zod schema for validation on import ---

export const ActorSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
});

export const AssignmentSchema = z.object({
  characterId: z.string(),
  actorId: z.string(),
});

const CastOptionSchema = z.object({
  id: z.string(),
  name: z.string(),
  order: z.number().int(),
  // actors was removed in v2 — actors live in project.actors (global pool)
  actors: z.array(ActorSchema).optional(),
  assignments: z.array(AssignmentSchema),
  // Older versions could save 0 here; the project must still open
  desiredActorCount: z.number().int().positive().optional().catch(undefined),
  characterLinks: z.array(z.tuple([z.string(), z.string()])).optional(),
  aheadOfCast: z.boolean().optional(),
  createdAt: z.string(),
}).transform(({ actors: _actors, ...rest }) => rest);

const SpeechEditSchema = z.object({
  unitId: z.string(),
  ops: z.array(z.discriminatedUnion("type", [
    z.object({ type: z.literal("cut"), lineId: z.string(), start: z.number(), end: z.number() }),
    z.object({ type: z.literal("insert"), lineId: z.string(), offset: z.number(), text: z.string() }),
  ])),
});

export const CutSchema = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  cutMap: z.record(z.string(), z.enum(["cut", "kept"])),
  lineCutMap: z.record(z.string(), z.enum(["cut", "kept"])).optional(),
  speechEdits: z.record(z.string(), SpeechEditSchema).optional(),
  sceneOrder: z.array(z.string()).optional(),
  stageDirectionEdits: z.record(z.string(), z.array(z.string())).optional(),
  pauses: z.record(z.string(), z.object({ name: z.string(), minutes: z.number() })).optional(),
  // Previously missing — were silently stripped on import:
  // Accept both legacy string (v1) and new string[] (v2); coerce string → [string].
  speechReassignments: z.record(
    z.string(),
    z.union([z.string(), z.array(z.string())])
      .transform((v) => (typeof v === "string" ? [v] : v))
  ).optional(),
  characterAliases: z.record(z.string(), z.string()).optional(),
  characterLinks: z.array(z.tuple([z.string(), z.string()])).optional(),
  markedForRemoval: z.array(z.string()).optional(),
  // Group 15 additions:
  speechSplits: z.record(z.string(), z.object({
    splitAtLineIndex: z.number().int().nonnegative(),
    splitAtWordOffset: z.number().int().nonnegative().optional(),
    splitInStageNotePre: z.boolean().optional(),
    newCharacterId: z.string().optional(),
  })).optional(),
  insertions: z.record(z.string(), z.object({
    id: z.string(),
    afterUnitId: z.string(),
    directlyAfter: z.boolean().optional(),
    characterId: z.string(),
    lines: z.array(z.object({ id: z.string(), text: z.string() })),
  })).optional(),
  partIndentOverrides: z.record(z.string(), z.boolean()).optional(),
  lineSongOverrides: z.record(z.string(), z.boolean()).optional(),
  stageDurations: z.record(z.string(), z.number()).optional(),
  sdTextEdits: z.record(z.string(), z.string()).optional(),
  deliveryNoteEdits: z.record(z.string(), z.string()).optional(),
  // Group 22B: scene subdivisions
  sceneSubdivisions: z.record(z.string(), z.array(z.object({
    id: z.string(),
    afterUnitId: z.string(),
  }))).optional(),
  // Director-created song/dance SDs inserted after a unit
  insertedSDs: z.record(z.string(), z.object({
    id: z.string(),
    afterUnitId: z.string(),
    text: z.string(),
    characters: z.array(z.string()),
    stageType: z.enum(["entrance", "exit", "business", "delivery"]).optional(),
    isSong: z.boolean().optional(),
    isDance: z.boolean().optional(),
  })).optional(),
  // Per-SD song/dance flag overrides (overrides TEI isSong/isDance per production)
  sdFlagOverrides: z.record(z.string(), z.object({
    isSong: z.boolean().optional(),
    isDance: z.boolean().optional(),
  })).optional(),
});

const ProjectSchema = z.object({
  version: z.number(),
  id: z.string(),
  playId: z.string(),
  playTitle: z.string(),
  name: z.string().optional(),
  settings: z.object({
    wordsPerMinute: z.number(),
    quickChangeThresholdMinutes: z.number().optional(),
    rehearsalMinBlockMinutes: z.number().optional(),
    rehearsalMaxBlockMinutes: z.number().optional(),
    minActorStageTimeMinutes: z.number().optional(),
  }).optional(),
  actors: z.array(ActorSchema),
  assignments: z.array(AssignmentSchema),
  castOptions: z.array(CastOptionSchema).optional(),
  activeCastOptionId: z.string().optional(),
  cuts: z.array(CutSchema).min(1),
  activeCutId: z.string().nullable(),
  actDescriptions: z.record(z.string(), z.string()).optional(),
  sceneDescriptions: z.record(z.string(), z.string()).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

function download(content: string | Blob, type: string, fileName: string): void {
  saveFile(new Blob([content], { type }), fileName);
}

function projectFile(project: Project): { name: string; text: string } {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = String(now.getFullYear());
  const hh = String(now.getHours()).padStart(2, "0");
  const min = String(now.getMinutes()).padStart(2, "0");
  const sss = String(now.getMilliseconds()).padStart(3, "0");
  const timestamp = `${dd}${mm}${yyyy}-${hh}${min}-${sss}`;
  return {
    name: `${sanitizeName(project.name || project.playTitle)}+${timestamp}.sss.json`,
    text: JSON.stringify(project, null, 2),
  };
}

/** Download the project as a JSON file */
export function exportProject(project: Project): void {
  const file = projectFile(project);
  download(file.text, "application/json", file.name);
}

/**
 * Download stored projects: one as its project file, more as a ZIP of them, because browsers
 * drop the downloads after the tenth. A damaged project is saved as the text that is stored.
 */
export async function exportStoredProjects(projectIds: string[]): Promise<void> {
  const files = projectIds.map((id) => {
    const project = loadProjectFromStorage(id);
    return project ? projectFile(project) : { name: `damaged-project-${id}.txt`, text: readStoredText(id) ?? "" };
  });
  if (files.length === 1) return download(files[0].text, "application/json", files[0].name);
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  // Numbered, since projects can share a name
  files.forEach((file, i) => zip.file(`${i + 1}-${file.name}`, file.text));
  download(await zip.generateAsync({ type: "blob" }), "application/zip", `shakes-projects-${exportDateSuffix()}.zip`);
}

/** Parse and validate a project from a JSON string (e.g. from file import) */
export function importProjectFromJson(json: string): Project {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("This file is not a project file, or it is damaged.");
  }
  const result = ProjectSchema.safeParse(parsed);
  if (!result.success) {
    const { path, message } = result.error.issues[0];
    throw new Error(`This file is not a project file, or it is damaged. (${[...path, message].join(" › ")})`);
  }
  return upgradeProject(result.data as Project);
}

/** Whether a project file holds the same as what is stored here under its id. */
export function matchesStored(file: Project): boolean {
  try {
    const stored = importProjectFromJson(readStoredText(file.id) ?? "");
    return JSON.stringify({ ...stored, updatedAt: "" }) === JSON.stringify({ ...file, updatedAt: "" });
  } catch {
    return false;
  }
}

/** Download the cut script as a self-contained HTML file */
export function exportScriptHtml(
  play: Play,
  cut: Cut,
  projectName?: string,
  actors?: Actor[],
  assignments?: ActorAssignment[]
): void {
  const html = generateScriptHtml(play, cut, projectName, actors, assignments);
  const fileName = `${sanitizeName(projectName || play.title)}-${sanitizeName(cut.name)}-${exportDateSuffix()}.html`;
  download(html, "text/html", fileName);
}

/** Open a file picker and return the imported Project */
export function importProjectFromFile(): Promise<Project> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,.sss.json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return reject(new Error("No file selected"));
      const text = await file.text();
      try {
        const project = importProjectFromJson(text);
        resolve(project);
      } catch (e) {
        reject(e);
      }
    };
    input.oncancel = () => reject(new Error("Cancelled"));
    input.click();
  });
}
