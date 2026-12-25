import { z } from "zod";
import type { Project, Cut, Actor, ActorAssignment } from "@/types/project";
import type { Play } from "@/types/play";
import { generateScriptHtml } from "@/lib/cuts/HtmlExporter";
import { sanitizeName } from "@/lib/export/fileNames";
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
  removals: z.array(z.object({
    characterId: z.string(), heirId: z.string().nullable(),
    changes: z.record(z.string(), z.object({ from: z.array(z.string()), to: z.array(z.string()) })),
  })).optional(),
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

export const ProjectSchema = z.object({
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

export function download(content: string | Blob, type: string, fileName: string): void {
  saveFile(new Blob([content], { type }), fileName);
}

export function projectFile(project: Project): { name: string; text: string } {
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
export function exportProject(project: Project): string {
  const file = projectFile(project);
  download(file.text, "application/json", file.name);
  return file.name;
}

/** Parse and validate a project from a JSON string (e.g. from file import) */
export function importProjectFromJson(json: string): Project {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    // "Save all" makes a ZIP, and the names of the files in a ZIP can be read
    const isZip = json.startsWith("PK") && json.includes(".sss.json");
    throw new Error(isZip
      ? "This is a ZIP file. Unzip it, then open one of the projects in it."
      : "This file is not a project file, or it is damaged.");
  }
  const result = ProjectSchema.safeParse(parsed);
  if (!result.success) {
    const { path, message } = result.error.issues[0];
    throw new Error(`This file is not a project file, or it is damaged. (${[...path, message].join(" › ")})`);
  }
  return upgradeProject(result.data as Project);
}

/** Download the cut script as a self-contained HTML file */
export function exportScriptHtml(
  play: Play,
  cut: Cut,
  projectName?: string,
  actors?: Actor[],
  assignments?: ActorAssignment[]
): string {
  const html = generateScriptHtml(play, cut, projectName, actors, assignments);
  const fileName = `${sanitizeName(projectName || play.title)}-${sanitizeName(cut.name)}-${exportDateSuffix()}.html`;
  download(html, "text/html", fileName);
  return fileName;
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
