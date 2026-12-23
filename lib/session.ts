import type { SessionOptions } from "iron-session";

export interface SessionData {
  isLoggedIn: boolean;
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
      maxAge:   60 * 60 * 24 * 7, // 7 days in seconds
    },
  };
}
