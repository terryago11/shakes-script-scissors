# shakes-script-scissors

A web tool for interactively cutting Shakespeare scripts for production. Directors and dramaturgs can load any play, mark cuts, track before/after line counts, manage multiple cut iterations, assign actors to roles (double-casting), and export individual actor cue scripts.

## Dev Commands

```bash
npm run dev      # Start dev server at http://localhost:3000
npm run build    # Production build
npm run lint     # ESLint check
npx tsc --noEmit # TypeScript check (no build output)
npm test                    # Unit tests
npm run audit-counts        # Cross-checks every line and word count
npm run validate            # Checks the text of all 38 plays
npm run electron:typecheck  # TypeScript check of the desktop app
```

CI runs all of these on every push.

Node must be loaded via nvm: `export PATH="$HOME/.nvm/versions/node/v22.9.0/bin:$PATH"`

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
Both updates should be done together.

## Architecture

**Stack**: Next.js 16 App Router · TypeScript · Tailwind v4 · fast-xml-parser  
**Storage**: Browser `localStorage` + JSON file export/import (no database)  
**Data source**: DraCor API (`https://dracor.org/api/v1/corpora/shake/plays/{slug}/tei`)

## Key Files

| Path | Purpose |
|------|---------|
| `lib/folger/FolgerClient.ts` | Fetches TEI XML from DraCor; `PLAYS` array maps `id` → `slug` |
| `lib/folger/TeiParser.ts` | Parses TEI XML into `Play` domain objects |
| `lib/folger/PlayCache.ts` | `loadPlay(playId)` — fetches, parses and caches a play (server-side LRU) |
| `lib/cuts/sceneUnits.ts` | `resolveScene(scene, cut, castList)` — **the only place that decides what is cut, what words are left and who speaks**. Engines read this; never read `cutMap`, `lineCutMap`, `speechEdits` or `speechReassignments` yourself |
| `lib/cuts/scriptView.ts` | `buildSceneView(scene, cut, castList)` — a scene as people read it: names, "cont.", line numbers, songs, dividers. Used by the editor and every script export. `pairViews` lines up two cuts for side by side |
| `lib/cuts/editCut.ts` | Every edit to a cut as a pure `(cut, …) => cut` function. Returns the same object when nothing changes, so the store adds no undo step |
| `lib/cuts/scriptIndex.ts` | `buildSearchIndex` (Find) and `buildEditIndex` (edit navigation), both built from the scene view |
| `lib/cuts/onStage.ts` | `StageTracker` and `stageMovements` — who is on stage, from entrances and exits only; `speakersOffStage` lists people who speak without an entrance |
| `lib/cuts/CutEngine.ts` | Pure fn: `(Play, Cut, assignments, actors)` → `LineCounts` + filtered units |
| `lib/cuts/StageTimeEngine.ts` | Per-character on-stage time from entrance/exit SDs; `computePairwiseSharedMinutes` returns symmetric shared-time map for merge-phase doubling; `computeOnStageByScene(play, cut)` returns `Map<sceneId, Set<charId>>` for the On Stage sidebar |
| `lib/cuts/CueScriptBuilder.ts` | Builds per-actor cue scripts from cut play |
| `lib/cuts/CastingUtils.ts` | `suggestMinimumCast` → `SuggestResult` (Welsh–Powell graph colouring; optional merge/split phases for `desiredActorCount`) + `buildForbiddenPairs` |
| `lib/cuts/SceneSubdivisionUtils.ts` | Exported `SubScene` interface (with `splitAfterUnitId`); `buildSubScenes(scene, cut, wpm)` splits a scene at major entrances; `buildSceneEntries`, `PART_LABELS`, and related utilities shared by Rehearsal, Scene Dashboard, and StageTimeEngine |
| `components/ScriptEditor/OnStageSidebar.tsx` | Right-sidebar panel showing characters currently on stage for the visible scene; colored actor dots; memoized map lookups; driven by `computeOnStageByScene` |
| `lib/export/castingGridPdf.ts` | `exportCastingGridPdf` — blank casting worksheet as PDF (character cards + actor cards). It never shows assignments; it works out counts and stage time itself |
| `lib/export/pdfText.ts` | All text in PDFs goes through `PdfText`: wrapping, a wider font for letters the built-in fonts lack, right-to-left order |
| `lib/export/exportRoute.ts` | `exportRoute(schema, render)` — the request check and response that every `/api/export/*` route shares. Routes take `playId`, not the play's text |
| `lib/export/fileNames.ts` | `sanitizeName`, and `actorFileNames` (one file name per actor, also when names are the same) |
| `lib/cuts/cueLines.ts` | Which lines of a cue-script entry are sung, and the ♪ / ⊛ marks |
| `lib/ui/download.ts` | `downloadExport`, `fetchOrExplain`, `saveFile` — fetch with messages people can read |
| `lib/cuts/LineBuddyExporter.ts` | `exportLineBuddy` — per-actor interactive cue-card drill HTML (cue → reveal → advance; shuffle; keyboard nav); ZIP delivery via `app/api/export/line-buddy-zip/route.ts` |
| `lib/cuts/QuickChangeEngine.ts` | `computeQuickChanges` — actor quick-change warnings with act/scene/line locations |
| `lib/cuts/PropsEngine.ts` | Scans stage directions and speech text for prop keywords; returns `PropReference[]` with `source`, `confidence`, and context fields |
| `lib/cuts/countIntegrityCheck.ts` | `runCountIntegrityCheck(lineCounts)` — cross-checks `byCharacterByScene` + `byUnit` against canonical totals; called from `SceneDashboard` on every render; `console.error` on failure, never throws |
| `lib/project/ProjectStore.tsx` | React context + localStorage persistence; all project mutations |
| `lib/project/projectUtils.ts` | `generateId()`, `defaultColors`, `resolveCharacterName()`, `getEffectiveSceneOrder()`, `exportDateSuffix()` |
| `lib/project/projectIO.ts` | JSON export/import with Zod validation (`exportProject` / `importProject`) |
| `app/api/play/[playId]/route.ts` | GET: fetch + parse + cache a play |
| `app/api/plays/route.ts` | GET: returns `PLAYS` listing |
| `components/ScriptEditor/useCutSelection.ts` | The Cut tool's selection: a mouse release cuts, touch waits for a "Cut selection" button. `lib/cuts/resolveSelection.ts` turns the selection into line offsets |
| `lib/ui/formatMinutes.ts` | Running times for people ("2h 5m"). Use it for every duration shown |
| `lib/session.ts` | Login cookie settings; the cookie is `Secure` only when the browser came by https |
| `lib/loginAttempts.ts` | In-memory limit on login attempts (10 for each address, 100 overall, 15 minutes) |
| `lib/ui/SearchContext.tsx` | React context sharing `searchOpen`/`setSearchOpen` between nav `NavSearchButton` and `ScriptEditor` |
| `lib/ui/EditNavContext.tsx` | React context for moving between edits: the units the active tool has changed (from `buildEditIndex`), the current position, and `moves` (goes up on each step so the script scrolls). `updateEdits` keeps the user's place when the list changes |
| `lib/ui/AuditionModeContext.tsx` | React context for audition mode: `on`, `draft` (in-progress `CastOption`), `dirty`, `pendingExitHref` (inline exit-confirm state) |
| `components/CastingManager/CompareCastOptions.tsx` | Side-by-side cast-option comparison modal (up to 3 columns, words/lines/time metric, sortable actor rows, data bars) |

**Critical conventions in key files:**
- `projectIO.ts`: When adding a new field to `Cut` in `types/project.ts`, also add it to `CutSchema` — fields not in the schema are silently stripped on import. Same rule for `CastOption` → `CastOptionSchema`.
- `projectUtils.ts`: Always use `getEffectiveSceneOrder(play, cut)` instead of `cut.sceneOrder ?? defaultOrder` in engines — it appends any missing scenes.
- `defaultColors` excludes reds and greens (reserved for cut/addition UI indicators).
- `TeiParser.ts` `splitProseByLb`: `<q>/<lg>` nodes with `<l>` children inside `<p>` are now routed to `extractLgLines` (flush pending text first). The `<l>` child guard is precise — `type="letter"` bodies with `<lb>` not `<l>` are unaffected.
- `DashboardMatrix.tsx` accepts optional `sceneLineTotals?: Map<string, number>` and `sceneWordTotals?: Map<string, number>` props (passed from `SceneDashboard`). When present, `getRowTotal` and `grandTotal` read from these Maps instead of summing per-character cells (which inflated counts for multi-speaker speeches).
- `CutEngine.ts` `LineCounts` now includes `byUnit: Record<unitId, UnitCounts>` and `byCharacterByScene`. `buildCharSceneMatrix` in `SceneDashboard` is a **pure re-bucketing** over `byUnit` — it does not re-interpret `cutMap`/`lineCutMap`/`speechEdits`/`speechReassignments`. Any future count surface exposed to the UI should re-bucket from `byUnit`, never recompute independently. Run `npm run audit-counts` to validate (6-pass harness, exits non-zero on discrepancy).

## Data Models

### `Play` (parsed from TEI, never stored)
- `acts[]` → `scenes[]` → `units[]` (`Speech | StageDirection`)
- `Act`: `id`, `number`, `title`, `scenes[]`, `divType?` (`"prologue"|"epilogue"|"induction"`)
- `Scene`: `id`, `number`, `title`, `units[]`, `sceneType?` (`"chorus"|"epilogue"|"prologue"`)
- `Speech`: `characterId`, `characterName`, `speakerTag` (raw `<speaker>` text), `deliveryNote?`, `lines[]`, `lineCount`
- `StageDirection`: `id`, `text`, `characters[]`, `stageType?` (`"entrance"|"exit"|"business"|"delivery"`; dumbshow → `"business"` + `isDance: true`), `isSong?`, `isDance?`
- `Line`: `id`, `ftln`, `text`, `isSong?`, `poemIndent?`, `partIndent?`, `partIndentChars?`, `stageNote?`, `stageNotePre?`
  - `stageNote`: inline `<stage>` text extracted from a verse/prose line; `expandStageNotes` in `expandUtils.ts` splits the speech around it at render time
  - `stageNotePre`: spoken text *before* the inline `<stage>`; when set, `text` holds the after-portion; both halves are preserved in correct reading order

### `Project` (stored in localStorage, exported as `.sss.json`)
- `name?` — display name distinct from `playTitle`
- `cuts[]` — each cut has:
  - `cutMap: Record<unitId, "cut"|"kept">` — speech-level cuts
  - `lineCutMap?: Record<lineId, "cut"|"kept">` — line-level cuts within speeches
  - `stageDirectionEdits?: Record<sdId, string[]>` — character list overrides per SD
  - `sceneOrder?: string[]` — custom scene ordering (use `getEffectiveSceneOrder`, not this directly)
  - `speechEdits?: Record<unitId, SpeechEdit>` — word-level track-changes
  - `speechReassignments?: Record<unitId, characterId>` — afterCut counts route to new char; original counts stay on original
  - `characterAliases?: Record<characterId, string>` — display-name overrides; never alters Play data
  - `characterLinks?: Array<[charIdA, charIdB]>` — must-share-actor pairs; IDs in lexicographic order
  - `stageDurations?: Record<stageId|speechId, number>` — extra minutes for song/dance SDs or speeches
  - `pauses?: Record<"after:{sceneId}", { name: string; minutes: number }>` — named intermissions
  - `insertedSDs?: Record<insertedSDId, InsertedSD>` — director-created SDs after any speech/inserted SD
  - `sdFlagOverrides?: Record<sdId, { isSong?: boolean; isDance?: boolean }>`
  - `sdTextEdits?: Record<sdId, string>` — cosmetic SD prose rewrites (display-only)
  - `markedForRemoval?: string[]` — character IDs explicitly flagged for removal; merged with `fullyCutCharIds` into `effectivelyExcludedIds` in CastingManager; must be in `CutSchema` in `projectIO.ts`
- `actors[]`: name + color hex (global pool — shared across all cast options)
- `assignments[]`: `characterId` → `actorId` (the currently applied casting)
- `castOptions?: CastOption[]` — named casting snapshots; each stores `assignments`, optional `characterLinks`, optional `desiredActorCount`
- `activeCastOptionId?: string` — ID of the option currently applied to `actors`/`assignments`
- `settings?: { wordsPerMinute: number; quickChangeThresholdMinutes?: number }`

## UI Conventions

**Colors**:
| Color | Meaning |
|-------|---------|
| Amber | Baseline / unchanged |
| Red | Cut (lines removed, stage time reduced) |
| Green | Addition (character added to SD, stage time exceeds original) |
| Actor colors | Blue, amber, violet, teal, fuchsia, slate, orange, cyan — **no reds or greens** |

**View modes** (toggled from Script nav dropdown):
- `"standard"` — cuts shown with strikethrough (default)
- `"clean"` — cut speeches/SDs hidden; final script only
- `"diff"` — side-by-side: modified left, original right (`DiffView.tsx`)

---

See [docs/ROADMAP.md](./docs/ROADMAP.md) for planned features and [docs/architecture.md](./docs/architecture.md) for component layout, TEI parsing details, and engine internals.
