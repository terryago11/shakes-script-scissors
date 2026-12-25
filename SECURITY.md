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
- **No user accounts** — no registration, no password hashing of user data, no personal data written to the server's disk.
- **No server-side persistence** — in memory, until it restarts, the server holds the parsed play texts and, for each network address or browser that sent a wrong password, how many there were (a count applies for 15 minutes). Nothing from a project is kept.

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

A browser that has logged in before (it keeps the cookie `sss_browser` for a year) does not wait for the others, so guessing cannot keep a team out. A new password makes every browser new once. While someone keeps sending guesses, though, a new browser may not get its turn. Without a proxy in front of the app, a guesser can also pretend to have a particular address and use up its ten attempts, which stops new browsers at that address for 15 minutes. Behind a proxy, make sure that it passes on `X-Forwarded-For`; otherwise all visitors share one address. A pause is no help for a password that can be guessed in a few thousand tries, such as a play and a year: choose one as the setup guide describes.

A login lasts 7 days and ends when the team password changes. There is no button to log out: to end the login on one computer, delete the cookies of the site there.

A flood of long requests can still use up the memory of the server, because Next.js keeps up to 4 MB of each one before the login is checked (`proxyClientMaxBodySize` in `next.config.ts`). The host then starts the app again. No project is lost, because the server has none.

The desktop app has no password, and its server answers only to the computer it runs on.

### The Live Site

GitHub builds the web version and puts it on a public branch, from which the web host takes it. [docs/live-site.md](docs/live-site.md) says what keeps that safe.

### Dependencies

Dependencies are audited with `npm audit`. Run `npm audit fix` to apply available fixes. As of the most recent review (25 December 2026) it reports nothing. For `tar`, `semver` and `minimatch` this takes the `overrides` in `package.json`; `docs/electron.md` says why.

### Known Limitations

- `localStorage` data is app-scoped; clearing app data removes all projects. **Always export your projects to `.sss.json` as a backup.**
- The app itself serves only plain HTTP, with `npm start` as well as in development. On your own network, the team password, the login cookie and the cuts and cast sent for an export therefore travel unencrypted. On the internet, always run the app behind a TLS-terminating reverse proxy (e.g. nginx, Caddy, Vercel).

---

## License

ShakesScriptScissors is licensed under [CC BY-NC 3.0](https://creativecommons.org/licenses/by-nc/3.0/) — non-commercial use only, with attribution.

## Dependency Review

This project uses GitHub Dependabot for automated dependency alerts. Only the maintainers can open the [list of alerts](../../security/dependabot); everyone else can run `npm audit` to see the current status.
