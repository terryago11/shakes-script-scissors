import JSZip from "jszip";
import { buildCueScript } from "@/lib/cuts/CueScriptBuilder";
import { renderCueScriptPdf } from "@/lib/export/cueScriptPdf";
import { CastExportRequest, exportRoute } from "@/lib/export/exportRoute";
import { actorFileNames, sanitizeName } from "@/lib/export/fileNames";

export const POST = exportRoute(CastExportRequest, async ({ cut, actors, assignments }, play, missing) => {
  const zip = new JSZip();
  const fileNames = actorFileNames(actors, "_cue_script.pdf");

  // Generate PDFs sequentially (pdfkit is not concurrent-safe)
  for (const [i, actor] of actors.entries()) {
    zip.file(fileNames[i], await renderCueScriptPdf(buildCueScript(play, cut, actor, assignments), missing));
  }

  return {
    name: `${sanitizeName(play.title)}_${sanitizeName(cut.name)}_cue_scripts.zip`,
    type: "application/zip",
    data: await zip.generateAsync({ type: "nodebuffer" }),
  };
});
