import { NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { hasSessionSecret, sessionOptions, type SessionData } from "@/lib/session";
import { cookies } from "next/headers";

export async function GET() {
  if (process.env.AUTH_DISABLED === "true") {
    return NextResponse.json({ isLoggedIn: true });
  }
  const isLoggedIn = hasSessionSecret() && (await getIronSession<SessionData>(await cookies(), sessionOptions())).isLoggedIn === true;
  return NextResponse.json({ isLoggedIn });
}
