# Architecture Reference

Deep-dive notes on internals. See [CLAUDE.md](../CLAUDE.md) for dev commands, key files, and critical conventions.

## Component Layout

```
app/
  page.tsx                ← home page; "Open Project" file import (asks before replacing a stored project) + stored-project list
  projects/[projectId]/
    layout.tsx            ← loads the project, says so when it is missing or damaged, and holds the providers of its pages
    page.tsx              ← ScriptEditor (main cutting view)
    casting/              ← CastingManager (actor-character assignments + conflict detection)
    dashboard/            ← SceneDashboard (tabs below)
    export/               ← ExportMenu + CueScriptDocument (print cue scripts)

components/
  Dialog.tsx                ← base for modal dialogs (native <dialog>: Escape, focus containment, focus return)
  MissingDirections.tsx     ← warning on the Dashboard and Casting: who has no written entrance or exit in which scene
  RemoveCharacterDialog.tsx ← takes a character out of the draft, and says beforehand what that does
  UnsavedNotice.tsx         ← shown on every page while the last edits could not be saved
  ProjectNav/
    ProjectNav.tsx          ← the bar of a project: links to its pages, Edit, Find, Print and Auditions, Settings, and the messages
    ScriptMenu.tsx          ← Script link with the list of views and the line-number switch
    EditToolbar.tsx         ← the tools of edit mode (`TOOLS`: icon, name, help), moving between edits, Undo and Redo
    AuditionsHeader.tsx     ← covers the bar during Auditions, with Update Option and Exit; asks before unsaved changes are left
    useScriptExports.ts     ← saves the project, HTML and Word as files, and what the bar says about it
  ScriptEditor/
    ScriptEditor.tsx        ← loads the play, builds one view per scene, computes cuts + stage time; view-mode switch; strip with the scene list and focus mode; [Info]/[On Stage] sidebar tabs
    useCutSelection.ts      ← turns a mouse or touch selection into cuts
    FilterBar.tsx           ← above a filtered script: whose part it is, what is left of it, Remove… and Bring back
    DraftPickers.tsx        ← side by side: the bar with the Left and Right lists
    LineNumber.tsx          ← the number beside every fifth line, for printed and added speeches
    ActBlock.tsx            ← collapsible act; filters by character/focus
    SceneBlock.tsx          ← collapsible scene, insert zones, restore-all button
    SpeechBlock.tsx         ← a speech: its heading with the buttons of the active tool, and its lines. Without `editing` it only shows the speech
    SpeechLine.tsx          ← one line: kept, cut and added words, song and indent, and what a click does with the active tool
    SpeakerLabel.tsx        ← who speaks; the old names struck when the speech was given to others
    SpeakerChipEditor.tsx   ← Reassign: the box where speakers are chosen
    DeliveryNote.tsx, WordBox.tsx ← the note beside a name; the box to type added words in
    SaveOrCancel.tsx        ← ✓ and ✕ beside the boxes to type in on the Script page, for people without a keyboard
    StageDirectionBlock.tsx ← a direction as the scene view has it; `DirectionText` gives its colour and signs, `CharacterEditor` changes who comes on or leaves
    InsertedSDBlock.tsx     ← a direction the director added
    DiffView.tsx            ← side-by-side diff: modified (left) vs original (right)
    OnStageSidebar.tsx      ← "On Stage" sidebar panel: characters on stage for the visible scene, actor dots
  LineCounts/
    LineCountPanel.tsx      ← Lines / Words / Time tabs; focus-mode scoped counts
    CountList.tsx           ← the actors or the characters, for all three metrics; a click filters the script
    CountRow.tsx            ← one actor or character: name, counts, bar
    CountChange.tsx         ← a before/after count, "11 / 13 −15%"
  CastingManager/
    CastingManager.tsx      ← the cast or the draft on trial, conflict warnings, actors; ? help
    AuditionBar.tsx         ← saved options, Update Option, + New Option, Choose
    SuggestPanel.tsx        ← suggested cast and its preview
    CharacterCard.tsx       ← actor dropdown with ⚠ conflicts; cut counts; alias editing; character link pills
    NotInDraft.tsx          ← below the cards: those who need no actor, because they are gone or marked for removal
  Dashboard/
    SceneDashboard.tsx      ← works out counts, stage time and actor groups for the tabs; metric/tab state
    dashboardUtils.ts       ← the size of a scene in lines, words or minutes; characters grouped by actor
    SceneList.tsx           ← drag-reorder scene list
    PauseRow.tsx            ← the pause after a scene or part, changed in place
    SongDanceRow.tsx        ← a song or dance of a scene and the minutes added for it
    SplitSuggestions.tsx    ← the places where a scene could be divided
    SplitDialog.tsx         ← asks after which line to divide a scene, and shows where the next part would begin
    NoteEditor.tsx          ← the note of an act or a scene, changed in place
    DashboardMatrix.tsx     ← character × scene matrix; actor-grouped headers; totals
    BarChart.tsx            ← the size of each part as bars
    PresenceChart.tsx       ← Tableau-style presence chart; a row for each character along the whole play, in playing order (`lib/cuts/presence.ts`) + scene-level strips; cross-linked filters
    RehearsalGroupings.tsx  ← By Actor scene breakdown + Suggested Rehearsal Blocks (side by side on wide screens)
    IntegrityChecks.tsx     ← missing entrances and exits, presence-only characters and small parts, and the next two
    RemovedCharacters.tsx   ← Removed / Flagged Characters: a card for each, with what is left of the part
    NameDiagnostics.tsx     ← the table of names: how each is written in the play and what the app made of it
    PropsTab.tsx            ← prop words from A to Z, each with the places where it stands
```

## Saving (`lib/project/projectStorage.ts`)

Every edit is saved to `localStorage` at once. `StoredCopy` remembers the stored text its tab last read or wrote, so different text there means that another tab saved. The tab then takes that version over (`SYNC`): on the `storage` event, when it becomes visible, and before every edit. `save` never writes over text the tab has not taken over. When a save fails, the edits stay in memory, `UnsavedNotice` offers a backup, and the save is tried again at the next edit, at a change in another tab, and when a project is deleted.

The home page lists the open project from memory while its edits are not stored, and its backups have them too (`exportStoredProjects`).

Stored projects are checked against `ProjectSchema` in `projectIO.ts`, the same check as for files. One that fails is shown as damaged: its text stays in storage and can be downloaded, and nothing is deleted. So the schema must accept everything an earlier version could store.

## TEI Parsing Notes

The DraCor TEI format uses:
- `<l xml:id="ftln-N">` for verse lines
- `<p xml:id="p-N"><lb xml:id="ftln-N"/>text</p>` for prose (multiple `<lb>` per `<p>` = multiple lines)
- `<lg xml:id="stz-N">` for stanzas (contains `<l>` children)
- Songs: a `Song` label or head, a "sings" direction or `type="song"` starts one; a rhyme scheme alone does not. It lasts until the next direction or prose, and goes on in the next speech when that is a stanza too or has the same singers
- `<l part="I|F" prev="#ftln-N">` — shared verse lines split across speakers; `part="I"` (no prev) starts the chain, `part="I"+prev` marks middle fragments, `part="F"` closes it; `partIndentChars` stores cumulative preceding-text length for proportional indentation
- `<stage>` inside `<sp>`: pre-first-line stages become `Speech.deliveryNote`, but an entrance there becomes a direction of its own (`{speechId}-entrance`); stages between lines split the speech into multiple Speech + SD units; `<stage>` **inside** `<l>` or `<p>/<lb>` become `Line.stageNote` with its type and characters. `Line.stageNotePre` holds the words before it and `Line.text` those after it, which is empty when the direction ends the line. `expandStageNotes` makes units of them, except before the first words of a speech that has a note beside the name: there it joins the note. A second direction in the same line, with words between the two, is in `Line.laterNotes` (three lines in all the plays)
- `<label>` ("Song.") is a direction of its own with the id of the label, such as `lbl-0001`. A `<head>` inside a stanza is a direction in front of its first line. "spoken by Prospero" in the heading of the *Tempest* epilogue is a direction at its start. `StageDirection.heads` has the speeches below a heading: the next one, and the sung ones after it. When all of them are cut, the heading goes too. Two headings stand inside a speech and have no `heads` (*The Winter's Tale* 4.4, *Timon of Athens* 1.2); each goes with the rest of its speech (`resolveUnits`)
- `<sp>` without `who`: `UNNAMED_SPEAKERS` in `TeiParser.ts` has the speakers and the reason for each. Every speaker is in `castList`, also if the source leaves them out of it
- How speeches divide is part of what saved projects store. A parser change that divides one differently needs an entry in `CHANGED_SPEECHES` (`lib/project/changedSpeeches.ts`) and a new `PROJECT_VERSION`. The conversion of old projects lays out each speech with a direction inside as version 1 did and as the app does now, and moves only the work on parts that version 1 showed. Work that version 1 saved but did not show is dropped. Version 2 was only on `main`, between 1.2.2 and the next release; `CHANGED_SINCE_2` has what reads differently since then. So was version 3; since then one direction in *Love's Labor's Lost* 4.3 is part of the note beside the name (`joinNotesOfKing`)
- Top-level body divs: `act`, `prologue`, `epilogue`, `induction` — `divType` on `Act` distinguishes non-act structural divs
- Scene-level div types: `scene`, `chorus`, `epilogue`, `prologue` — `sceneType` on `Scene`
- `<sp who="#CharId_PlayId">` for speeches; `<castItem sameAs="#CharId_PlayId">` for cast list
- `<stage type="entrance|exit|...">` drives on-stage tracking
- `<stage type="dumbshow">` — parsed with `isDance: true`, `stageType` normalised to `"business"` (⊛ cyan indicator)
- `<gap>` — rendered as `[…]` (~4 occurrences across Hamlet, All's Well, Titus Andronicus)

`fast-xml-parser` configured with `preserveOrder: true`.

**Two `<castItem>` formats**: `<role><name>King Claudius</name></role>` (named) vs `<role>A Lord</role>` (minor). TEI-authored names used verbatim; others get a name made from their id (`characterIdToName`).

**Known DraCor data gaps**: Some exit SDs omit characters (e.g. "All but Hamlet exit"). Fix per-production via SD character editor.

**FDT → DraCor normalization**: Raw Folger TEI uses `<div1>`/`<div2>`, `<milestone unit="ftln">`, word-level `<w>`/`<c>`/`<pc>`. DraCor normalizes to TEI P5. Elements absent from DraCor corpus: `<sound>`, `<foreign>`, `<hi>`, `<app>`, `<fw>`.

**The Two Noble Kinsmen** is not in DraCor. `scripts/normalize-folger-tei.py` converts the Folger's file to `tei/the-two-noble-kinsmen.xml`, and stops with an error if a letter of the play would be lost or if it meets a tag it does not know. As in the other plays, a dash gets a space after it ("farewell all.— Once more"), because the app divides words at spaces. What it writes differs from DraCor in a few ways:
- A whole song or poem is one `<seg>` (`type="song"` when it is sung), as the Folger marks it. The parser takes what is sung from that alone.
- A stage direction between two lines of a speech goes inside one of them: at the end of the line before it, or, for "To Emilia." and the like, at the start of the line after it. As an element between the lines it would divide the speech and change its id.
- A direction in several parts ("Flourish." and then an entrance) is one direction, and its entrance or exit decides who is on stage. Saved projects refer to the directions of a scene by their number, so their number must stay the same.
- A verse line that is too long for the printed page is one line. The Folger numbers its second half as a line of its own (`turnunder`), so some line numbers are missing.
- The prologue is `<div type="act" n="prologue">`, because saved projects know its ids.

## Stage Time Engine (`lib/cuts/StageTimeEngine.ts`)

Who is on stage is worked out for each scene on its own, always by `StageTracker` in `lib/cuts/onStage.ts`:

1. **Entrance and exit directions** bring people on and take them off.
2. **No entrance: on from the start.** Whoever is in a scene that has no entrance for them is assumed to be on stage when it starts, such as Brutus and Cassius in *Julius Caesar* 4.3, or Juliet in the tomb.
3. **No exit: on until the end.** Whoever has no exit is assumed to stay until the scene ends. Nobody is carried over to the next scene.

What that means in practice:

- "In a scene" means that they speak there, or that their first direction is an exit. Being named in another direction is not enough.
- Whoever has an entrance is on stage from there, also when they call out before it (Macbeth in 2.2). Whoever has left is off stage until their next entrance, also when they speak.
- A speech with the note "[within]", "[beneath]" or "[off stage]" is heard from off stage and puts nobody on. Notes the director edits count too.
- Members move with their group: "Enter Watch" brings on the First Watchman, unless an entrance names him. "The Watch exits" takes him off. When only some of a group leave ("Cassius exits with some of the Plebeians"), whoever still speaks or leaves later stayed. The ids of the texts say who belongs to which group (`#WATCHMEN.0.1_Rom` to `#WATCHMEN_Rom`). Whoever the director takes out of an exit does not leave with their group in it, and whoever is taken out of their only entrance in a scene does not move with the group there at all: rules 2 and 3 hold for them, and the missing direction is listed.
- The rules apply to the script after the cut. If a speaker's entrance is cut, they are on from the start. A silent character whose entrance is cut is not there, unless an exit of theirs is left.
- The original time follows the same rules in the uncut text, without the director's edits.

**Rules 2 and 3 are assumptions, so the app always warns about them.** A missing direction may be one the director wants to add. `findMissingDirections` lists them scene by scene, whoever enters while on stage or exits while off it, because a direction in between is missing, and whoever speaks while off stage without a note that says so, such as the Lords who say "Amen" at the end of *Henry V* after they have left. The Dashboard, its Integrity tab and the Casting page show the list, and the times of a scene that depend on a missing direction carry a ⚠; totals do not. Once the director adds the direction or the note, the warning goes. An entrance can be inserted above the first speech of a scene (`sceneTop`). `speakersOffStage` lists everyone who speaks from off stage, with or without a note.

- Time accumulates for **all characters on stage** per speech, not just the speaker
- Adding a character to an SD → their cut stage time increases; original unchanged
- Removing → cut stage time decreases; original unchanged

`StageTimeResult`: `byCharacter` (`{ minutes, originalMinutes, scenes[] }`), `moments` (each speech with everyone on stage during it), `totalMinutes`/`originalTotalMinutes`, `pauseMinutes` (included in `totalMinutes`; the original has none), `byScene` (running time of each scene and part: spoken words plus song and dance minutes, without pauses), `warnings` (`"entrance-only"|"few-lines"`, with the scenes where they move or speak). Every scene time in the app comes from `byScene`, and every actor's time from `computeActorTime(stageTime, assignments)`, which counts a moment once when two of the actor's characters share the stage. Never add up the times of characters.

## Line and Word Counts

CutEngine is the single source of truth for every line/word count exposed to UI. Two layers protect that invariant:

1. **Runtime check** — `lib/cuts/countIntegrityCheck.ts` runs on every dashboard render. It cross-checks the counts of characters by unit and by scene, of actors by unit, of the whole play by unit, act and scene, and of the parts of scenes against the totals. On failure it logs `[CountIntegrity]` to the console with the discrepancy list — it does **not** throw, so a regression surfaces in dev/QA without crashing user dashboards.

2. **Unit tests** — with everyone cast, they run `computeCuts` and `runCountIntegrityCheck` and compare the lines and words with what `buildSceneView` shows. `randomEdits.test.ts` does so after random cuts, added words, splits, insertions, new speakers, pauses and songs, and checks that the full text keeps its length. `sceneUnits.test.ts` does so for *Hamlet* with cuts and other speakers in every scene, because some faults show only after the first act, and counts the printed lines of all plays.

A printed line is one line. `ResolvedSpeech.lineCounts` holds the lines of a unit. Never use `lines.length` or `lineCount` of a part: the halves of a divided line would count twice.

**When to extend**: any time a new aggregation is exposed to UI (new `byX` field in `LineCounts`), add an invariant to `runCountIntegrityCheck` that cross-checks it against `byCharacter` (or another already-trusted total) and add any new kind of edit to `randomEdits.test.ts`. Rule of thumb: any UI count must be derivable from `lineCounts.byUnit` without re-interpreting cuts/edits.

## Doubling Limits (`lib/cuts/CastingUtils.ts`)

`computeDoublingLimits(play, cut, settings)` gives, for each pair of characters who should not share an actor, the reason. The Casting page (conflict list, ⚠ badges, dropdown warnings, "can also play" lists) and Suggest all use it, so they cannot disagree.

| Reason | Meaning |
|--------|---------|
| `together` | They are on stage at the same time, by the rules under [Stage Time Engine](#stage-time-engine-libcutsstagetimeenginets) |
| `unplaced` | Both speak in a scene where one of them speaks from off stage (`speakersOffStage`), so the text does not say whether they meet |
| `quickChange` | One enters less than the quick-change threshold after the other exits |

### Quick-change warnings (`lib/cuts/QuickChangeEngine.ts`)

`computeQuickChanges` detects turnaround gaps below `settings.quickChangeThresholdMinutes` (default 2.0 min). A gap starts when the last character an actor has on stage leaves it, and ends at the actor's next entrance; when that is the same character, there is nothing to change. Each `QuickChangeWarning` carries the two characters, `exitLocation`/`enterLocation` (`Act 1, scene 2: ~l.47`, or `at the start`) and `gapMinutes`. The line number counts every speech of the scene up to that point regardless of cut status, to match the printed text.

## Minimum Cast Suggestion (`lib/cuts/CastingUtils.ts`)

`suggestMinimumCast(chars, limits, options)`, graph colouring (DSATUR):

1. Characters who must share an actor (`links`) become one part, whatever the limits say. Characters of the same name, such as a messenger in two acts, become one part too, but only where that breaks no limit and costs no extra actor
2. With `alreadyCast`, what an actor plays already is one part that never moves. The other parts can go to these actors too (`joins`), or to new ones (`groups`). `chars` must hold everyone, also those already cast, and `desiredActorCount` counts all actors
3. The other parts: `shareOut` searches for one number of actors. Next is always the part that can go to the fewest actors. Parts that clash with fewer others than there are actors always find a place, so they go last. When nobody can take a part, it steps back to the last part that is in the way, until everything was tried or `MAX_LOOKS` is reached. It tries two orders: the actor with the fewest lines first, then the first who fits. Then the same with one actor fewer. This gives `fewestActors`. In all 38 uncut plays no smaller cast is possible. Compared with an exhaustive search (December 2026), Replace was one actor too high in 1 of 8,351 cut scripts, and Extend in 19 of 33,404 casts. So the page says "fewest found", not "minimum"
4. Fewer actors wanted: merge the two groups with the least shared time, again and again. Then move one part at a time to the actor where it costs least, for as long as that lowers the shared minutes or, where they are equal, the number of limits. Parts already cast stay, linked parts move together, and no actor is left without a part. More wanted: the actor with most parts gives up their second largest; when there are no more parts, characters with one name are separated
5. `conflicts` lists every doubled pair who meet, or may. For the costume changes, `SuggestPanel` runs `computeQuickChanges` on the suggested cast, so its preview lists what the page will show after Apply

## Cast and Cast Options (`lib/project/castOptions.ts`)

- The cast is `project.assignments`. The chosen option (`activeCastOptionId`) is its saved copy: `setCast` writes every change on the Casting page to both. `followingOption` says which option that is; there is none while the option is ahead of the cast
- The cast is for all drafts of the script, so a suggestion goes into it with `recast`: characters who are not in the open draft keep their actor, or go with the other of their must-double pair
- Audition Mode works on a draft, held in memory by `AuditionModeContext`: a saved option plus the unsaved changes. The draft reaches its option with Update Option, a new option with + New Option, and the cast only with Choose. Leaving drops it
- Update Option on the chosen option leaves the cast alone and marks the option `aheadOfCast` until it is chosen again or the two are the same again (`checkAhead`). If the cast is changed in the meantime, it is no longer that option, and is saved as "Working cast" when Auditions next opens
- An option without `characterLinks` uses those of the cut. Choosing an option with its own moves them to every cut. Before the pairs of the cuts change, `keepPairs` gives the other options a copy of the pairs they used
- Another tab can remove an actor who has parts in a draft. `partsOf` leaves such parts out of the draft, and `dropPartsOfGone` takes them out when an option is saved

## Word Import (`lib/import/`)

`alignWords` pairs the words of a document with the words of the play, so the layout of the document does not matter. Phrases of six words that occur once in both texts are paired first; matches grow back to the start of their speech and then outward; the longest common runs fill what is left. Speaker names and stage directions are paired too, so that they are recognised and left alone. `parseWordCuts` then cuts exactly the highlighted words and lists the highlighted text that it did not find.

## Character Aliases

Per-cut display-name overrides (`Record<characterId, string>`). Never alters `Play` data. Propagated via `resolveCharacterName()`. Alias editing: click the name, or the pencil that shows on the card → inline input → Enter/blur. Cleared by deleting the key. Cloned when duplicating a cut.

## Character Links

Same-actor pairs (`Array<[charIdA, charIdB]>`, lexicographic order for stable equality). The pairs belong to the cast, so `TOGGLE_CHARACTER_LINK` changes the pair in every cut, and a new or imported cut starts with the pairs of the active one. Links feed into `suggestMinimumCast` as `links` and override every doubling limit (encodes dramaturgical decision). Links and `markedForRemoval` are part of the cut, but Undo and Redo leave them alone (`notUndone` in `ProjectStore.tsx`): those are on the Script page, which never shows the pairs, and shows a mark only in the bar above a script filtered to that character, so a change would be easy to miss.

## Scene Dashboard Tabs

**Tab 1 — Scenes & Pauses** (`SceneList.tsx`): drag-reorder via grab handle, dispatches `SET_SCENE_ORDER`; **+ Add pause** inserts named intermissions with durations. A scene can be divided into parts: `ADD_SCENE_SPLIT` and `REMOVE_SCENE_SPLIT` carry the expanded units of the scene (`sceneUnits`), and pauses at divisions get new keys when the divisions change.

**Tab 2 — Matrix** (`DashboardMatrix.tsx`): character × scene grid, cut-only values. Actor-grouped column headers. Column click filters rows. `buildCharSceneMatrix` in the same file re-buckets `lineCounts.byUnit` onto the rows (`sceneEntries`: scenes, and parts of divided ones) — it does **not** re-interpret cuts/edits. `resolveScene` is the only place that decides what is cut, what words are left and who speaks.

**Tab 3 — Charts** (`BarChart.tsx` and `PresenceChart.tsx`): **Bar**, the size of each part; **Presence**, when each character speaks.

**Tab 4 — Rehearsal** (`RehearsalGroupings.tsx`): By Actor (scenes per actor) + Suggested Rehearsal Blocks (`buildRehearsalBlocks`: scenes with a similar cast, not only neighbours). Among the scenes of 10 minutes or more, those with at least 80% of the largest speaking cast are blocks of their own, or, when **Your parts** is chosen, one block for each part that the director made. What is in no block is listed below.

**Tab 5 — Props** (`PropsTab.tsx`): prop words found by `scanProps`.

**Tab 6 — Integrity** (`IntegrityChecks.tsx`): Missing entrances and exits, scene by scene (`MissingDirections.tsx`); presence-only characters and small parts, with their scenes. Removed / Flagged Characters (`RemovedCharacters.tsx`): what is left of each. Name Diagnostics (`NameDiagnostics.tsx`): collapsible table showing Character ID · Folger Cast List · Folger Speaker Name · ID-Normalized · SD References (with the places of each word) · Resolved, sky-blue rows for aliased characters.

The open tab is in the address (`?tab=`), so the browser's Back button returns to it.

## Removing a Character (`lib/cuts/removeCharacter.ts`)

**Gone** means that the play gives a character a speech, an entrance or an exit, and the cut leaves none (`fullyCutCharacters`). It is always worked out from the cut and never stored, so it is the same whether the director cut by hand or used **Remove…**. The marks (⚑, `markedForRemoval`) are a separate thing: a plan, which changes nothing in the script.

- `removeCharacter` makes the same changes as the ordinary edits would: speeches cut or given to somebody else, and lists of directions. So everything that reads a cut needs no special case, and one step of Undo takes it back
- Whoever gets the speeches (the heir) is on stage whenever one of the two would have been. `StageTracker` says when that begins and ends, also for people who move only with a group ("Enter Citizens" for First Citizen). Entrances and exits in between lose both, and are cut when they are about nobody else
- When a group is removed, its members who are still in the draft get into the lists by name, or nobody would bring them on
- A direction from which the director took everybody by hand is cut too when it was about this character
- Speeches the director added are deleted when nobody is left to say them
- What it changed is stored in `Cut.removals`, in the order the removals were made: who was removed, who the heir is, and for each unit who had it before and after. Who comes on and leaves for whom depends on the removals before, so `bringBackCharacter` takes this one and all later ones back and makes the later ones again (`withoutRemoval`). The result is the draft as if this character had never been removed, except that added speeches which the removal deleted do not come back: they are not in the record, and only Undo restores them
- Where a unit is not as the removals left it, the director has changed it, and the change stays. A speech that somebody else says by now stays theirs, and what one of the others was given after their own removal is left alone when that removal is made again. Where the director had taken one of the others out before that removal, nobody stands in for them. Heirs, and members of a removed group, who have nothing to do with the one who comes back enter and leave where they did (`involved`). `applyCuts` takes what is cut by hand out of the record, so it stays cut; the Cut tool also passes on speeches in the selection that are cut already, and dividing a speech divides its record (`redivide`)
- Only for someone cut by hand, who has no record or is still gone afterwards, does it put in what the play has. Characters who are gone and would come back with it, such as in an exit of the two together, are taken out again
- The words of a direction are never changed. `characterParts(…).namedOnly` finds the ones that still have the name. `characterNames` and `namedInText` in `directionText.ts` have the rules: a name that several characters have, or that only stands above speeches ("KING"), means whoever speaks in the scene or is listed; "Tranio as Lucentio", "Siward's son" and "Sir John Falstaff" are not about Lucentio, Siward and a servant called John
- `lib/__tests__/removeCharacter.test.ts` removes characters of every play and brings them back

## Speech Reassignment

`Cut.speechReassignments?: Record<unitId, characterId[]>`. **⇄ Reassign** tool → click the name → box with the new speakers. Reassigned: original in red strikethrough, new in green. `↩ restore` takes back the new speakers, the cuts, the added words and the change to the note beside the name. In `LineCounts`, the original counts stay with the printed speakers, and what is left goes to the new ones.

## Running Line Counter

Scene-relative line number every 5 lines (`text-stone-700`). Standard mode: counts all lines (original position). Clean and the left of Side by side: the lines left, added lines included. The right of Side by side counts as Standard does. `LineNumber.tsx` shows it for printed and added speeches. `buildSceneView` gives each line an `originalNumber` and a `keptNumber`; every view and export picks one of them.

## Contexts of a Project's Pages

`app/projects/[projectId]/layout.tsx` holds them, so what they keep stays while people go from page to page: `ViewModeContext` (view, line numbers, the scene in focus), `MetricContext`, `EditModeContext` (the active tool; the Script page puts it down when it is left), `EditNavContext`, `SearchContext`, `AuditionModeContext`.

## MetricContext (`lib/ui/MetricContext.tsx`)

`metric: "lines"|"words"|"time"`. Act/scene headers read metric. Switching to Time tab in `LineCountPanel` sets `metric = "time"` → all headers show minutes. The reading speed is no part of it: read `project.settings?.wordsPerMinute ?? DEFAULT_WPM` (`lib/cuts/onStage.ts`).

## Speed of the Script Page

A long play has thousands of lines on this page, so it avoids doing the same work twice:

- `resolveScene` remembers the scenes of the last cut it was asked for, by the cut and cast list objects themselves. It also makes the Casting page answer faster while an actor's name is typed. This is safe only while nobody changes a cut, or what `resolveScene` gives, in place.
- `SceneBlock` and `DiffView` are wrapped in `memo`: typing in Find does not draw the script again. A function or object made anew on each render and passed to them undoes this, so `ScriptEditor` keeps its own with `useCallback` and `useMemo`.

## Character ID Normalization

`characterIdToName(id, castList)` in `TeiParser.ts` — fallback for characters in SDs with no `<castItem>` entry (e.g. `#PLAYERS_Ham` → readable name).

---

## Data Model

See [CLAUDE.md](../CLAUDE.md#data-models) for the authoritative `Play` and `Project` type definitions with inline annotations.
