import JSZip from "jszip";
import { buildCueScript } from "@/lib/cuts/CueScriptBuilder";
import { exportLineBuddy, LINE_BUDDY_SUFFIX } from "@/lib/cuts/LineBuddyExporter";
import { CastExportRequest, exportRoute } from "@/lib/export/exportRoute";
import { actorFileNames, sanitizeName } from "@/lib/export/fileNames";

export const POST = exportRoute(CastExportRequest, async ({ cut, actors, assignments }, play) => {
  const zip = new JSZip();
  const fileNames = actorFileNames(actors, LINE_BUDDY_SUFFIX);
  actors.forEach((actor, i) => {
    zip.file(fileNames[i], exportLineBuddy(buildCueScript(play, cut, actor, assignments, cut.characterAliases)));
  });

  return {
    name: `${sanitizeName(play.title)}_${sanitizeName(cut.name)}_line_buddy.zip`,
    type: "application/zip",
    data: await zip.generateAsync({ type: "nodebuffer" }),
  };
});
