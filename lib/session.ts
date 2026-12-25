import type { SessionOptions } from "iron-session";

const DAY = 60 * 60 * 24; // in seconds

export interface SessionData {
  isLoggedIn: boolean;
}

export interface KnownBrowser {
  id: string;
}

/** iron-session refuses a shorter secret. Without a good one, nobody is signed in and nobody can sign in. */
export function hasSessionSecret(): boolean {
  return (process.env.SESSION_SECRET ?? "").length >= 32;
}

/** What people read on the login page while `getPasswordHash` finds nothing */
export const NOT_SET_UP = "The password is not set up correctly on the server. See Step 8 of the setup guide.";

/** The hash of the team password, or null when that or the secret is missing or damaged */
export function getPasswordHash(): string | null {
  // It is stored in base64, because Next.js replaces "$..." inside .env values.
  // A plain hash still works where the host sets the variable itself.
  const stored = process.env.AUTH_PASSWORD_HASH ?? "";
  const hash = stored.startsWith("$") ? stored : Buffer.from(stored, "base64").toString("utf-8");
  return hash.startsWith("$2") && hasSessionSecret() ? hash : null;
}

/**
 * Browsers throw away Secure cookies that arrive over plain http, so mark the
 * cookie Secure only when the browser itself came by https (its Origin says so
 * even behind a proxy that hides it).
 */
export function sessionOptions(request?: Request): SessionOptions {
  const origin = request?.headers.get("origin") ?? request?.headers.get("x-forwarded-proto");
  return {
    // With the hash in it, a new team password ends every login. An empty one makes iron-session refuse.
    password:    hasSessionSecret() ? `${process.env.SESSION_SECRET}:${process.env.AUTH_PASSWORD_HASH}` : "",
    cookieName:  "sss_session",
    ttl:         7 * DAY, // a copy of the cookie ends with it, too
    cookieOptions: {
      httpOnly: true,
      secure:   origin?.startsWith("https") ?? false,
      sameSite: "lax", // "strict" would show the login page to people who follow a link from an email
      maxAge:   7 * DAY,
    },
  };
}

/** The cookie of a browser that has logged in before. It outlasts the login; see lib/loginAttempts.ts. */
export function knownBrowserOptions(request: Request): SessionOptions {
  const { cookieOptions, password } = sessionOptions(request);
  return {
    password,
    cookieName: "sss_browser",
    ttl: 365 * DAY,
    cookieOptions: { ...cookieOptions, path: "/api/auth/login", maxAge: 365 * DAY },
  };
}
