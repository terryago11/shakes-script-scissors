<p align="center">
  <img src="docs/shakespeare.svg" width="80" alt="Shakespeare mascot" />
</p>

# ShakesScriptScissors ✂

[![CI](https://github.com/terryago11/shakes-script-scissors/actions/workflows/ci.yml/badge.svg)](https://github.com/terryago11/shakes-script-scissors/actions/workflows/ci.yml)
[![License: CC BY-NC 3.0](https://img.shields.io/badge/License-CC_BY--NC_3.0-lightgrey.svg)](https://creativecommons.org/licenses/by-nc/3.0/)
[![Vibe coded with Claude Code](https://img.shields.io/badge/vibe_coded_with-Claude_Code-blueviolet)](https://claude.ai/code)
[![Latest Release](https://img.shields.io/github/v/release/terryago11/shakes-script-scissors?label=download&color=blue)](https://github.com/terryago11/shakes-script-scissors/releases/latest)
[![Platforms](https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux%20(untested)-lightgrey)](https://github.com/terryago11/shakes-script-scissors/releases/latest)

A tool for directors and dramaturgs to cut Shakespeare scripts for production. Load any of the 38 Folger texts of Shakespeare plays, edit (cut, insert, change speech titles, etc.), track before/after line/word counts and estimated running time, manage multiple cut versions, handle double-casting, export actor cue scripts, and see charts and stats on your cut — all from the app with no account required.

<p align="center">
  <img src="docs/demo.gif" width="800" alt="A 23-second clip: open Hamlet, cut lines and a whole speech, watch the line count and running time fall, find the smallest cast, and read a cue script" />
</p>

<table>
  <tr>
    <td width="50%"><a href="docs/USER_GUIDE.md#1-the-script-editor"><img src="docs/images/script.webp" alt="The Script page of Macbeth, Act 2, Scene 2, with cut speeches struck through and the counts beside them" /></a><br />Cut, and see what is left</td>
    <td width="50%"><a href="docs/USER_GUIDE.md#7-casting-and-doubling"><img src="docs/images/casting.webp" alt="The Casting page: a card for each character with the actor who plays the part and what else that actor could play" /></a><br />Cast the play, with actors who double</td>
  </tr>
  <tr>
    <td width="50%"><a href="docs/USER_GUIDE.md#tab-3--charts"><img src="docs/images/presence.webp" alt="The Presence chart: a row for each character, with a mark wherever in the play they speak" /></a><br />See who speaks when</td>
    <td width="50%"><a href="docs/USER_GUIDE.md#cue-scripts"><img src="docs/images/cue-script.webp" alt="The cue script of the actor who plays Lady Macbeth and Lady Macduff" /></a><br />Give each actor a cue script</td>
  </tr>
</table>

> **Entirely vibe-coded with [Claude Code](https://claude.ai/code).** Every line of code in this project was written by Claude — no manual coding, just conversation and iteration.

---

## Download

The easiest way to use ShakesScriptScissors is to install the native desktop app. No terminal or Node.js required.

**→ [Download the latest release](https://github.com/terryago11/shakes-script-scissors/releases/latest)**

| Platform | File to download |
|----------|-----------------|
| macOS (Apple Silicon: M1 or later), 13 or later | `ShakesScriptScissors-<version>-arm64.dmg` |
| macOS (Intel), 13 or later | `ShakesScriptScissors-<version>.dmg` |
| Windows | `ShakesScriptScissors-Setup-<version>.exe` |
| Linux (**untested**) | `ShakesScriptScissors-<version>.AppImage` |

### macOS
1. Open the `.dmg` file and drag **ShakesScriptScissors** to your Applications folder.
2. **First launch of each version**: macOS will block the app because it is not code-signed. On macOS 15 or later, try to open it once and close the message. Then open **System Settings → Privacy & Security**, scroll down and click **Open Anyway**. On macOS 13 or 14, right-click (or Control-click) the app in Finder → **Open** → **Open**. You need to do this once for each version you install.

### Windows
1. Run the `.exe` installer. An install wizard will guide you through the setup and create desktop and Start Menu shortcuts.
2. **First launch only**: Windows SmartScreen may show a warning. Click **More info** → **Run anyway**.
3. To open a `.sss.json` project file, start the app and click **Open Project**.
4. To uninstall: **Settings → Apps → Installed apps**, click the three dots beside ShakesScriptScissors, then **Uninstall**. In Windows 10 the page is called **Apps & features**.

### Linux

> **Untested:** the Linux AppImage builds and its bundled server starts, but it has not yet been tested on a real desktop. Please report problems via GitHub issues.

1. Make the AppImage executable: `chmod +x ShakesScriptScissors-<version>.AppImage`
2. Run it: `./ShakesScriptScissors-<version>.AppImage`
3. On Ubuntu 22.04 and later, AppImages need FUSE 2 to start: `sudo apt install libfuse2`.

The desktop app runs the same Next.js server locally — no internet connection required after install (play texts are bundled). Authentication is disabled in the desktop build; the play selector opens directly.

**Network access**: The built-in server answers only to your own computer (`localhost`). The app uses the internet only to look for new versions and, on Windows and Linux, to download them. If your computer still asks about network access on first launch, click **Allow**.

---

## Documentation

| Guide | For |
|-------|-----|
| [`docs/GETTING_STARTED.md`](docs/GETTING_STARTED.md) | First-time users — open a play, make a cut, assign an actor, export a cue script |
| [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md) | Full feature walkthrough — cutting, casting, dashboard, export |
| [`docs/FEATURES.md`](docs/FEATURES.md) | Scannable feature reference — every feature in tables |
| [`docs/SETUP.md`](docs/SETUP.md) | Step-by-step setup for non-technical users (no coding experience needed) |
| [`docs/architecture.md`](docs/architecture.md) | Component layout, TEI parsing, engine internals |
| [`docs/CHANGELOG.md`](docs/CHANGELOG.md) | History of completed feature groups |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | Planned and deferred features |
| [`docs/electron.md`](docs/electron.md) | Building, testing and releasing the desktop app (for contributors) |
| [`docs/live-site.md`](docs/live-site.md) | How a new version of the web app gets online (for whoever looks after the site) |
| [`CLAUDE.md`](CLAUDE.md) | Architecture overview, data models, conventions (for contributors) |

---

## Developer Setup

> Use this if you want to develop, self-host, or contribute. Most users should [download the desktop app](#download) instead.

Requires Node.js 22.12 or later, for example through [nvm](https://github.com/nvm-sh/nvm).

```bash
# 1. Install dependencies
nvm install 22   # 22.12 or later
npm install

# 2. Check out the Shakespeare TEI corpus (37 plays, ~15MB)
git submodule update --init

# 3. Start the dev server
npm run dev
# → http://localhost:3000
```

The dev server only works on the computer it runs on. To let a team use the app, build and start it instead, with a password (see [Authentication](#authentication)):

```bash
npm run build   # once, and after every update
npm start       # → http://localhost:3000, and the network address it prints
```

---

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server at http://localhost:3000, for this computer only |
| `npm run build` | Production build |
| `npm start` | Start the production build at http://localhost:3000, also for other computers on the network |
| `npm run lint` | ESLint check |
| `npm run validate` | Check the text of all 38 plays and report line and character counts |
| `npx tsc --noEmit` | TypeScript type check |
| `npm test` | Unit tests |
| `npm run electron:typecheck` | TypeScript type check of the desktop app |

---

## Tech Stack

**Next.js 16** App Router · **TypeScript** · **Tailwind CSS v4** · TEI data from [shakedracor](https://github.com/dracor-org/shakedracor) (Folger Shakespeare Library) · `localStorage` storage (no database — ephemeral; export `.sss.json` backups regularly)

---

## Updating Play Texts

The play texts come from two maintained scholarly sources. DraCor periodically publishes corrections — fixing speech attributions, rewording stage directions, updating character names — based on ongoing editorial review of the Folger editions. The Folger Digital Texts are similarly a living edition. You would pull an update if you notice a speech wrongly attributed, a stage direction that seems incorrect, or if a correction has been announced. You do not need to update regularly — the texts are stable — but it is worth checking if something in the script looks wrong.

**DraCor plays (37 of 38)** — pull the submodule:

```bash
git submodule update --remote shakedracor
git add shakedracor
git commit -m "chore: update DraCor submodule"
```

**The Two Noble Kinsmen (Folger source)** — re-download and re-normalize whenever the Folger Digital Texts are updated:

```bash
curl -L -o /tmp/TNK.zip https://flgr.sh/txtfssTNKxml
unzip -o /tmp/TNK.zip -d /tmp/TNK_extracted
python3 scripts/normalize-folger-tei.py /tmp/TNK_extracted/the-two-noble-kinsmen_XML_FolgerShakespeare/TNK.xml tei/the-two-noble-kinsmen.xml
git add tei/the-two-noble-kinsmen.xml && git commit -m "chore: update TNK from Folger"
```

Both updates should be done together whenever play texts are refreshed. Then run `npm test`. A changed text needs new entries in `CHANGED_SPEECHES` (see [`CLAUDE.md`](CLAUDE.md)), or cuts in saved projects land on other words.

---

## Authentication

By default the app requires a team password at login (set via `SESSION_SECRET` and `AUTH_PASSWORD_HASH` in your `.env` file — see [docs/SETUP.md](docs/SETUP.md) for setup instructions).

**For local-only use**, you can skip authentication entirely by adding one line to your `.env` file:

```
AUTH_DISABLED=true
```

This bypasses the login gate and is safe when only running on `localhost`. Do **not** set this if the app is reachable from the network or hosted publicly — anyone could then use it. (Nobody sees your projects that way: they stay in your own browser.)

---

## Known Limitations

**Song/dance duration is show-level only** — extra minutes assigned to a song or dance SD (via `+ time` in Dashboard → Scenes & Pauses) are added to the total show running time and each scene's duration in the Scenes & Pauses dashboard. They are *not* attributed to individual characters in the per-character stage-time panel, because the text does not say who takes part in them. Treat song/dance durations as a show-level time budget.

---

## For contributors

See [`CLAUDE.md`](./CLAUDE.md) for architecture overview, data flow, type system, and development conventions.

The app is licensed under [CC BY-NC 3.0](./LICENSE): free for non-commercial use with attribution.

So are all play texts, under the same [CC BY-NC 3.0](https://creativecommons.org/licenses/by-nc/3.0/): 37 plays from DraCor, based on the Folger editions, and *The Two Noble Kinsmen* from the Folger Digital Texts.

The 1602 theme uses the fonts IM Fell English and IM Fell English SC (Igino Marini) and UnifrakturMaguntia (j. 'mach' wust and Peter Wiegel). They come with the app under the [SIL Open Font License 1.1](https://openfontlicense.org/).
