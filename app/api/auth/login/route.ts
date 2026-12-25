import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getIronSession } from "iron-session";
import { getPasswordHash, knownBrowserOptions, NOT_SET_UP, sessionOptions, type KnownBrowser, type SessionData } from "@/lib/session";
import { tryPassword } from "@/lib/loginAttempts";
import { cookies } from "next/headers";

export async function POST(req: NextRequest) {
  if (process.env.AUTH_DISABLED === "true") {
    return NextResponse.json({ ok: true });
  }

  // Nobody is logged in yet, so a long text is not even parsed: a few of them would fill the memory.
  const body = await req.text().then((text) => (text.length > 1000 ? null : JSON.parse(text))).catch(() => null);
  if (!body || typeof body.password !== "string") {
    return NextResponse.json({ error: "Missing password" }, { status: 400 });
  }

  const hash = getPasswordHash();
  if (!hash) {
    console.error("[login] AUTH_PASSWORD_HASH or SESSION_SECRET is missing or damaged — see Step 8 in docs/SETUP.md");
    return NextResponse.json({ error: NOT_SET_UP }, { status: 500 });
  }

  // The last address is the one our own proxy (or Next.js) saw; earlier ones are the caller's word.
  const address = req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ?? "unknown";
  const cookieStore = await cookies();
  const browser = await getIronSession<Partial<KnownBrowser>>(cookieStore, knownBrowserOptions(req));
  const outcome = await tryPassword(browser.id, address, () => bcrypt.compare(body.password, hash));
  if (outcome === "stopped") {
    return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 });
  }
  if (outcome === "busy") {
    return NextResponse.json({ error: "Too many people are signing in. Try again in a minute." }, { status: 429 });
  }
  if (outcome === "wrong") {
    return NextResponse.json({ error: "Invalid password" }, { status: 401 });
  }

  browser.id ??= crypto.randomUUID();
  await browser.save();
  const session = await getIronSession<SessionData>(cookieStore, sessionOptions(req));
  session.isLoggedIn = true;
  await session.save();

  return NextResponse.json({ ok: true });
}
