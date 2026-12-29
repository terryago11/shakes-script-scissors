# shakes-script-scissors

A web tool for interactively cutting Shakespeare scripts for production. Directors and dramaturgs can load any play, mark cuts, track before/after line counts, manage multiple cut iterations, assign actors to roles (double-casting), and export individual actor cue scripts.

## Dev Commands

```bash
npm run dev      # Start dev server at http://localhost:3000
npm run build    # Production build
npm start        # Serve the build, also to other computers on the network (npm run dev works on localhost only)
npm run lint     # ESLint check
npx tsc --noEmit # TypeScript check (no build output)
npm test                    # Unit tests (SEEDS=2000 npm test tries many more random edits)
npm run validate            # Checks the text of all 38 plays
npm run electron:typecheck  # TypeScript check of the desktop app
node scripts/screenshots.mjs # Takes the pictures in docs/images again (see the top of the file)
```

CI runs these checks on every push to `main` and on pull requests to it. `release.yml` also builds the desktop app and starts it (`scripts/check-desktop-app.mjs`), when a pull request changes `package.json` or something of the desktop app.

Node 22.12 or later must be loaded via nvm: `source ~/.nvm/nvm.sh && nvm use 22`

## Electron Desktop App

See [docs/electron.md](docs/electron.md) for commands, conventions, smoke test, and release steps.

## Auth Middleware

The app uses iron-session for password auth (`middleware.ts` at the project root). **Critical convention:**

- The file **must** be named `middleware.ts` (not `proxy.ts` or anything else)
- The exported function **must** be named `middleware` (or `default`)
- Next.js only recognises middleware by filename + export name; a misnamed file/export silently breaks all routes (every page returns 404, including `/login` itself)

If you ever see all routes returning 404 with a redirect loop to `/login`, check that `middleware.ts` exists at the project root with `export async function middleware(...)`. Do **not** rename it to `proxy.ts` — this was tried twice and broke the app both times.

**Disabling auth** (`AUTH_DISABLED=true` in `.env`): the middleware returns `NextResponse.next()` immediately; the `/api/auth/me` and `/api/auth/login` routes return `{ isLoggedIn: true }` / `{ ok: true }` without touching iron-session. `app/login/page.tsx` is a **server component** that calls `redirect("/")` when the flag is set — the client form lives in `app/login/LoginForm.tsx`. Do not add `"use client"` to `page.tsx`; it must stay a server component to read the env var at render time. Keep its `export const dynamic = "force-dynamic"` too: without it the build saves the page with the value from build time, and `/login` can redirect to `/` for ever.

**Password hash**: `AUTH_PASSWORD_HASH` in `.env` must be base64 (it starts with `JDJ`), because Next.js replaces `$...` inside `.env` values. The command is in `docs/SETUP.md`, Step 8.

## The Live Site

Hostinger puts every push to one branch online by itself, and the version before it stays online when that fails. Which branch is a setting there, see [docs/live-site.md](docs/live-site.md). A merge to `main` is a release of the web version either way. Only with `live`, a merge that changes nothing the site uses, such as the documentation, the desktop app or the tests, is none (the list is in the job `publish` of `ci.yml`). Look at the deployment in Hostinger after a merge, and at the version at the foot of the home page.

**Branch `live`**: CI builds and packs the app (`scripts/live-copy.mjs`), tries it (`scripts/check-live-copy.mjs`), and after a merge puts it on that branch. Hostinger only runs `npm install` and starts `server.js`. Never push to `live` by hand.

- A new file or folder that the app reads by its path has to be in the list `parts` of `live-copy.mjs`, even when the standalone build has it. Only the files of npm packages come by themselves, through `npm install`.
- The branch is public. Next.js puts keys into every build that lead past `middleware.ts`, the only login check. `live-copy.mjs` makes them useless and stops when something else looks like a key, and `check-live-copy.mjs` tries the one that opens the site. Never publish a build any other way.
- In `ci.yml`, the job `pack` installs without `devDependencies` and without the `cache` of `setup-node`, which the job `check` can write, and the job `publish`, which may write to the repository, runs nothing out of the packed app (no `node`, no git hooks). Keep it so: bad code in one of 500 development packages could otherwise reach the site or the repository.

**Branch `main`**: Hostinger builds the app itself. Keep this possible, as the way back:

- It runs `npm install` without `devDependencies`, then `npm run build`. Whatever the build needs, types included, belongs in `dependencies`.
- It starts `server.js` of the standalone build, not `app.js`.
- It renames `next.config.ts` and puts a file of its own in front, which exports `{ ...ours, output: "standalone" }`. Ours has to stay an object: of a function, that copies nothing.
- The build cannot open network connections to its own computer (`127.0.0.1`). To try a build here, make the same wrapper in a copy of the project and run `unshare -rn npm run build`.
- It does not fetch the submodule, so the site then reads 37 plays from dracor.org while people use it.

## Gotchas

`gotchas.md` at the project root is a **persistent, append-only error log**.

- **When to add**: Any time a mistake is made during a session — wrong assumption, broken convention, silent failure, etc. — add a one-line summary to `gotchas.md`. Never delete entries.
- **When to review**: At the start of every session, when auditing code, when verifying/finishing a feature group, and when troubleshooting unexpected behaviour.

## Updating Play Texts

**DraCor plays (37 of 38)**: Pull the submodule.
```bash
cd shakedracor && git pull origin main && cd ..
git add shakedracor && git commit -m "chore: update DraCor submodule"
```

**The Two Noble Kinsmen (Folger source)**: TNK is not in DraCor — its normalized XML lives in `tei/` in the main repo (not in the shakedracor submodule, which is a read-only external repo). Check for updates at the `folgerSource` URL in `FolgerClient.ts`, then re-run the normalizer.
```bash
curl -L -o /tmp/TNK.zip https://flgr.sh/txtfssTNKxml
unzip -o /tmp/TNK.zip -d /tmp/TNK_extracted
python3 scripts/normalize-folger-tei.py /tmp/TNK_extracted/the-two-noble-kinsmen_XML_FolgerShakespeare/TNK.xml tei/the-two-noble-kinsmen.xml
git add tei/the-two-noble-kinsmen.xml && git commit -m "chore: update TNK from Folger"
```
Both updates should be done together. The normalizer stops if any letter of the play would be lost. A changed text needs new entries in `CHANGED_SPEECHES`, like a parser change.

## Pictures in the Documentation

`scripts/screenshots.mjs` takes every picture in `docs/images` from the running app, with the example project `docs/macbeth-on-tour.sss.json`. After a change to what a page looks like, take its picture again, look at it, and check that the words in its `alt` text (numbers too) still fit. A new picture gets an entry in `shots` there; do not make pictures by hand.

## Videos

`scripts/videos` has one folder for each of the twelve videos about the app, and `kit.mjs`, which they share. How to film is in its [README](scripts/videos/README.md). The scripts look for buttons and texts of the app by name, and no check runs them: after a change to what a video shows, film that scene again and look at it.

## Architecture

**Stack**: Next.js 16 App Router · TypeScript · Tailwind v4 · fast-xml-parser  
**Storage**: Browser `localStorage` + JSON file export/import (no database)  
**Data source**: the TEI files in `shakedracor/tei` and `tei/`; the DraCor API (`https://dracor.org/api/v1/corpora/shake/plays/{slug}/tei`) only when a file is missing

## Key Files

| Path | Purpose |
|------|---------|
| `lib/folger/FolgerClient.ts` | Reads the TEI XML from the local files, or from DraCor when one is missing; `PLAYS` array maps `id` → `slug` |
| `lib/folger/TeiParser.ts` | Parses TEI XML into `Play` domain objects. `CORRECTED_WHO` lists the few speeches and directions whose names are wrong in the source, `CORRECTED_WORDS` the few wrong words, and `UNNAMED_SPEAKERS` who says the four speeches that have no speaker there |
| `lib/folger/prefaces.ts` | What was printed in front of a play without being part of it (*Troilus and Cressida*). `PrefaceBlock` on the script page shows it, and nothing else uses it |
| `lib/folger/PlayCache.ts` | `loadPlay(playId)` — fetches, parses and caches a play (server-side LRU) |
| `lib/cuts/sceneUnits.ts` | `resolveScene(scene, cut, castList)` — **the only place that decides what is cut, what words are left and who speaks**. It remembers the last cut, so never change a cut or its result in place. Engines read this; never read `cutMap`, `lineCutMap`, `speechEdits` or `speechReassignments` yourself. A line left with only punctuation counts as cut. `LineCounter` numbers the lines of a scene; use it wherever a line number is shown |
| `lib/cuts/scriptView.ts` | `buildSceneView(scene, cut, castList)` — a scene as people read it: names ("ALL" when a speech was given to everyone on stage), "cont.", line numbers, songs, dividers; `marked` has the names where changes are shown (old one struck, new one added). Used by the editor and every script export. `pairViews` lines up two cuts for side by side |
| `lib/cuts/applyEdits.ts` | `applyEditsToLine` — what the word edits of a line leave of it. **The only place that works out the spaces around added words**: they are saved trimmed, and words saved with a space at either end come from older versions. It also gives their order, and `nearestGap` the place where a click adds words. Change them only with `setWords` and `removeWords` in `editCut.ts`, which identify them by the saved object itself |
| `lib/cuts/presence.ts` | `buildPresence` — where each speech, act line and act heading of the Presence chart stands, in the order the cut plays the scenes. `Line.ftln` is no use for places: the numbers in the source are not in order everywhere |
| `components/LineCounts/CountChange.tsx` | The before/after count ("11 / 13 −15%") of each actor and character in the counts panel, and of the act and scene headings on the script page: red for less, green for more. The total at the top of the panel (`LineCountPanel.tsx`) and the count beside a speaker's name (`SpeechBlock.tsx`) do not use it |
| `lib/cuts/editCut.ts` | Every edit to a cut as a pure `(cut, …) => cut` function. Returns the same object when nothing changes, so the store adds no undo step. An override that equals the play is deleted, not stored. `insertItem` and `removeInserted` take the scene's expanded units, because each inserted item is saved as following the one right before it on screen, or `sceneTop()` |
| `lib/cuts/scriptIndex.ts` | `buildSearchIndex` and `findInScript` (Find), `splitAtMatches` (the words to mark), and `buildEditIndex` (edit navigation; what equals the play is not an edit), built from the scene view |
| `lib/cuts/onStage.ts` | `StageTracker` and `stageMovements` — who is on stage: entrances and exits decide; no entrance in a scene means on from its start, no exit means on until its end (rules in `docs/architecture.md`, "Stage Time Engine"). `speakersOffStage` lists people who speak from off stage |
| `lib/cuts/CutEngine.ts` | Pure fn: `(Play, Cut, assignments, actors)` → `LineCounts` |
| `lib/cuts/StageTimeEngine.ts` | `computeStageTime` — on-stage time for each character, running time for each scene and part (`byScene`), warnings. Also `computeActorTime` (on-stage time for each actor, each moment once), `findMissingDirections` (who has no written entrance or exit in a scene; always warn about these), `computePairwiseSharedMinutes` (shared time, for doubling), `computeOnStageByScene` (On Stage sidebar) |
| `lib/cuts/CueScriptBuilder.ts` | Builds per-actor cue scripts from cut play |
| `lib/cuts/CastingUtils.ts` | `computeDoublingLimits` — why two characters should not share an actor; `suggestMinimumCast` → `SuggestResult` (graph colouring that keeps `alreadyCast` in place, then merging, and moving single parts to where they cost least, or splitting to reach `desiredActorCount`, which counts all actors; characters of one name share an actor where that breaks no limit and costs no extra actor); `fullyCutCharacters(play, cut)` (**the only rule for "gone"**: a speech, entrance or exit in the play and none left in the cut; ask it wherever someone gone should not show); `needNoActor` (gone, or marked for removal); `charactersToCast` (who needs an actor: ask it wherever "not cast" is shown, because silent groups have no card on the Casting page) |
| `lib/cuts/SceneSubdivisionUtils.ts` | Scenes divided into parts: `buildSceneEntries` (each part has the `pause` after it, and `pauseAfter`, the key that pause is saved under), `addSceneSplit`, `removeSceneSplit`, `moveSceneSplits`, `findUnitAtLine`, `PART_LABELS` |
| `lib/cuts/rehearsalBlocks.ts` | `buildSubScenes` (natural divisions of a scene at major entrances, none shorter than a minute; `begins` says where a part begins) and `buildRehearsalBlocks` |
| `lib/cuts/characterPart.ts` | `characterParts` — what the cut leaves each character: speeches, directions, whom their speeches went to, and `namedOnly` (directions and notes that only mention the name). `whatBecameOf` and `whereStillFound` say it in words. For the filter bar, Casting and the Integrity tab |
| `lib/cuts/removeCharacter.ts` | `removeCharacter` and `bringBackCharacter` — a whole character out of a cut, or back. `cut.removals` records every removal in order, and `bringBackCharacter` makes the later ones again without this one. `isPartlyRemoved` is for "Bring back the rest". People also come on and leave with their group, so check a change here with every speaking character of every play |
| `components/RemoveCharacterDialog.tsx`, `ScriptEditor/FilterBar.tsx`, `CastingManager/NotInDraft.tsx` | The dialog for it, the bar above a filtered script, and the list of those who need no actor |
| `lib/cuts/nameReferences.ts` | `nameReferences` — which words of the directions are about a character; for Name Diagnostics on the Integrity tab |
| `components/ScriptEditor/OnStageSidebar.tsx` | Right-sidebar panel showing characters currently on stage for the visible scene; colored actor dots; memoized map lookups; driven by `computeOnStageByScene` |
| `lib/export/castingGridPdf.ts` | `exportCastingGridPdf` — blank casting worksheet as PDF (character cards + actor cards). It never shows assignments; it works out counts and stage time itself |
| `lib/export/pdfText.ts` | All text in PDFs goes through `PdfText`: wrapping, a wider font for letters the built-in fonts lack, right-to-left order |
| `lib/export/exportRoute.ts` | `exportRoute(schema, render)` — the request check and response that every `/api/export/*` route shares. Routes take `playId`, not the play's text |
| `lib/export/fileNames.ts` | `sanitizeName`, and `actorFileNames` (one file name per actor, also when names are the same) |
| `lib/cuts/cueLines.ts` | Which lines of a cue-script entry are sung, the ♪ / ⊛ marks, and `cueTexts` (what Find looks through on the Cue Scripts page) |
| `components/FindBar.tsx` | The Find bar of the Script and Cue Scripts pages, and `useFindKeys` (Cmd/Ctrl+F, Esc) |
| `lib/ui/download.ts` | `downloadExport` (gives the file's name and a warning, if any), `fetchOrExplain`, `saveFile` — fetch with messages people can read |
| `lib/ui/usePlay.ts` | `usePlay`, `fetchPlay`, `fetchJson` — the one way for pages to call the app's API; an expired login goes to `/login` |
| `components/Dialog.tsx` | Base for every modal dialog (Escape, Tab, focus). Mark the first field with `data-autofocus`; React's `autoFocus` does nothing in it |
| `components/Messages.tsx` | `Message` — a short message at the foot of the window. `MessageArea` puts them one above the other, with `UnsavedNotice` below them; it is in the bar of a project, and `PageMessages` has one for the other pages. Do not place a message yourself: they would cover each other |
| `components/UnsavedNotice.tsx` | Shown on every page while the last edits could not be saved |
| `components/MissingDirections.tsx` | The warning about missing entrances and exits, scene by scene |
| `lib/import/DocxHighlightExtractor.ts` | Reads the text and highlighting of a `.docx` |
| `lib/import/alignWords.ts` | Pairs a document's words with the play's. It needs no headings |
| `lib/import/WordCutParser.ts` | Turns what is highlighted into cuts and lists what it could not find |
| `lib/cuts/LineBuddyExporter.ts` | `exportLineBuddy` — an HTML page for one actor to learn lines with: scene by scene. The actor says a line and then reveals it, one line at a time also inside a speech, in verse and prose; that is what it is for, so never show more by default. "Whole speech" and Back, keyboard control; ZIP delivery via `app/api/export/line-buddy-zip/route.ts` |
| `lib/cuts/QuickChangeEngine.ts` | `computeQuickChanges` — quick-change warnings with `exitLocation` and `enterLocation` as text; `sceneLabel` names a scene for people, prologues and choruses included, and `placeLabel` adds the line |
| `lib/cuts/PropsEngine.ts` | `scanProps` — looks for prop words in what `buildSceneView` still shows; returns `PropReference[]` with `source`, `confidence`, the place, and the word with the words around it |
| `lib/cuts/countIntegrityCheck.ts` | `runCountIntegrityCheck(lineCounts)` — cross-checks characters, actors, the total, acts, scenes and parts of scenes against each other; called from `SceneDashboard` on every render; `console.error` on failure, never throws |
| `lib/project/ProjectStore.tsx` | React context; all project mutations, undo and redo. Undo leaves the draft's name, `characterLinks` and `markedForRemoval` alone (`notUndone`) |
| `lib/project/projectStorage.ts` | Reads and writes stored projects, and makes the backups of the home page. `StoredCopy` keeps tabs from overwriting each other. For a stored project that fails `ProjectSchema`, `loadProjectFromStorage` gives null and `readStoredText` still gives its text |
| `lib/project/upgradeProject.ts` | Converts projects saved by an older version (`PROJECT_VERSION`), with two tables: `CHANGED_SPEECHES` (`changedSpeeches.ts`), every speech that version 1 read differently, its lines then and now, and where its words went; and `SPEECHES_WITH_DIRECTIONS` (`speechesWithDirections.ts`), every other speech with a stage direction inside, because its parts have ids of their own. `CHANGED_SINCE_2` is the first table for projects of version 2, and `joinNotesOfKing` converts one direction for those of version 3. Neither was released |
| `lib/project/castOptions.ts` | The rules for the cast and its saved options, as pure functions |
| `lib/project/projectUtils.ts` | `generateId()`, `defaultColors`, `resolveCharacterName()`, `getEffectiveSceneOrder()`, `exportDateSuffix()` |
| `lib/project/projectIO.ts` | JSON export/import with Zod validation (`exportProject` / `importProjectFromFile`, `importProjectFromJson`) |
| `app/api/play/[playId]/route.ts` | GET: fetch + parse + cache a play |
| `app/api/plays/route.ts` | GET: returns `PLAYS` listing |
| `components/ProjectNav/` | The bar of a project, one file for each part. `useScriptExports` is the one way for the bar and Settings to save the project, HTML or Word |
| `components/ScriptEditor/SpeechBlock.tsx` | A speech in the editor and side by side. `editing` has everything it takes to change it; leave it out and nothing can be changed, whatever tool is active. `SpeechLine` and the other parts stand beside it. `speechBlock.test.ts` compares what it shows with the scene view |
| `components/ScriptEditor/StageDirectionBlock.tsx` | A direction in the editor and side by side. It shows the `ScriptDirection` of the scene view and never looks into the cut for text, signs or characters. `DirectionText` is the only place for its colour and the ♪ / ⊛ signs; `InsertedSDBlock` uses it too. `stageDirectionBlock.test.ts` compares both with the scene view |
| `components/ScriptEditor/useCutSelection.ts` | The Cut tool's selection: letting go of the mouse cuts from where it was pressed to the line at the height of the pointer; touch waits for a "Cut selection" button. `lib/cuts/resolveSelection.ts` turns the selection into line offsets |
| `lib/ui/scriptPlace.ts` | `keepPlace(change)`: make every change that adds or hides parts of the script (tools, views, filters, drafts) through it, so that what people read stays where it is on the screen |
| `lib/cuts/directionText.ts` | `stageTypeInText`, `charactersInText`: what a new direction does and whom it names, going by its words. Suggestions for the Insert SD dialog only. `characterNames` and `namedInText`: which characters a text names, also for `characterParts` |
| `lib/cuts/namesakes.ts` | `namesakeScenes` tells characters of one name apart by where they first speak in the cut, or in the play when they no longer do |
| `lib/ui/useAskBeforeUnload.ts` | `useAskBeforeUnload(active)` — the browser asks before the page is closed or reloaded. The desktop app puts the question in `will-prevent-unload` (`electron/main.ts`) |
| `lib/ui/onFirstClick.ts` | `onFirstClick(run)` — for every button that goes away when pressed, or takes its row with it: the second click of a double click would press what moves up in its place |
| `lib/ui/browserSetting.ts` | `readSetting`, `saveSetting`: settings of this browser (theme, line numbers). Use them instead of `localStorage`, which throws when the browser blocks storage |
| `lib/ui/formatMinutes.ts` | Running times for people ("2h 5m"). Use it for every duration shown. `formatAddedMinutes` is for minutes added by hand ("+2m") |
| `lib/ui/actorText.ts` | `actorText(color)` — the style for text in an actor's colour, together with the class `text-actor`. The theme sets how light it may be |
| `lib/ui/textUtils.ts` | `countOf(1, "line")` → "1 line", `countOf(2, "speech", "speeches")` → "2 speeches". Use it for every number with a noun |
| `lib/ui/useClickOutside.ts` | `useClickOutside(ref, isOpen, onOutside)` — closes menus and boxes on a click elsewhere |
| `lib/ui/ThemeContext.tsx` | The three themes. A script in `app/layout.tsx` sets the saved one before the first picture; keep its rule the same |
| `app.js` | Start file for web hosts that ask for one, such as Passenger. Nothing in the repository uses it; keep it and `dotenv` for whoever hosts the app that way. The live site does not need it, see "The Live Site" |
| `lib/session.ts` | Login cookie settings (the cookie is `Secure` only when the browser came by https; its key has the password hash in it, so a new password ends every login), `hasSessionSecret` and `getPasswordHash` (null while Step 8 of the setup guide is not done) |
| `lib/loginAttempts.ts` | `tryPassword`: ten wrong passwords in 15 minutes for each known browser or address; browsers that never logged in are checked one at a time, with a pause after each wrong password |
| `lib/ui/SearchContext.tsx` | React context sharing `searchOpen`/`setSearchOpen` between the Find button of the bar (`ProjectNav.tsx`) and `ScriptEditor` |
| `lib/ui/EditNavContext.tsx` | React context for moving between edits: the units the active tool has changed (from `buildEditIndex`), the current position, and `moves` (goes up on each step so the script scrolls). `updateEdits` keeps the user's place when the list changes |
| `lib/ui/AuditionModeContext.tsx` | Auditions: the `draft` on trial and whether it is `dirty`; `enter`, `open`, `change`, `save`, `choose`, `leave`, and `requestLeave`, which asks first through `leaveQuestion` |
| `components/CastingManager/AuditionBar.tsx`, `SuggestPanel.tsx` | The option bar shown in Auditions, and the Suggest panel with its preview |
| `components/CastingManager/CompareCastOptions.tsx` | Side-by-side cast-option comparison modal (up to 3 columns, words/lines/time metric, sortable actor rows, data bars) |

**Critical conventions in key files:**
- `projectIO.ts`: When adding a new field to `Cut` in `types/project.ts`, also add it to `CutSchema` — fields not in the schema are silently stripped on import. Same rule for `CastOption` → `CastOptionSchema`.
- `projectIO.ts`: stored projects are checked with the same schema as files, so never make it stricter than what an earlier version could save: such a project would show as damaged.
- `projectStorage.ts`: write projects to `localStorage` only through `StoredCopy`. Never call `localStorage.setItem` for `sss_project_` keys elsewhere.
- `TeiParser.ts`: unit ids, line ids and the text of each line are part of what saved projects store. A parser change that alters any of them needs a new `PROJECT_VERSION` and an entry in `CHANGED_SPEECHES`, or saved cuts and splits land on other words. A change to a stage direction inside a speech also needs its entry in `SPEECHES_WITH_DIRECTIONS` or `CHANGED_SPEECHES` updated; a test compares both with the plays.
- `projectUtils.ts`: Always use `getEffectiveSceneOrder(play, cut)` instead of `cut.sceneOrder ?? defaultOrder` in engines. It puts a scene that the saved order lacks right after the scene before it in the play.
- `defaultColors` excludes reds and greens (reserved for cut/addition UI indicators).
- `TeiParser.ts` `splitProseByLb`: `<q>/<lg>` nodes with `<l>` children inside `<p>` are now routed to `extractLgLines` (flush pending text first). The `<l>` child guard is precise — `type="letter"` bodies with `<lb>` not `<l>` are unaffected.
- `components/Dashboard/dashboardUtils.ts`: `measureScene` gives the lines, words or minutes of a scene or of a part of one. Use it for every total of a scene and never add up its characters, because a speech of two people would count twice. `groupByActor` gives the order of the characters in the Matrix and the Presence chart.
- `CutEngine.ts` `LineCounts` now includes `byUnit: Record<unitId, UnitCounts>` and `byCharacterByScene`. `buildCharSceneMatrix` in `DashboardMatrix` is a **pure re-bucketing** over `byUnit` — it does not re-interpret `cutMap`/`lineCutMap`/`speechEdits`/`speechReassignments`. Any future count surface exposed to the UI should re-bucket from `byUnit`, never recompute independently. `npm test` compares the counts with the script on the page, also after random edits. A printed line that a direction or a split divides counts once: use `ResolvedSpeech.lineCounts`, never `lines.length`.

## Data Models

### `Play` (parsed from TEI, never stored)
- `acts[]` → `scenes[]` → `units[]` (`Speech | StageDirection`)
- `preface?`: a printed preface, only shown, never counted
- `Act`: `id`, `number`, `title`, `scenes[]`, `divType?` (`"prologue"|"epilogue"|"induction"`)
- `Scene`: `id`, `number`, `title`, `units[]`, `sceneType?` (`"chorus"|"epilogue"|"prologue"`)
- `Speech`: `characterId` (the first speaker), `characterIds?` (all of them, when several speak together), `characterName`, `speakerTag` (raw `<speaker>` text), `deliveryNote?`, `isSong?`, `lines[]`, `lineCount`
- `StageDirection`: `id`, `text`, `characters[]`, `stageType?` (`"entrance"|"exit"|"business"|"delivery"`; dumbshow → `"business"` + `isDance: true`), `isSong?`, `isDance?`, `heads?` (of a heading such as "Song.": the speeches below it, with which it goes when they are cut; one inside a speech has none and goes with the rest of that speech)
- `Line`: `id`, `ftln`, `text`, `isSong?`, `poemIndent?`, `partIndent?`, `partIndentChars?`, `stageNote?`, `stageNotePre?`, `laterNotes?`
  - `stageNote`: inline `<stage>` text extracted from a verse/prose line; `expandStageNotes` in `expandUtils.ts` splits the speech around it at render time
  - `stageNotePre`: the words *before* the inline `<stage>`. `text` then holds the words after it, and is empty when the direction ends the line. Code that reads raw `scene.units` must use both; `buildSceneView` already does
  - `stageNoteType`, `stageNoteCharacters`: what that direction does and whom it moves
  - `laterNotes`: more directions in the same line, each with `at`, the character of `text` it stands before. Three lines have one

### `Project` (stored in localStorage, exported as `.sss.json`)
- `name?` — display name distinct from `playTitle`
- `cuts[]` — each cut has:
  - `cutMap: Record<unitId, "cut"|"kept">` — speech-level cuts
  - `lineCutMap?: Record<lineId, "cut"|"kept">` — line-level cuts within speeches
  - `stageDirectionEdits?: Record<sdId, string[]>` — character list overrides per SD
  - `sceneOrder?: string[]` — custom scene ordering (use `getEffectiveSceneOrder`, not this directly)
  - `speechEdits?: Record<unitId, SpeechEdit>` — word-level track-changes. Added words are read in the order of their `offset`: a whole one is the character they stand before; half a one, such as 6.5, means in the place of the cut character 6
  - `speechReassignments?: Record<unitId, characterId[]>` — the speakers instead of the printed ones; afterCut counts route to new char; original counts stay on original
  - `characterAliases?: Record<characterId, string>` — display-name overrides; never alters Play data
  - `characterLinks?: Array<[charIdA, charIdB]>` — must-share-actor pairs; IDs in lexicographic order; the same in every cut, because they belong to the cast
  - `stageDurations?: Record<stageId|speechId|lineId, number>` — extra minutes for song/dance SDs, speeches or sung lines
  - `pauses?: Record<"after:{sceneId}" | "after:{sceneId}:p{i}", { name: string; minutes: number }>` — named intermissions. `p{i}` is the division with number `i` in `sceneSubdivisions[sceneId]` as saved, which is not always script order in older projects. Read it from `buildSceneEntries`, never by building the key yourself
  - `insertedSDs?: Record<insertedSDId, InsertedSD>` — director-created SDs after any speech/inserted SD
  - `sdFlagOverrides?: Record<sdId, { isSong?: boolean; isDance?: boolean }>`
  - `sdTextEdits?: Record<sdId, string>` — cosmetic SD prose rewrites (display-only)
  - `speechSplits?`, `insertions?`, `sceneSubdivisions?`, `lineSongOverrides?`, `partIndentOverrides?`, `deliveryNoteEdits?` — see the comments in `types/project.ts`
  - `removals?: Array<{ characterId, heirId, changes: Record<unitId, { from, to }> }>` — what each **Remove…** changed, in order, so that **Bring back** can undo it. An edit that changes unit ids or cuts whole units must keep it right, as `applyCuts` and `redivide` do. Nothing else reads it: whether somebody is gone is always worked out from the cut
  - `markedForRemoval?: string[]` — character IDs explicitly flagged for removal. `needNoActor` in `CastingUtils.ts` gives them together with those who are gone
- `actors[]`: name + color hex (global pool — shared across all cast options)
- `assignments[]`: `characterId` → `actorId` (the currently applied casting)
- `castOptions?: CastOption[]` — named casting snapshots; each stores `assignments`, optional `desiredActorCount`, optional `characterLinks` (absent = the cut's pairs apply), and `aheadOfCast` (updated in Auditions, not chosen again yet, and still different from the cast)
- `activeCastOptionId?: string` — ID of the option the cast was chosen from; changes on the Casting page are saved to it too
- `settings?: { wordsPerMinute: number; quickChangeThresholdMinutes?, rehearsalMinBlockMinutes?, rehearsalMaxBlockMinutes?, minActorStageTimeMinutes?: number }`
- `actDescriptions?`, `sceneDescriptions?` — the notes of the acts and scenes, by id

## UI Conventions

**Colors**:
| Color | Meaning |
|-------|---------|
| Amber | Baseline / unchanged |
| Red | Cut (lines removed, stage time reduced) |
| Green | Addition (character added to SD, stage time exceeds original) |
| Actor colors | Blue, amber, violet, teal, fuchsia, slate, orange, cyan — **no reds or greens** |

**Text people have to read** needs a contrast of 4.5:1 in all three themes (light, dark, 1602):
- Hints, labels and counts: `text-muted`, never `text-stone-400` or `opacity-*`. Only separators such as "·" and disabled controls may be paler
- Text in an actor's colour: `className="text-actor" style={actorText(color)}`. Bars and dots take the colour itself
- Coloured text in light: amber, green, cyan and sky from 700, red, violet and blue from 600; in dark the 400s
- On amber buttons the text is `text-stone-950`; white text only on red or blue from 600 and on green from 700

**View modes** (toggled from Script nav dropdown):
- `"standard"` — cuts shown with strikethrough (default)
- `"clean"` — cut speeches/SDs hidden; final script only
- `"diff"` — shown to people as "Side by side": modified left, original right (`DiffView.tsx`)

Only `standard` can be edited; ✎ Edit in the other two goes there.

---

See [docs/ROADMAP.md](./docs/ROADMAP.md) for planned features and [docs/architecture.md](./docs/architecture.md) for component layout, TEI parsing details, and engine internals.
