import { z } from "zod";
import { ExportRequest, exportRoute } from "@/lib/export/exportRoute";
import { sanitizeName } from "@/lib/export/fileNames";
import { renderScriptDocx } from "@/lib/export/renderScriptDocx";
import { exportDateSuffix } from "@/lib/project/projectUtils";

const ScriptRequest = ExportRequest.extend({
  viewMode: z.enum(["clean", "standard"]),
  projectName: z.string().optional(),
  showLineNumbers: z.boolean().optional(),
});

export const POST = exportRoute(ScriptRequest, async ({ cut, viewMode, projectName, showLineNumbers }, play) => ({
  name: `${sanitizeName(projectName || play.title)}_${sanitizeName(cut.name)}_${viewMode}_${exportDateSuffix()}.docx`,
  type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  data: await renderScriptDocx(play, cut, viewMode, projectName, showLineNumbers),
}));
