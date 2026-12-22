# Features Reference — ShakesScriptScissors

A complete list of capabilities for power users. For a full walkthrough, see the [User Guide](USER_GUIDE.md).

---

## Desktop App

| Feature | Details |
|---------|---------|
| **Native installer** | macOS DMG (arm64 + x64), Windows NSIS installer, Linux AppImage |
| **No Node.js required** | The app runs a bundled Next.js server locally; no terminal setup needed |
| **No internet after install** | Play texts are bundled; works fully offline |
| **Auto-update** | Checks for new releases on startup; prompts Restart / Later when an update downloads |
| **Auth disabled** | Desktop builds skip the login screen; the play selector opens directly |

→ [Download the latest release](https://github.com/terryago11/shakes-script-scissors/releases/latest)

---

## Play Library

| Feature | Details |
|---------|---------|
| 38 Shakespeare plays | 37 from DraCor (Folger edition via TEI P5); *The Two Noble Kinsmen* from the Folger Digital Texts directly |
| Loads on demand | Play text fetched from the DraCor API; no local installation required |
| Full text | All acts, scenes, speeches, stage directions, prologues, epilogues, inductions, and choruses |
| Folger line numbers | Each line carries a Folger Through Line Number (FTLN) for reference |

---

## Cutting

| Feature | Details |
|---------|---------|
| **Word-level cuts** | Drag across any text — from a single word to a whole speech — to mark it as cut (red strikethrough) |
| **Word insertions** | W Edit mode: click between words to insert new text; inserted words stay visible and uncut even when surrounding words are subsequently cut |
| **Speech reassignment** | Reassign a speech to a different character; original counts stay on original character |
| **Speech splitting** | Split a speech at any line boundary; Part 2 can be reassigned at split time |
| **Text insertions** | Insert new speeches after any existing speech; shown with green border |
| **Stage direction cuts** | Stage directions are cuttable; entrance/exit cuts affect on-stage tracking |
| **SD character editing** | Add or remove individual characters from any stage direction |
| **SD sync exits** | ⟳ sync exits pre-fills exit SDs from on-stage tracking |
| **SD sync entrances** | ⟳ sync entrances pre-fills an entrance SD's character list from on-stage tracking (mirrors sync exits logic) |
| **Inline stage notes** | `<stage>` elements inside a verse line or prose line (e.g. `[To Helen.]`, `[To Orlando.]`) are expanded at render time into a proper **StageDirection block** between speech parts in correct reading order (before-text → SD → after-text); the continuation is indented to show it shares the verse line |
| **Insert song/dance SD** | Edit SDs tool: hover strip between any two units → insert a new song/dance stage direction with custom text and characters |
| **Song/dance flag toggle** | Edit SDs tool: toggle the ♪ or ⊛ flag on any existing SD per production needs |
| **SD text rewrite** | Edit SDs tool: click ✎ on any stage direction to rewrite its prose text; edited SDs show a green left border and "edited" badge in Standard/Diff views, plain in Clean; restore original wording via the Restore tool; propagated to cue scripts and HTML/Word exports |
| **Restore** | Restore individual speeches, stage directions, stage direction text edits, or all cuts in a scene |
| **Undo/Redo** | 20-step undo/redo history within an edit session |
| **Edit navigation** | ← N / total edits → counter in the edit toolbar; click arrows to jump between edits in document order; auto-expands collapsed acts/scenes; pool is per active tool (cut tool shows all cut speeches, insert shows insertions, etc.); Restore tool shows all edits combined |

---

## Line Counts and Running Time

| Feature | Details |
|---------|---------|
| **Lines tab** | Before/after line counts per character and per actor |
| **Words tab** | Before/after word counts per character and per actor |
| **Time tab** | Estimated on-stage time per character and per actor, plus total show duration |
| **Colour coding** | Amber = baseline · Red = cut · Green = addition |
| **Focus-mode scoping** | Line counts scope to a single scene in focus mode |
| **Song/dance durations** | Enter custom durations for ♪/⊛ SDs; added to scene and total time |
| **Song+dance combined** | SDs matching both song and dance (e.g. "Oberon leads the Fairies in song and dance.") show ♪⊛ with violet ♪ and cyan ⊛; scene list pill has a diagonal violet/cyan stripe |
| **Intermissions** | Named pauses between scenes with custom durations |
| **Running line counter** | Scene-relative line numbers every 5 lines; mode-aware (all lines in Standard; kept lines in Clean); toggle on/off from the Script nav dropdown (persisted to `localStorage`) |

---

## Cuts (Versions)

| Feature | Details |
|---------|---------|
| **Multiple cuts per project** | Unlimited named versions (e.g. "First pass", "Matinee", "Touring") |
| **Switch between cuts** | ⚙ Settings → Draft picker |
| **Rename** | ⚙ Settings → Rename |
| **Duplicate** | ⚙ Settings → + New → clone; copies everything in the cut, including characters marked for removal |
| **Delete** | ⚙ Settings → Delete; requires confirmation |
| **Independent per cut** | Each cut stores its own cuts, line edits, scene order, assignments, aliases, links, durations, and pauses |

---

## View Modes

| Mode | Description |
|------|-------------|
| **Standard** | All text shown; cuts appear with red strikethrough |
| **Clean** | Cut content hidden; only the surviving script is visible |
| **Diff** | Side-by-side: cut version (left) vs original (right) |

All three modes are available in the script editor and in the exported HTML file. The Script nav link is a dropdown on every page — clicking a mode navigates to the script and sets the mode in one click. The dropdown also contains a **Line numbers** toggle (`#`) that turns every-5th-line counters on or off in both the script view and Word exports; the preference is saved to `localStorage`.

---

## Casting and Doubling

| Feature | Details |
|---------|---------|
| **Actor management** | Add, rename, delete actors; each actor gets a unique colour |
| **Actor sort** | Sort the actor list by A–Z, Lines, Words, Stage Time, or First Appearance |
| **Actor stats** | Each actor chip shows aggregated line/word/stage-time counts; chips below the min stage-time threshold get an amber border + ⚠ |
| **Character assignment** | Assign any character to any actor via dropdown |
| **Simultaneous-stage detection** | Built from entrance/exit SDs; conflicts flagged with ⚠ badge and pre-warnings in dropdown |
| **Quick-change warnings** | Flags actor exits/entrances below your threshold (default 2 min) with act/scene/line location |
| **Character aliases** | Per-cut display-name overrides; shown everywhere including cue scripts |
| **Must-double links** | Force two characters to share the same actor (sky-blue pills); feeds into Suggest; amber ⚠ badge when linked characters are assigned to different actors |
| **Compatibility list** | After assigning an actor, expand "Actor can also play" on the card to see ✓ compatible and ⚠ conflicting (quick-change / simultaneous) unassigned characters |
| **Minimum cast suggestion** | Welsh–Powell graph colouring; respects simultaneous constraints, quick-change forbidden pairs, and must-double links |
| **Desired actor count** | Set a target number of actors before running Suggest; algorithm shows natural minimum for reference. Targets below the minimum merge groups (least shared stage-time first) and report forced-conflict pairs; targets above take parts from the actors who have most |
| **Forced-conflict preview** | When Suggest is run below the natural minimum, a warning panel lists every character pair sharing an actor despite being on stage together, with shared stage-time in minutes, or despite both speaking in a scene where one has no entrance |
| **Suggest Replace/Extend** | When actors already exist: Replace casts every part again with the same actors first, and keeps the old cast as a cast option; Extend suggests only unassigned characters and appends to the existing cast (disabled when all characters are already assigned) |
| **Apply suggestion** | Creates actors and assignments in one click |
| **Cast options (Audition Mode)** | Save named casting configurations ("lean", "expanded", "Ira as Hamlet"); switch between them in Audition Mode without touching the applied cast; the current cast is saved as an option when you open Audition Mode, and changes made on the Casting page are saved to the option it was chosen from |
| **Audition Mode** | Toggle via the "Auditions" button in the nav when on the Casting page. The nav bar turns blue; all assignment changes go into the selected draft option only. "Update Option" saves changes; "Choose casting option" applies the draft to the project and exits. Inline confirmation replaces browser dialogs for unsaved-changes guards on navigation and option switching |
| **Compare Cast Options** | Side-by-side modal comparing up to 3 cast options at once; metric toggle (Words / Lines / Time); sortable actor rows with proportional data bars per option |
| **Cut counts on cards** | Each character card shows cut line/word/time counts inline |
| **Full-cast banner** | Dismissible green banner appears once all speaking characters are assigned; links to Rehearsal tab |
| **Unassign All** | Clears all character-to-actor assignments at once (with inline confirmation); available in both normal and Audition Mode |
| **Download Casting Sheet** | One-click PDF download from Audition Mode; character cards list name + stats with a blank line for handwriting in the actor; actor cards list the actor's name with blank rows for characters; server-side PDF via `pdfkit` — no print dialog, no Microsoft Store prompt on Windows |
| **Doubling conflict warnings** | When the same actor is assigned to two characters who are on stage simultaneously, a 🚫 badge appears on both character cards and the actor card; a "Doubling Conflicts" panel below the quick-change warnings lists every conflicting pair with actor and character names |
| **Quick-change badge on character cards** | ⚡ badge on character cards when that character is involved in a quick-change for their assigned actor |
| **Mark for removal** | ⚑ flag in each character card's overflow menu marks a character for removal. Flagged characters grey out identically to fully-cut characters, are excluded from Suggest, and appear in the Integrity tab's "Removed / Flagged Characters" section with a status pill (⚑ Marked / ⚑ Marked · ✓ Fully cut / ✓ Auto-detected), an inline checklist of remaining speeches and entrance/exit SDs, and a × Unmark button. Stored as `cut.markedForRemoval` — persists across project export/import |

---

## Scene Dashboard

| Feature | Details |
|---------|---------|
| **Scenes & Pauses tab** | Scene list with cut-only counts; actor presence chips; drag-reorder; pause insertion |
| **Act/Scene production notes** | Editable short text field on each act or scene row in Scenes & Pauses; hover to reveal pencil icon; useful for noting cue calls, staging reminders, prop warnings, etc.; stored per project (not per cut); does not appear in exports |
| **Scene subdivide** | ✂ Split button on each scene row; line-number dialog with 2-line context preview; up to 3 parts (A/B/C) per scene; sub-rows show per-part counts with × remove; inter-part pause slots; amber dividers in all script view modes |
| **Matrix tab** | Character × scene grid (lines/words/time); actor-grouped headers; subdivided scenes expand to A/B/C sub-columns with amber labels; sticky header rows; click scene column headers to toggle multi-select filter (scenes stay highlighted until deselected or "Clear filters" is clicked); click actor header to filter by all their chars; click row label to toggle multi-select row filter; `?` explains filter interactions; row and column totals; Time row total shows per-scene duration (not summed character times) |
| **Charts tab** | **Bar mode**: sorted horizontal bar chart of character lines/words/time. **Presence mode**: Tableau-style two-panel visualization — upper panel is a per-character FTLN swimlane (speech bars at through-line positions, act headers + dividers); lower panel shows per-scene proportional strips colored by actor; click character names or scene labels to toggle multi-select cross-filters across both panels; Clear link resets filters |
| **Rehearsal tab** | By-Actor scene breakdown + Suggested Rehearsal Blocks; scenes split into sub-scenes at major entrances then clustered by shared cast (complete-linkage Jaccard); Scenes/Sub-scenes toggle when director splits exist; by-character or by-actor toggle; actor chips show characters per block; full-company scenes isolated; `?` explains the algorithm; filter By Actor list by actor or character name; collapse any actor row to hide scene detail |
| **Props tab** | Algorithmic props list — scans stage directions (reliable) and speech text (heuristic) for prop keywords; stage direction refs shown in grey, dialogue refs in amber; high-confidence (action verb detected) shown with solid border, lower-confidence (demonstrative context only) with dashed border; hover any badge for a 5-word context snippet; large set pieces (bed, table, throne, coffin) excluded from dialogue detection; plurals consolidated; methodology note and legend always visible |
| **Integrity tab** | Four collapsible sections — **Entrance/Exit Checks**: missing paired entrance/exit SDs; also surfaces "Presence-only" characters (in kept SDs but no kept speeches) and "Nearly cut" characters (<10 kept lines, with count); **Removed / Flagged Characters**: characters either explicitly marked for removal (⚑) or auto-detected as fully cut; status pill per character; inline checklist of remaining speeches/SDs for marked chars; × Unmark button; Name Diagnostics |
| **Scene subdivision suggestions** | In Scenes & Pauses, scenes with detected natural split points (major entrances of 2+ characters after dialogue) show a collapsible "⊕ N natural subdivisions detected" disclosure; expanding lists each segment (A→B, B→C) with character count and estimated duration; "Apply split here" button creates a manual split at that exact boundary |
| **Metric toggle** | Switch between Lines / Words / Time for all dashboard counts |

---

## Exporting and Importing

| Feature | Details |
|---------|---------|
| **Export HTML** | Self-contained single HTML file; embeds play data + vanilla-JS mini-app; three view modes; character filter; scene jump; print button; scene-relative line numbers every 5 lines (mode-aware); word-level `<del>`/`<ins>` markup in Standard; timestamp suffix on filename |
| **Cue scripts — print/PDF** | Per-actor pages with lines, cues (last 2–3 words of preceding speech), and all relevant stage directions; print dialog; `@page` headers (play title, cut name, actor) and footer (page number, timestamp) |
| **Cue scripts — Download All as ZIP** | Server-side PDF generation via `pdfkit`; one PDF per actor; all bundled as a single `.zip` download; same header/footer layout as print |
| **Export full script as Word (.docx)** | From ⚙ Settings → Save & Export; exports the full current-cut script as `.docx` via the `docx` package; **Clean** mode (cuts hidden) or **Standard** mode (cuts struck through in red, inserted words underlined in green, speech reassignments shown original→new, inserted speeches/SDs in green); optional scene-relative line numbers every 5 lines (checkbox in the export panel, synced with the Script nav toggle); header (project · play · cut · timestamp) right-aligned; centred page numbers in footer; timestamp suffix on filename; one-way conversion — only text highlighted in Word can be imported back, as cuts in a new draft |
| **Import cut from Word** *(experimental)* | ⚙ Settings → "Import cut from pre-existing Word doc"; reads the highlighting (or coloured text shading) in a `.docx` the director marked up themselves; ignores tracked changes, SDs, speaker labels and headings; aligns the document's words with the Folger text, so any layout works and no headings are needed; cuts exactly the highlighted words; lists highlighted text that is not in the play; hard-rejects if match rate < 40%; amber warning 40–69%; always creates a new cut |
| **Casting grid (PDF)** | Direct PDF download from Audition Mode → Download Casting Sheet; 3-column character and actor card layout; blank underlines and fill-in rows; no print dialog — `.pdf` saves directly to disk |
| **Cue script search** | Cmd+F / Ctrl+F (or magnifying-glass button) on the Cue Scripts page opens an inline search bar; matches highlighted amber in the preview; Esc closes |
| **Print from nav** | Printer icon in the script editor nav bar (desktop + hamburger menu) calls `window.print()` directly; hidden during printing |
| **Line Buddy HTML (per-actor)** | "Export Line Buddy" button next to Print/Save PDF downloads the current actor's HTML drill file directly without a ZIP |
| **Line Buddy HTML (all actors)** | "All Line Buddies (ZIP)" in the batch section downloads one HTML file per actor in a single ZIP |
| **Line Buddy — scene-based layout** | Scene-by-scene scrolling layout; all content visible as a column; `lines` items start hidden and are revealed one at a time with Space/→; sticky header shows act · scene with a jump `<select>` and prev/next buttons; progress shows "N / M lines" within the scene; `[`/`]` prev/next scene; `g` focuses scene select; song speeches violet italic; song SDs show ♪ prefix, dance SDs show ⊛ prefix |

---

## Settings

| Setting | Default | Description |
|---------|---------|-------------|
| Project name | *(blank)* | Optional display name for the production |
| Words per minute | 135 | Base rate for running-time calculations; presets: Slow (100) · Amateur (130) · Default (135) · Experienced (150) · Professional (180) |
| Quick-change threshold | 2.0 min | Minimum gap for a safe costume change |
| Rehearsal min block | 5 min | Minimum duration for a suggested rehearsal block |
| Rehearsal max block | 60 min | Maximum duration for a suggested rehearsal block |
| Min actor stage time | 10 min | Actors with less stage time are flagged with ⚠ in the Casting page |
| Theme | Auto | **Light** / **Dark** / **Auto** (follows OS) / **1602** (Renaissance printing-press); toggle (☼ ☽ □ ✒) also available on the login page and home page |

---

## Script Editor Sidebar

| Feature | Details |
|---------|---------|
| **Line counts (Info tab)** | Right sidebar (desktop) / bottom drawer (tablet) shows Lines / Words / Time per character and actor for the current cut |
| **On Stage sidebar** | Switch the right sidebar to "On Stage" mode to see which characters are currently on stage as you scroll. Updates per scene boundary; each row shows a colored actor dot (grey if unassigned), character name, and actor name. The two-tab toggle ([Info] / [On Stage]) is shared between the desktop sidebar and the tablet drawer |

---

## Script Search

| Feature | Details |
|---------|---------|
| **Find in script** | **Cmd+F** (Mac) / **Ctrl+F** (Windows/Linux) or the 🔍 button in the nav bar opens a floating search bar |
| **Scope** | Searches dialogue, character names, stage directions (including SD text rewrites), delivery notes, and inserted stage directions; in Clean mode, cut content is excluded |
| **Navigation** | ↑ ↓ buttons (or Enter / Shift+Enter) step through matches; current match is outlined and scrolled into view |
| **Close** | Esc or × button |

---

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| **Cmd/Ctrl+F** | Open find-in-script search bar |
| **Esc** | Close search bar / exit edit mode |
| **Cmd/Ctrl+Z** | Undo (in edit mode) |
| **Cmd/Ctrl+Shift+Z** | Redo (in edit mode) |

---

## File Format

Projects are saved as `.sss.json` — a plain JSON file that can be opened with any text editor and version-controlled with git. The file contains no play text (that is always fetched live from DraCor or read from the local cache) — only the cut marks, actor assignments, and settings.

For the full data model (Project and Play type structures), see [CLAUDE.md](../CLAUDE.md#data-models).
