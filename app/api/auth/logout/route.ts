import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { sessionOptions, type SessionData } from "@/lib/session";
import { cookies } from "next/headers";

export async function POST(req: NextRequest) {
  if (process.env.AUTH_DISABLED === "true") {
    return NextResponse.json({ ok: true });
  }
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions(req));
  session.destroy();
  return NextResponse.json({ ok: true });
}
