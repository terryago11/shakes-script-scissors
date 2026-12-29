# Electron Desktop App

## Commands

```bash
npm run electron:build    # Full build: next build → cp -rL standalone → esbuild → electron-builder
npm run electron:dev      # Bundle main.ts with esbuild then open Electron window (spawns next dev on port 47321 automatically)
npm run electron:typecheck # TypeScript type-check electron/main.ts (no emit)
```

> **Prerequisite:** initialise the TEI submodule first (`git submodule update --init`, or clone with `--recursive`). `electron/afterPack.js` copies `shakedracor/tei` into the bundle, so the build fails with `ENOENT` if the submodule is empty. Use Node 22.12 or later.
>
> Builds target the host OS. To build only the host platform's installer explicitly, append the flag, e.g. `npm run electron:build -- --linux`.

## Key Conventions

- **Electron version**: only the three newest major versions get security fixes, and a new one appears about every two months. Before a release, run `npm audit` and move to a supported version. Read [Electron's list of breaking changes](https://github.com/electron/electron/blob/main/docs/breaking-changes.md) for each major version in between, then do the smoke test below.
- **`overrides` in `package.json`**: electron-builder and electron-updater ask for older versions of `tar`, `semver` and `minimatch` that have known security faults, so npm is told to install newer ones. After an update of the two, take the overrides out and run `npm install` and `npm audit`: if it reports nothing, they are no longer needed. After any change to them, look at the run of `release.yml`: it builds the desktop app and opens it.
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
- **Signature on the Mac**: the app has no Apple certificate, so macOS blocks it once for each version, and people have to click **Open Anyway**. `identity: "-"` in `electron-builder.yml` signs it without a certificate. Do not take it out: macOS calls an app from the internet whose signature does not fit "damaged", and then there may be no **Open Anyway**. An app that you built on your own computer opens either way, so only a download shows whether this works.
- Icons live in `electron/assets/` — `icon.icns` (macOS) and `icon.png` (Linux). There is no `icon.ico`, so electron-builder makes the Windows icon from `icon.png`. Regenerate from `icon.svg` via `bash scripts/generate-icons.sh` (uses macOS built-ins; `brew install imagemagick` for `.ico`).
- Auto-updates: `electron-updater` checks for new GitHub Releases on startup (production only).
  - **Windows**: downloads the new installer in the background; shows "Restart now / Later" dialog when done, with the text of the GitHub Release; title bar shows download progress (`Downloading update X%`) while downloading. "Restart now" closes the app and shows the installer's window; after "Later" it installs silently when the app is closed.
  - **macOS**: the app has no Apple certificate, so Squirrel.Mac rejects unsigned installs. Instead, shows "Version X.X.X is available" dialog with a "Download" button that opens the GitHub Releases page. User manually installs the new `.dmg`.
  - **Linux (AppImage)**: same flow as Windows (background download, "Restart now / Later" dialog). Auto-update only applies when running the `.AppImage` itself, not the unpacked `linux-unpacked/` build.
  - Logs: macOS → `~/Library/Logs/shakes-script-scissors/main.log`; Windows → `%APPDATA%\shakes-script-scissors\logs\main.log`; Linux → `~/.config/shakes-script-scissors/logs/main.log`.

## Smoke Test

1. In the version you have, save every project as a file: **Save all** on the home page, or in 1.2.1, which saves only ten at a time, **Save** beside each one. The new version may convert a project as soon as you open it, and then there is no way back to the old one.
2. Download the installers of a run of `release.yml` **with a browser** (see "Publishing a Release"), open `ShakesScriptScissors-<version>-arm64.dmg` and drag the app to Applications. Open it the way the README says. If macOS calls it "damaged", do not release it.
3. Launch — play selector should appear, no login prompt (auth disabled in desktop build).
4. Check auto-update: open the log file (see "Logs" above). Expect `[updater] checking for update`, then `[updater] up to date` or an error such as 404 (no release yet). Both are fine.
5. Click the Dock icon several times while the app starts — only one window should open. Minimise it and open the app again — the same window should come back.
6. Projects saved in the previous version should still be listed on the first page.
7. In Auditions, change an actor and close the window — the app should ask "Leave without saving?". Stay keeps the window and the change; Leave closes it.
8. Cmd+Q should exit cleanly (in `electron:dev`, the `will-quit` handler ends the Next.js server).

**Linux:** `npm run electron:build -- --linux` → `chmod +x dist-electron/ShakesScriptScissors-<version>.AppImage` → run it. Ubuntu 22.04+ needs `libfuse2` (`sudo apt install libfuse2`) to run AppImages. As of v1.2.1 this was verified headless (build succeeds, bundled Next.js server starts) but not on a real desktop; do the manual check before announcing Linux support.

## Publishing a Release

The workflow `release.yml` builds the installers on GitHub, for macOS (Apple and Intel chips), Windows and Linux. On each of the three systems it then starts the packed app, looks at its window, opens every play and makes a PDF (`scripts/check-desktop-app.mjs`). On the Mac it does so with both apps, the one for Intel chips by way of Rosetta. It does not open the installers themselves. What happens after that depends on what started it:

| Started by | What comes out |
|---|---|
| A pull request that changes the version, the packages or something of the desktop app | Installers to try, at the foot of the page of the run, for 7 days. Nothing is published |
| **Run workflow** on the page [Actions → Release](https://github.com/terryago11/shakes-script-scissors/actions/workflows/release.yml) | The same |
| A tag such as `v1.4.1` | A draft release with the installers |

To make a release:

1. On a branch, change the version and write `docs/release-notes.md` anew:

   ```bash
   npm version --no-git-tag-version patch   # or minor / major; changes package.json and package-lock.json
   ```

   Without `--no-git-tag-version`, npm also makes a tag, on a commit that never reaches `main`: pull requests are squashed.

   Keep the notes to about ten lines, for people who use the app. The app shows them in the window that offers the update, and with a long text the buttons of that window are off the screen. Keep the form of the releases before:

   - The line `## What's new in v<version>`, then a `###` heading for each part of the app, with points such as `- **Suggest** — shows which costume changes are too short`.
   - Above that line, only what people have to do before they update. Leave it out when there is nothing.
   - No downloads. The workflow puts the title, the table of downloads and how to open the app in by itself, between the warning and the news.

   When `PROJECT_VERSION` has changed, say that nobody should open a converted project in an older version. Versions up to 1.4.1 open it without a warning, and some cuts can then be on other words.

2. Open a pull request. When the installers are ready, download the one for your computer, and go through the smoke test above. Then merge.

3. Tag the merged commit:

   ```bash
   git checkout main && git pull
   git log --oneline -1                     # is this the commit to release?
   git tag v<x.y.z> && git push origin v<x.y.z>
   ```

4. Wait until the run is green, about ten minutes. The draft is then on the [Releases page](https://github.com/terryago11/shakes-script-scissors/releases), and nobody else can see it yet. It has 14 files. Read it, and click **Publish release**. From then on, everyone who opens the app is offered the update.

If the run fails, there is no draft: **Re-run failed jobs** tries again. If it says that the version or the notes do not fit, correct them with a new pull request, delete the tag, and go on at step 3. If it says that there is a release already, an earlier run was cancelled: delete that draft, then use **Re-run failed jobs**. When the tag is on the wrong commit, delete the draft, then the tag (`git push --delete origin v<x.y.z>` and `git tag -d v<x.y.z>`), and begin again at step 3. Never do that after publishing: give out a new version instead.

**What keeps this safe:** only the job **Make the draft release** may write to the repository. It gets a key from GitHub that ends with the job, and it runs nothing out of the app or its packages. The builds have no key, and do not use the store of packages that other workflows fill.

> - Each installer has to have the name that the file `latest….yml` beside it says, or the app does not find its update. GitHub changes spaces in names, so `electron-builder.yml` gives the Windows installer a name without them. The check stops when a name or a checksum does not fit.
> - The macOS `.zip` files are for updates that install themselves. The app does not do that on the Mac, because it would need an Apple certificate.
