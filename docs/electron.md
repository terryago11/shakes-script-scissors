# Electron Desktop App

## Commands

```bash
npm run electron:build    # Full build: next build → cp -rL standalone → esbuild → electron-builder
npm run electron:release  # Same as build, but publishes artifacts to GitHub Releases (needs GH_TOKEN)
npm run electron:dev      # Bundle main.ts with esbuild then open Electron window (spawns next dev on port 47321 automatically)
npm run electron:typecheck # TypeScript type-check electron/main.ts (no emit)
```

> **Prerequisite:** initialise the TEI submodule first (`git submodule update --init`, or clone with `--recursive`). `electron/afterPack.js` copies `shakedracor/tei` into the bundle, so the build fails with `ENOENT` if the submodule is empty. Use Node 22.12 or later.
>
> Builds target the host OS. To build only the host platform's installer explicitly, append the flag, e.g. `npm run electron:build -- --linux`.

## Key Conventions

- **Electron version**: only the three newest major versions get security fixes, and a new one appears about every two months. Before a release, run `npm audit` and move to a supported version. Read [Electron's list of breaking changes](https://github.com/electron/electron/blob/main/docs/breaking-changes.md) for each major version in between, then do the smoke test below.
- **`overrides` in `package.json`**: electron-builder and electron-updater ask for older versions of `tar`, `semver` and `minimatch` that have known security faults, so npm is told to install newer ones. After an update of the two, take the overrides out and run `npm install` and `npm audit`: if it reports nothing, they are no longer needed. After any change to them, build the desktop app and open it, because CI does not.
- Electron 45 needs macOS 13 or later. On macOS 12 the version people already have keeps working, but a newer one does not open.
- `npm install` no longer downloads Electron itself. The first `npm run electron:dev` does, so that one needs the internet.
- `next.config.ts` has `output: "standalone"` for `next build` — required for Electron packaging; do not remove.
- `next build` copies the `.env` of whoever builds the app into the standalone folder. `electron/afterPack.js` leaves it out of the packaged app.
- `next.config.ts` leaves `sharp` and `@img` out of the standalone build. Only `next/image` needs them, and the app does not use it. If a page ever does, take `outputFileTracingExcludes` out.
- `electron:build` creates `.next/standalone-resolved` (a symlink-dereferenced copy via `cp -rL`) before calling electron-builder. This step is necessary because electron-builder's `extraResources` silently strips `node_modules` and `.next` directories; the `afterPack` hook (`electron/afterPack.js`) copies them manually instead.
- `electron/main.ts` is compiled by **esbuild** (not tsc) via `electron:bundle`. esbuild bundles `electron-updater` and all its deps into the single `electron/main.js` output — this is required because `electron-builder.yml` excludes `node_modules` from the ASAR. `tsconfig.electron.json` is type-check-only (`noEmit: true`).
- `electron/main.js` (bundled from `main.ts`) and `dist-electron/` are gitignored.
- The server listens on `127.0.0.1:47321`, so other computers cannot reach it, but the window opens `http://localhost:47321`. Do not change that address: saved projects belong to it in the browser storage, and would seem lost under another one.
- Only one copy of the app runs at a time (`requestSingleInstanceLock`). Opening it again brings the first window to the front.
- The spelling checker has no languages on Windows and Linux, because it would download its dictionaries from Google. macOS has its own.
- If the server cannot start (for example because the port is taken), the app shows an error box and quits.
- While something in the window is not saved, the page objects to being closed (`useAskBeforeUnload`). Electron would then keep the window open without a word, so `will-prevent-unload` in `main.ts` puts the question: Stay or Leave. "Restart now" closes the window first and installs only when it has closed.
- `electron:dev` keeps its projects in a separate folder (`…-dev`), so it does not open those of the installed app.
- `.sss.json` is not registered as a file type. Windows looks only at the last part of a file name (`.json`), so registering it had no effect.
- Icons live in `electron/assets/` — `icon.icns` (macOS) and `icon.png` (Linux). There is no `icon.ico`, so electron-builder makes the Windows icon from `icon.png`. Regenerate from `icon.svg` via `bash scripts/generate-icons.sh` (uses macOS built-ins; `brew install imagemagick` for `.ico`).
- Auto-updates: `electron-updater` checks for new GitHub Releases on startup (production only).
  - **Windows**: downloads the new installer in the background; shows "Restart now / Later" dialog when done — dialog includes release notes when provided by the GitHub Release; title bar shows download progress (`Downloading update X%`) while downloading. "Restart now" closes the app and shows the installer's window; after "Later" it installs silently when the app is closed.
  - **macOS**: app is not code-signed, so Squirrel.Mac rejects unsigned installs. Instead, shows "Version X.X.X is available" dialog with a "Download" button that opens the GitHub Releases page. User manually installs the new `.dmg`.
  - **Linux (AppImage)**: same flow as Windows (background download, "Restart now / Later" dialog). Auto-update only applies when running the `.AppImage` itself, not the unpacked `linux-unpacked/` build.
  - Logs: macOS → `~/Library/Logs/shakes-script-scissors/main.log`; Windows → `%APPDATA%\shakes-script-scissors\logs\main.log`; Linux → `~/.config/shakes-script-scissors/logs/main.log`.

## Smoke Test

1. `npm run electron:build` → open `dist-electron/ShakesScriptScissors-<version>-arm64.dmg` → drag to Applications.
2. Launch — play selector should appear, no login prompt (auth disabled in desktop build).
3. Check auto-update: open the log file (see "Logs" above). Expect `[updater] checking for update`, then `[updater] up to date` or an error such as 404 (no release yet). Both are fine.
4. Click the Dock icon several times while the app starts — only one window should open. Minimise it and open the app again — the same window should come back.
5. Projects saved in the previous version should still be listed on the first page.
6. In Auditions, change an actor and close the window — the app should ask "Leave without saving?". Stay keeps the window and the change; Leave closes it.
7. Cmd+Q should exit cleanly (in `electron:dev`, the `will-quit` handler ends the Next.js server).

**Linux:** `npm run electron:build -- --linux` → `chmod +x dist-electron/ShakesScriptScissors-<version>.AppImage` → run it. Ubuntu 22.04+ needs `libfuse2` (`sudo apt install libfuse2`) to run AppImages. As of v1.2.1 this was verified headless (build succeeds, bundled Next.js server starts) but not on a real desktop; do the manual check before announcing Linux support.

## Publishing a Release

Releases are built by the `release.yml` GitHub Actions workflow, triggered by any `v*` tag. Do **not** run `electron:release` locally.

1. Change the version on a branch, and merge it into `main` with a pull request like any other change:

   ```bash
   npm version --no-git-tag-version patch   # or minor / major; changes package.json and package-lock.json
   ```

   Without `--no-git-tag-version`, npm also makes a tag, on a commit that never reaches `main`: pull requests are squashed.

   Then tag the merged commit. The tag starts the workflow:

   ```bash
   git checkout main && git pull
   git log --oneline -1                     # is this the commit to release?
   git tag v<x.y.z> && git push origin v<x.y.z>
   ```

2. The workflow builds macOS (arm64 + x64 DMG + ZIP), Windows (NSIS wizard installer, `oneClick: false`) and Linux (AppImage) in parallel and uploads artifacts as a draft release.
3. Go to the repo's **Releases page**, open the draft, and click **Publish release** — this makes auto-update live for existing users.

> The macOS `.zip` target is required alongside `.dmg` — `electron-updater` needs it to detect the update (even though it can't install it automatically on unsigned builds).
