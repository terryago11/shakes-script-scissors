import { NextRequest, NextResponse } from "next/server";
import { PLAYS } from "@/lib/folger/FolgerClient";
import { loadPlay } from "@/lib/folger/PlayCache";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ playId: string }> }
) {
  const { playId } = await params;

  if (!PLAYS.find((p) => p.id === playId)) {
    return NextResponse.json({ error: `Unknown play ID: "${playId}"` }, { status: 404 });
  }

  try {
    return NextResponse.json(await loadPlay(playId));
  } catch (e) {
    console.error(`[/api/play/${playId}] Error:`, e);
    return NextResponse.json(
      { error: String(e instanceof Error ? e.message : e) },
      { status: 500 }
    );
  }
}
