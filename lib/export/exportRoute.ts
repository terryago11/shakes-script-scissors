/** Server-only: the part that every export route shares. */
import { NextResponse } from "next/server";
import { z } from "zod";
import { PLAYS } from "@/lib/folger/FolgerClient";
import { loadPlay } from "@/lib/folger/PlayCache";
import { ActorSchema, AssignmentSchema, CutSchema } from "@/lib/project/projectIO";
import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";

/** The browser sends the id of the play, not its text: the server has the text already. */
export const ExportRequest = z.object({
  playId: z.string().refine((id) => PLAYS.some((p) => p.id === id), "Unknown play"),
  cut: CutSchema.transform((cut) => cut as Cut),
});

export const CastExportRequest = ExportRequest.extend({
  actors: z.array(ActorSchema),
  assignments: z.array(AssignmentSchema),
});

export interface ExportFile {
  name: string;
  type: string;
  data: Buffer;
}

/**
 * A POST handler that checks the request, loads the play and answers with the file.
 * `render` adds letters it could not print to `missing`. They go in a header, for the app to show.
 */
export function exportRoute<T extends { playId: string }>(
  schema: z.ZodType<T>,
  render: (body: T, play: Play, missing: Set<string>) => Promise<ExportFile>
) {
  return async function POST(req: Request): Promise<NextResponse> {
    const body = schema.safeParse(await req.json().catch(() => null));
    if (!body.success) {
      return NextResponse.json({ error: z.prettifyError(body.error) }, { status: 400 });
    }
    const missing = new Set<string>();
    const file = await render(body.data, await loadPlay(body.data.playId), missing);
    return new NextResponse(new Uint8Array(file.data), {
      headers: {
        "Content-Type": file.type,
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        ...(missing.size > 0 ? { "X-Missing-Letters": encodeURIComponent([...missing].slice(0, 20).join(" ")) } : {}),
      },
    });
  };
}
