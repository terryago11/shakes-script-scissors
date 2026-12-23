import { z } from "zod";
import { exportCastingGridPdf } from "@/lib/export/castingGridPdf";
import { ExportRequest, exportRoute } from "@/lib/export/exportRoute";
import { sanitizeName } from "@/lib/export/fileNames";
import { ActorSchema } from "@/lib/project/projectIO";

const CastingSheetRequest = ExportRequest.extend({
  actors: z.array(ActorSchema),
  characterLinks: z.array(z.tuple([z.string(), z.string()])),
  wordsPerMinute: z.number().positive().optional().catch(undefined),
  projectName: z.string().optional(),
  optionName: z.string().optional(),
});

export const POST = exportRoute(CastingSheetRequest, async (body, play, missing) => ({
  name: `${sanitizeName(body.projectName || play.title)}_casting_sheet.pdf`,
  type: "application/pdf",
  data: await exportCastingGridPdf({ ...body, play, missing }),
}));
