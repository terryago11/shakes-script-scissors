import type { SessionOptions } from "iron-session";

const DAY = 60 * 60 * 24; // in seconds

export interface SessionData {
  isLoggedIn: boolean;
}

export interface KnownBrowser {
  id: string;
}

/**
 * Browsers throw away Secure cookies that arrive over plain http, so mark the
 * cookie Secure only when the browser itself came by https (its Origin says so
 * even behind a proxy that hides it).
 */
export function sessionOptions(request?: Request): SessionOptions {
  const origin = request?.headers.get("origin") ?? request?.headers.get("x-forwarded-proto");
  return {
    password:    process.env.SESSION_SECRET!,
    cookieName:  "sss_session",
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
