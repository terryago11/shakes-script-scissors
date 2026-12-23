# Security Policy

## Supported Versions

ShakesScriptScissors is an open-source theatre production tool. Security fixes are applied to the `main` branch only.

| Version | Supported |
|---------|-----------|
| Latest (`main`) | ✅ |
| Older releases | ❌ |

## Reporting a Vulnerability

Please **do not open a public GitHub issue** for security vulnerabilities.

Instead, report by emailing the maintainer directly (see the GitHub profile), or open a [GitHub Security Advisory](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing/privately-reporting-a-security-vulnerability) on this repository.

Include:
- A description of the vulnerability
- Steps to reproduce
- Potential impact

You should receive a response within **7 days**.

---

## Security Posture

### Architecture

ShakesScriptScissors is a **client-side-first** application with a minimal Next.js API layer:

- **No database** — all project data is stored in `localStorage` as JSON.
- **No user accounts** — no registration, no password hashing of user data, no PII stored server-side.
- **No server-side persistence** — the server only holds an in-memory LRU cache of parsed play data (lost on restart).

### API Routes

| Route | Auth required | Notes |
|-------|--------------|-------|
| `GET /api/plays` | Yes, when a password is set | Returns static list of play IDs and titles |
| `GET /api/play/[playId]` | Yes, when a password is set | Returns parsed TEI play data; `playId` validated against allowlist — unknown IDs return 404 |
| `POST /api/export/*` (casting sheet, cue scripts, Line Buddy, Word) | Yes, when a password is set | Returns the file; the body is checked against a schema, and nothing is kept |
| `/api/auth/login`, `/api/auth/me` | No | Log in, and ask whether this browser is logged in |

**Allowlist protection**: The `playId` parameter in `/api/play/[playId]` is validated against the `PLAYS` array in `FolgerClient.ts` before any external request is made. Arbitrary URLs cannot be injected.

**Data source**: Play XML is fetched from [DraCor](https://dracor.org) or a local git submodule. No user-supplied URLs are ever fetched.

### Data Storage

- Project data (cuts, cast, assignments) lives exclusively in the **user's `localStorage`**.
- Data can be exported as `.sss.json` and imported by other users; imports are validated with **Zod** before loading.
- No data is sent to any third-party analytics or tracking service.

### Authentication

The web version asks for a team password (`iron-session` + `bcryptjs`), and every page and API route needs a login, unless `AUTH_DISABLED=true` is set. Without a `SESSION_SECRET` of at least 32 characters nobody can log in, and the login page says what is missing. Guessing is limited in two ways:

- After 10 wrong passwords, a browser or address has to wait 15 minutes.
- Someone who guesses can invent an address for every request. So passwords from browsers that have never logged in are checked one at a time, with a pause of one second after each wrong one, and when 20 are waiting the app asks the others to try again later.

A browser that has logged in before (it keeps the cookie `sss_browser` for a year) does not wait for the others, so guessing cannot keep a team out. While someone keeps sending guesses, though, a new browser may not get its turn. Without a proxy in front of the app, a guesser can also pretend to have a particular address and use up its ten attempts, which stops new browsers at that address for 15 minutes. Behind a proxy, make sure that it passes on `X-Forwarded-For`; otherwise all visitors share one address. A pause is no help for a password that can be guessed in a few thousand tries, such as a play and a year: choose one as the setup guide describes.

The desktop app has no password, and its server answers only to the computer it runs on.

### Dependencies

Dependencies are audited with `npm audit`. Run `npm audit fix` to apply available fixes. As of the most recent review (December 2026), one moderate issue remains in production dependencies: `semver`, used by `electron-updater` to read version numbers from this project's own releases.

### Known Limitations

- `localStorage` data is app-scoped; clearing app data removes all projects. **Always export your projects to `.sss.json` as a backup.**
- The app does not use HTTPS by default in development. For any shared deployment, run behind a TLS-terminating reverse proxy (e.g. nginx, Caddy, Vercel).

---

## License

ShakesScriptScissors is licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) — non-commercial use only, share-alike required.

## Dependency Review

This project uses GitHub Dependabot for automated dependency alerts. See the [Dependabot alerts tab](../../security/dependabot) for the current status.
