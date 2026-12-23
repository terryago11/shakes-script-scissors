# Code review, December 2026: everything that was found

This is the record of what was wrong in version 1.2.2, and in the released 1.2.1, which has the same code. What changed for people who use the app is in [CHANGELOG.md](./CHANGELOG.md). File names and line numbers are those of version 1.2.2: `git show f972dd7:<file>` shows the old code.

The first round found 162 faults, each confirmed by a second reviewer. The later rounds went over the fixes themselves and over parts the first round had only touched. Every fault in this list is fixed, except where it says otherwise.

## Still open

| | What | Why |
|---|---|---|
| C108 | Single lines and words cannot be cut with the keyboard alone | Whole speeches can. The text itself would have to become something the keyboard can move through. Left as it is, by decision |
| | Word import, *Cymbeline* 5.5: in a document that leaves out the note "reads" beside the Soothsayer's name, the first five words of the prophecy ("Whenas a lion's whelp") can get the highlighting of the same words in 5.4, and the other way round | One place in all the plays. Left as it is, by decision |
| | 37 plays have a space after opening quotation marks and brackets ("“ keeping", "( In fair Verona"), in about 1,500 lines | The DraCor files have it. Taking it out moves every word behind it, so saved projects would have to be converted for each of these lines. Left as it is, by decision |

## First round

| Severity | Number |
|---|---|
| critical | 6 |
| high | 34 |
| medium | 74 |
| low | 48 |

### Critical: loses work, or a main feature is wrong

**Casting**

- **C111** You cast the show on the normal Casting page while it says you are on 'Default', try another option in Auditions, then go back to Default. Everything you cast since Default was first saved is gone, with no warning and no undo. `components/CastingManager/CastingManager.tsx:821`

**Cue scripts and exports**

- **C40** You cast an actor and print their cue script. About one cue in three is wrong: it gives the end of a speech spoken earlier, not the one said just before their line, so they would come in at the wrong moment. `lib/cuts/CueScriptBuilder.ts:134`
- **C148** You give a speech to a different character and export to Word. The Word script still prints the old character's name, so the wrong actor is told to speak it. Speeches shared by two characters print the first name twice, even in an uncut play. `lib/export/renderScriptDocx.ts:39`

**Saving and saved projects**

- **C86** You open an older backup, or a copy a colleague sent back, from the home page. It instantly replaces the current version of that production with no warning and no undo. `app/page.tsx:76`

**Script, counts and play texts**

- **C1** Open Macbeth, Merchant, Twelfth Night, Two Gentlemen or 12 other plays and the letters read aloud in prose are simply not there. Lady Macbeth's 14-line letter is missing from the script, her line count and her cue sheet, with no warning. `lib/folger/TeiParser.ts:437`
- **C2** King Lear Act 4 Scene 4, where Cordelia and the Doctor search for Lear, does not exist in the app. Cordelia's and the Doctor's scripts skip it, and nothing tells you. `lib/folger/TeiParser.ts:177`

### High: wrong results that people would rely on

**Casting**

- **C52** You trim long speeches with the Cut tool. The line count falls, but the running time, each character's stage time and the quick-change warnings do not move. Only cutting whole speeches shortens the show. `lib/cuts/StageTimeEngine.ts:247`
- **C53** The dashboard tells you to add a missing entrance. You add it, the warning clears, but the character still has no stage time, is not listed on stage, and doubling clashes with that character are not caught. `lib/cuts/StageTimeEngine.ts:151`
- **C110** If you ask Suggest for fewer actors than its minimum, it puts parts on the wrong performers and can create someone literally called 'Actor NaN'. The resulting doubling has far more on-stage clashes than it needs to, and the clash list describes a different casting from the one you get. `lib/cuts/CastingUtils.ts:295`
- **C112** In plays with numbered citizens, servants or lords, Suggest can give one actor two characters who are talking to each other, and the page still says there are no doubling conflicts. `components/CastingManager/CastingManager.tsx:57`
- **C113** You tell Suggest you have 17 actors for Hamlet and it still casts 13, leaving some people with eight small parts. It never says it ignored your number. `lib/cuts/CastingUtils.ts:369`
- **C114** After you cut a whole scene, including its entrances and exits, Casting still warns about clashes and costume changes in that scene. Suggest also asks for more actors than your version needs. `components/CastingManager/CastingManager.tsx:61`
- **C116** The first time you add actors and go straight into Auditions, nothing is a trial. Every change you make goes into your real cast, even though the blue audition bar is showing. `components/CastingManager/CastingManager.tsx:131`
- **C130** When a director divides a scene into parts A and B, that whole scene disappears from every actor's rehearsal call list, and each actor's totals shrink. Nothing on screen says so. `components/Dashboard/RehearsalGroupings.tsx:117`
- **C131** In an uncut Julius Caesar, the Time view says Brutus and Cassius are not on stage for their big quarrel scene, because they stayed on from the scene before. Their rehearsal lists by time omit it and nothing warns the director. `lib/cuts/StageTimeEngine.ts:168`
- **C149** You download the casting sheet after assigning roles. Any character name longer than about nine letters spills onto the rows below, so on cards for actors playing several parts the role names print on top of each other. `lib/export/castingGridPdf.ts:269`

**Cue scripts and exports**

- **C30** After a Word import, a speech you cut that has a stage direction inside it, such as '[To Barnardo.]', looks cut on screen. The actor's cue script still prints everything after the direction. `lib/cuts/CueScriptBuilder.ts:73`
- **C147** Downloading all cue scripts as a ZIP silently loses people. Two actors with the same name get one file, and every actor whose name is written wholly in a non-Latin alphabet shares a single nameless file holding only the last one. `app/api/export/cue-scripts-zip/route.ts:43`
- **C150** You cut one line inside a speech, export the HTML and switch it to Standard to review your cuts. The line is simply missing, with no strike-through, so nobody can see that anything was cut there. `lib/cuts/HtmlExporter.ts:270`
- **C154** An actor opens the shared HTML script and clicks their character to see their part. Lines they speak together with others are left out: the Second and Third Witches each lose 21 of 48 lines, including 'Double, double toil and trouble'. `lib/cuts/HtmlExporter.ts:601`

**Saving and saved projects**

- **C19** You highlight a few lines in the middle of a long speech in Word and import it. If the speech is one paragraph in Word, those cuts vanish, and the app shows a green match score with no warning. `lib/import/WordCutParser.ts:393`
- **C20** You highlight a whole speech in Word, but a stage direction such as 'She exits.' follows it unhighlighted. The import leaves the entire speech in the script and does not tell you. `lib/import/WordCutParser.ts:221`
- **C21** You highlight one word to cut it once. The import cuts that word from every line of the speech that contains it, and can remove a whole line when the line repeats the word. `lib/import/WordCutParser.ts:420`
- **C23** You highlight a speech that is interrupted by a stage direction, such as Horatio's when the Ghost enters. The import cuts only the part before the interruption, and the rest stays in with no warning. `lib/import/WordCutParser.ts:288`
- **C29** After importing cuts from Word, you change your mind about a few cut lines and click Restore on the speech. Nothing happens, however often you click. `lib/project/ProjectStore.tsx:224`
- **C45** You cut some lines in a speech, then split it. The cuts in the second half quietly come back, and if you had given the speech to another character, the second half returns to the original one. `lib/project/ProjectStore.tsx:593`
- **C87** With Script open in one browser tab and Casting in another, the next change in either tab silently wipes everything saved from the other. `lib/project/ProjectStore.tsx:960`
- **C88** You save several casting options, then use Suggest > Replace. Every saved option now points at actors who no longer exist, so all their parts show as Unassigned and the options cannot be recovered. `lib/project/ProjectStore.tsx:483`
- **C118** You save changes to an audition option and exit without choosing it. When you come back, that option shows your current cast instead of what you saved, and the next save wipes the earlier work. `app/projects/[projectId]/layout.tsx:677`

**Script, counts and play texts**

- **C3** Edmund's forged letter in Lear, Malvolio's letter and Artemidorus's warning appear as one long block with words stuck together ('agemakes', 'keepsour'). They count as one line and you cannot cut a line inside them. `lib/folger/TeiParser.ts:1169`
- **C4** When a character is sent off in the middle of someone else's speech, the app does not notice the exit. The Vintner in 1 Henry IV is timed at 28 minutes instead of under one, is wrongly blocked from doubling, and his sheet never tells him to leave. `lib/folger/TeiParser.ts:356`
- **C46** You insert a new line, then a reply just below it. The box closes and the reply never appears on screen or in any script, although it is saved in the file. A second stage direction added in the same place vanishes too. `lib/cuts/expandUtils.ts:131`
- **C62** If a director starts the drag on the speaker's name, the margin bar, a stage direction or an already-cut speech, the first line they highlighted is left in. A whole-speech cut then leaves a stray one-line fragment. `lib/cuts/resolveSelection.ts:56`
- **C65** Dragging across a page counts as dozens of separate edits. One press of Undo barely changes anything, and after 20 presses some speeches are still cut and all earlier undo history is gone. `components/ScriptEditor/ScriptEditor.tsx:829`
- **C66** While typing in a dialog with an edit tool on, Ctrl/Cmd+Z does not undo the typing. It silently undoes the last script cut behind the dialog, and saving the dialog makes that permanent. `components/ScriptEditor/ScriptEditor.tsx:283`
- **C68** On a normal desktop window the Info / On Stage tabs are hidden behind the scene bar, so the On Stage panel cannot be opened with the mouse. `components/ScriptEditor/ScriptEditor.tsx:961`
- **C69** When you focus on one scene, the counts panel ignores lines you have cut and speeches you have given to someone else. It contradicts the scene heading beside it. `components/ScriptEditor/ScriptEditor.tsx:31`
- **C75** Side by side, the view meant for reviewing changes, does not show speeches given to another character or stage directions you added. `components/ScriptEditor/DiffView.tsx:276`
- **C76** In Side by side, if the left column shows a version other than the active one, your cuts and restores silently change the active version instead of the one you are looking at. `components/ScriptEditor/ScriptEditor.tsx:1089`

**Server and desktop app**

- **C6** The Two Noble Kinsmen ends without its Epilogue, and the Jailer's Daughter's song and the Schoolmaster's blessing in 3.5 are missing from the script and the actors' sheets. `scripts/normalize-folger-tei.py:249`

### Medium

**Casting**

- **C16** In Romeo and Juliet and seven other plays with a prologue or induction, quick-change warnings point to the wrong place. A change between 1.1 and 1.2 is listed as Act 2. `lib/cuts/QuickChangeEngine.ts:77`
- **C17** The 'On Stage' list keeps people from earlier acts. In Hamlet's graveyard scene it still lists the First Player, and Juliet is listed in Mantua. `lib/cuts/StageTimeEngine.ts:499`
- **C38** If you split a scene at a line just after a stage direction inside a speech, all the stage time goes to Part A and Part B shows zero. `lib/cuts/StageTimeEngine.ts:151`
- **C54** You set an interval after a scene, then divide that scene into parts. The interval still shows in the list but is no longer counted in the running time. `lib/cuts/StageTimeEngine.ts:326`
- **C56** If you have divided a scene into parts, the On Stage panel says nobody is on stage in that scene. `lib/cuts/StageTimeEngine.ts:518`
- **C58** The dashboard gives two different running times for the same uncut play. For Hamlet the headline says 4h 1m, but its own scene times add up to 3h 40m. `lib/cuts/StageTimeEngine.ts:253`
- **C93** In Auditions, typing 0 as the desired number of actors and saving makes a backup the app refuses to open, cuts and all. `components/CastingManager/CastingManager.tsx:1150`
- **C115** While looking at an audition option where Bob has no part, you click the x next to his name. He is removed at once from your real cast too, without asking, and his real parts become unassigned. `components/CastingManager/CastingManager.tsx:1412`
- **C117** You save a new casting option and keep working, assuming you are now editing it. Your changes are saved over the old option instead, and the new one stays as it was. `components/CastingManager/CastingManager.tsx:903`
- **C119** In Auditions, clicking x to remove one 'must double' pairing leaves that one in place and hides all the others. Clicking again brings them all back. `components/CastingManager/CastingManager.tsx:230`
- **C120** When you force a smaller cast, the preview's list of 'pairs on stage together' leaves out some real clashes, and about half of what it does list are characters who never meet. `lib/cuts/CastingUtils.ts:349`
- **C121** You say Mercutio must be played by whoever plays Romeo, and Romeo is already cast. Extend hands Mercutio to a new actor anyway, then flags the clash it just made. `components/CastingManager/CastingManager.tsx:363`
- **C125** If you cut a character's own lines and then give them someone else's, Casting still calls them 'fully cut' and will not let you cast them. If you give away all of a character's lines, it still asks for an actor. `components/CastingManager/CastingManager.tsx:497`
- **C132** If you cut a small part entirely, lines and entrances, and the actor is still cast in it, the suggested rehearsal block goes on calling that actor for the scene. `lib/cuts/SceneSubdivisionUtils.ts:222`
- **C133** If you split a speech and give the second half to another character, or write a new speech for someone, the suggested rehearsal block does not call that actor for the scene, even though the By Actor list does. `lib/cuts/SceneSubdivisionUtils.ts:220`
- **C134** In about 1 suggestion in 28, accepting the app's own suggested place to divide a scene puts the divider in the middle of someone's speech. `lib/cuts/SceneSubdivisionUtils.ts:255`
- **C135** When you add 10 minutes for a dance, the show's running time goes up but the scene's own time does not, so one actor can appear to be on stage longer than the scene lasts. `components/Dashboard/SceneDashboard.tsx:168`
- **C136** If you remove a character by giving their speeches to someone else, the Integrity tab still says those speeches remain. A character who was cut but then given new lines is reported as cleanly removed while still speaking. `components/Dashboard/IntegrityChecks.tsx:1029`
- **C138** If you divide a scene and look at rehearsal blocks by part, an actor who came on in Part A and stays on silently in Part B, like the sleeping Titania, is not called for Part B. `components/Dashboard/RehearsalGroupings.tsx:161`
- **C140** Dividing a scene into parts makes the actor name tags on that scene vanish, as if nobody were in it. `components/Dashboard/SceneList.tsx:404`
- **C141** After you cut a speech that has a stage direction inside it, the Presence chart still draws it as fully spoken. Any speech cut in stages with the Cut tool looks the same. `components/Dashboard/PresenceChart.tsx:182`
- **C143** The props list still includes props from lines you have trimmed out, and it never picks up props from stage directions you add. Many line references point to the end of the speech rather than the line. `lib/cuts/PropsEngine.ts:126`
- **C155** You flag a role for removal, or cut a small role's own lines and hand it someone else's speech. The casting sheet still lists the removed role, leaves out the one with new lines, and shows that actor as having nothing to play. `lib/export/castingGridPdf.ts:83`
- **C156** You cast a play with a small company, so some actors have many roles, and download the casting sheet. One card runs off the page and its remaining numbers are scattered one per page across dozens of nearly blank sheets. `lib/export/castingGridPdf.ts:164`

**Cue scripts and exports**

- **C27** If your Word script uses Shift+Enter or tabs inside a speech, that text can disappear when the file is read, along with any highlighted cut on it. `lib/import/DocxHighlightExtractor.ts:142`
- **C41** If you cut a whole speech that has a stage direction inside it, or cut a speech line by line, the actor's script still shows the cue for it. The clean Word script still shows the character's name with nothing under it. `lib/cuts/CueScriptBuilder.ts:97`
- **C44** If you add a stage direction after a speech that already has one inside it, it appears on screen and in the full script but is missing from the actor's cue script. `lib/cuts/CueScriptBuilder.ts:60`
- **C152** If an actor, a renamed character or an inserted line uses letters such as Ł, ř or Hebrew, the cue-script PDFs in the ZIP and the casting sheet print nonsense symbols there, with no warning. `lib/export/cueScriptPdf.ts:79`
- **C153** You cut a speech, then some people work from the exported HTML and others from the app or the Word script. After the first cut in a scene the line numbers no longer agree, so 'go from line 40' means different lines. `lib/cuts/HtmlExporter.ts:253`
- **C158** You reassign a speech or rename a character, then open the exported HTML's side-by-side view to compare with the original. The 'Original' side shows the new name and also lists stage directions you added, so those changes look as if they were always there. `lib/cuts/HtmlExporter.ts:629`
- **C159** You mark a line as sung with the Song/Dance tool. The app shows it as sung, but the HTML, the Word script and the cue scripts all print it as ordinary speech. In some mixed speeches, spoken lines are printed as if sung. `lib/cuts/HtmlExporter.ts:294`
- **C162** An actor drills lines and taps Reveal for the last speech of a scene. Nothing appears, because the text is below the screen, and the button already says 'Next Scene', so it is easy to skip their final speech. `lib/cuts/LineBuddyExporter.ts:419`

**Saving and saved projects**

- **C22** You highlight part of a line that contains an apostrophe or hyphen, such as "oppressor's wrong". The import ignores that cut without telling you. `lib/import/TextNormalizer.ts:116`
- **C24** Some lines have a stage direction in the middle, such as '[Aside.]'. If you highlight words before the direction, the import cannot match them. If it falls at the start of a speech, the whole speech is skipped. `lib/import/WordCutParser.ts:301`
- **C25** You highlight the Induction of The Shrew or the Prologue of Romeo and Juliet to cut it. The import skips it and does not say so. `lib/import/WordCutParser.ts:533`
- **C48** You add a reply after a long speech, then split the speech. The reply jumps into the middle and interrupts the speaker. `lib/project/ProjectStore.tsx:593`
- **C49** You split a speech, cut lines in the second half and add a new line after it, then merge the halves. The cuts come back and your added line disappears without a message. `lib/project/ProjectStore.tsx:609`
- **C50** You give the end of a speech to a second character, then split the first half again. The old split point disappears and the second character is handed the lines in between. `lib/project/ProjectStore.tsx:593`
- **C55** You divide a scene in two, then add another division earlier in it. The first part is too long, the middle part shows 0, and lines are counted twice in the table totals. `lib/project/ProjectStore.tsx:843`
- **C89** If the browser's storage fills up, the app keeps showing your edits but stops saving them and says nothing. They vanish at the next reload. `lib/project/ProjectStore.tsx:967`
- **C90** If you have more than ten projects, 'Save all' downloads only ten and gives no sign that the rest were skipped. Clicking again saves the same ten. `app/page.tsx:98`
- **C91** You mark characters for removal, then clone the draft. In the clone they are back in the play and get cast again by Suggest. `lib/project/ProjectStore.tsx:239`
- **C92** You split a scene into three parts with an interval after the first. Removing only the last split also deletes that interval and shortens the running time. `lib/project/ProjectStore.tsx:869`
- **C94** You set a must-double pair in Auditions and choose that option. The pair disappears from the Casting page, so Suggest and the conflict warnings ignore it. `lib/project/ProjectStore.tsx:534`
- **C96** You rename the production in Settings and click the big 'Save Project' button. The new name and speed are thrown away, and the file downloads with the old ones. `components/SettingsModal/SettingsModal.tsx:241`
- **C99** The guide says you can rename a draft by double-clicking it or delete it with a trash icon, but neither control exists. A mistaken draft stays forever. `components/SettingsModal/SettingsModal.tsx:187`
- **C101** You save a project and open it on another computer. Your rehearsal block lengths and minimum stage time quietly return to the defaults. `lib/project/projectIO.ts:94`
- **C157** If your login has expired or the server hiccups when you export the Word script, HTML script or casting sheet, the window closes and nothing downloads. There is no message to say it failed. `app/projects/[projectId]/layout.tsx:287`

**Script, counts and play texts**

- **C5** In Much Ado 4.1 the direction 'All but Beatrice and Benedick exit' is missing. The app thinks Hero, Leonato and the Friar stay on stage through the whole Beatrice and Benedick love scene, and their sheets show no exit. `lib/folger/TeiParser.ts:1033`
- **C31** When you cut a speech that has two or more stage directions inside it, the text after the second direction stays in the script and in the line counts. `lib/cuts/CutEngine.ts:107`
- **C32** You click 'restore all' on a scene, and part of a speech with a stage direction inside it stays crossed out. Speeches cut line by line in a Word import stay cut as well. `components/ScriptEditor/SceneBlock.tsx:219`
- **C33** You add a new line after a speech that has a stage direction inside it. The line is saved but never appears anywhere, so it looks as if nothing happened. `lib/cuts/CutEngine.ts:99`
- **C34** You give a speech to another character, but if it has a stage direction in the middle only the first part moves. The rest stays with the original actor until you reassign it too. `lib/cuts/CutEngine.ts:66`
- **C35** You split a line that has a stage direction in the middle. The words before the direction now appear twice, and the split lands in the wrong place. `lib/cuts/expandUtils.ts:47`
- **C36** You cut a whole speech that has a stage direction inside it. The clean script and the Word export still show the character's name with nothing under it, plus the leftover direction. `components/ScriptEditor/ScriptEditor.tsx:818`
- **C47** To share a speech between three actors you split it, then split the second half. Nothing happens and there is no message. The same goes for text after a stage direction inside a speech. `lib/cuts/expandUtils.ts:34`
- **C61** With the Cut tool on, triple-clicking a line to select it also strikes out the entire line below it. `lib/cuts/resolveSelection.ts:104`
- **C63** On a line where you have added words, ending a cut inside the added words strikes the rest of the original line too. Starting the cut there does nothing. `lib/cuts/resolveSelection.ts:97`
- **C64** If the mouse is let go over the page margin or the counts panel while dragging a cut, nothing is cut. The text just stays highlighted, with no message. `components/ScriptEditor/ScriptEditor.tsx:1018`
- **C67** On Windows and Linux the Redo keyboard shortcut does nothing. The Redo button still works. `components/ScriptEditor/ScriptEditor.tsx:286`
- **C70** After using Focus or Side by side once, the scene label stops following your scrolling. The Focus button then jumps you back to the wrong scene. `components/ScriptEditor/ScriptEditor.tsx:504`
- **C72** Choosing ALL for the second part of a divided speech gives the lines to every character who enters anywhere in the play, not just those on stage. `components/ScriptEditor/SceneBlock.tsx:420`
- **C74** Clicking an actor to see only their part leaves out speeches you reassigned to them and lines they share as second speaker, although the panel counts those lines. `components/ScriptEditor/SceneBlock.tsx:380`
- **C77** The 'original' column drops words that come before a direction in the middle of a line, and it shows your edited delivery notes as if they were original. `components/ScriptEditor/DiffView.tsx:321`
- **C78** If you give a line shared by several characters to someone else, the Clean script still prints the old names above it. `components/ScriptEditor/SpeechBlock.tsx:1095`
- **C79** After cutting some lines inside a speech, Clean view's line numbers still count the removed lines, so they run too high for the rest of the scene. `components/ScriptEditor/SceneBlock.tsx:246`
- **C81** Editing a stage direction you added needs Save pressed twice. After the first press the same dialog is still there, and closing it throws your change away. `components/ScriptEditor/InsertedSDBlock.tsx:138`
- **C83** Stepping through your edits skips the first one and never visits cuts made in the second part of a divided speech. `components/ScriptEditor/ScriptEditor.tsx:232`
- **C84** While reviewing your cuts one by one, restoring one sends you back to the start of the list, so you lose your place every time. `lib/ui/EditNavContext.tsx:35`
- **C85** Find cannot find words you added to a line, and it lists matches it cannot take you to: added speeches, lines already cut in Clean view, and other scenes while focused. `components/ScriptEditor/ScriptEditor.tsx:625`
- **C108** Someone who can't use a mouse cannot cut lines, reassign speeches or split them, because those controls can't be reached from the keyboard. *(partly fixed: whole speeches yes; single lines and words still need a mouse or touch)* `components/ScriptEditor/SpeechBlock.tsx:332`

**Server and desktop app**

- **C7** In The Two Noble Kinsmen the opening song is one huge line with the printed page heading 'ACT 1. SC. 1' in the middle of the lyrics, as if the Boy sings it. `scripts/normalize-folger-tei.py:287`
- **C8** Export any Two Noble Kinsmen actor's cue script as PDF and the stage directions run down the page one word per line. `scripts/normalize-folger-tei.py:72`
- **C9** The Two Noble Kinsmen has no asides, 'sings', 'within' or mid-speech exits at all, because they were stripped when the text was converted. `scripts/normalize-folger-tei.py:108`

### Low

**Casting**

- **C18** The Integrity tab says some characters never speak, or have only a few lines and could be cut, when they actually speak in shared lines. In As You Like It the Second Page sings a whole song but is shown with 3 lines. `lib/cuts/StageTimeEngine.ts:364`
- **C57** After you cut a character's entrances, the casting suggestion can still say they share stage time with others. `lib/cuts/StageTimeEngine.ts:450`
- **C59** You add 5 minutes for a song, then cut the song. The 'original' time drops too, so the saving looks smaller than it is. If you cut the song line by line, the 5 minutes stay in the running time. `lib/cuts/StageTimeEngine.ts:268`
- **C95** If the play text can't be fetched, for example after your login expires, the Dashboard and Cue Scripts pages crash or load forever instead of telling you why. `app/projects/[projectId]/dashboard/page.tsx:19`
- **C105** If you give lines to a character who had none in the original text, that character never appears in the line-count panel. `components/LineCounts/LineCountPanel.tsx:394`
- **C106** After you switch panels or visit the Dashboard, the counts panel can highlight 'Lines' while showing word totals. `components/LineCounts/LineCountPanel.tsx:48`
- **C107** Running times occasionally read '2h 60m' instead of '3h', or '2m 60s' instead of '3m'. `components/LineCounts/LineCountPanel.tsx:36`
- **C122** With some actors already cast, you type the total number you want and click Extend. The app treats that as the number of extra people to add, so you end up with too many. `components/CastingManager/CastingManager.tsx:1175`
- **C123** If two actors share a name, sorting the comparison table makes duplicate rows appear. The app can create that situation itself by naming two people 'Actor 12'. `components/CastingManager/CompareCastOptions.tsx:242`
- **C124** In Compare, clicking a column to see the biggest roles first shows the smallest first. The arrow points the wrong way. `components/CastingManager/CompareCastOptions.tsx:126`
- **C126** A few characters who only ever speak in a crowd ('ALL') have no card on the Casting page, so nobody can be cast as them. Their lines still reach the other named speakers. `components/CastingManager/CastingManager.tsx:483`
- **C127** If you put the interval in the middle of a scene, Casting still warns that an actor has under two minutes to change across it, although they have the whole interval. `lib/cuts/QuickChangeEngine.ts:186`
- **C129** Pressing the browser's Back button during auditions throws away unsaved changes without asking. If the exit question was open, it is still there the next time you open Auditions. `components/CastingManager/CastingManager.tsx:108`
- **C137** A warning tells the director that characters with no entrance are being counted from the start of the scene. In fact they are counted as never on stage, so their time is missing rather than too long. `components/Dashboard/IntegrityChecks.tsx:419`
- **C142** You cannot drag a scene to the very end of the show in one move; it lands second to last. Dragging a scene onto the one just below it does nothing. `components/Dashboard/SceneList.tsx:235`
- **C144** If you set a short maximum rehearsal length, a few suggested blocks still run over it. At the default 60 minutes none do on the uncut plays. `components/Dashboard/RehearsalGroupings.tsx:283`
- **C145** Once you add an interval longer than the time you have cut, the dashboard stops showing the original running time for comparison. `components/Dashboard/SceneDashboard.tsx:270`
- **C146** If you give lines to one of a handful of tiny roles that have no lines or stage time of their own, that role never appears as a column in the Matrix, though the scene total still counts the lines. `components/Dashboard/DashboardMatrix.tsx:104`
- **C164** Nothing goes wrong for anyone using the app. Two old export routines nobody can reach are still in the code and could confuse a future fix. `lib/cuts/CastingGridExporter.ts:23`

**Cue scripts and exports**

- **C28** In rare files, text marked 'no highlight' would be imported as cut. More likely, highlighting saved by LibreOffice is not recognised, and you are told there were no cuts. `lib/import/DocxHighlightExtractor.ts:141`
- **C42** In an old saved project where a joint speech was marked ALL, that line is missing from the actors' cue scripts even though the app still counts it. `lib/cuts/CueScriptBuilder.ts:78`
- **C43** When several characters speak a line together, the next actor's cue names only one of them. The cue words are not affected. `lib/cuts/CueScriptBuilder.ts:136`
- **C151** If someone sends you a project file with hidden code in a name, the HTML script or Line Buddy you export from it will run that code for whoever opens it. More ordinarily, a project name with angle brackets loses part of its title. `lib/cuts/HtmlExporter.ts:771`
- **C160** You turn a line's shared-verse indentation on or off in the app. The Word and HTML exports ignore the change and keep the original layout. `lib/export/renderScriptDocx.ts:393`
- **C161** You split a scene into parts A, B and C and then cut the last speech of part A. The clean Word script labels the third section 'Part B' where the app calls it 'Part C'. `lib/export/renderScriptDocx.ts:253`
- **C163** A new user with no actors opens Cue Scripts and clicks 'Go to Casting to add actors'. The same page just reloads; they have to find Casting in the top menu themselves. `components/CueScript/ExportMenu.tsx:126`

**Saving and saved projects**

- **C97** Clearing the project name does nothing, and setting the minimum stage time to 0 to stop the warnings is saved as 10. `components/SettingsModal/SettingsModal.tsx:141`
- **C98** Opening a project link on another computer, or after clearing the browser, shows 'Loading project…' forever, with no explanation and no way home. `app/projects/[projectId]/layout.tsx:88`
- **C100** A damaged or hand-edited project file can be accepted as valid and then crash the Script page every time you open it. `lib/project/projectIO.ts:38`
- **C128** If you cast someone by hand while an Extend suggestion is still open and then click Apply, that character ends up with two actors. `lib/project/ProjectStore.tsx:503`

**Script, counts and play texts**

- **C10** In The Two Noble Kinsmen the scene picker labels the Prologue 'null:1'. `lib/folger/TeiParser.ts:153`
- **C11** In Pyramus and Thisbe the stabbings, Moonshine's exit and Thisbe's fall are printed one line too early, in the script and in exports. `lib/folger/TeiParser.ts:371`
- **C12** Many stage directions lose a space, so 'Flourish. They exit.' prints as 'Flourish.They exit.' on screen and in exports. `lib/folger/TeiParser.ts:990`
- **C13** In the history plays some non-speaking characters show as 'Lady Mortimer_1h4', and names elsewhere read 'Frederick' Lord' instead of 'Frederick's Lord'. `lib/folger/TeiParser.ts:830`
- **C14** Feste's final song, Desdemona's willow song and others are not marked as songs, while Pyramus's death speech and some rhymed speeches are marked as if sung. `lib/folger/TeiParser.ts:426`
- **C37** In a few very short speeches with a stage direction in the middle, cutting the words before the direction also cuts the words after it. `components/ScriptEditor/ScriptEditor.tsx:820`
- **C39** The 'original' line total is slightly too high, because a line interrupted by a stage direction counts as two. Splitting a line in the middle adds one more. `lib/cuts/CutEngine.ts:163`
- **C51** You delete a note such as '[aside]' from a speech. If the speech is split or has a stage direction inside it, the actor's script still prints the note on the later part. `lib/cuts/expandUtils.ts:253`
- **C60** If one actor plays two characters who speak a line together, that line is counted twice in the actor's total. `lib/cuts/CutEngine.ts:290`
- **C71** If you have reordered scenes, the scene label can name the wrong scene while two scenes are on screen. `components/ScriptEditor/ScriptEditor.tsx:492`
- **C73** The ALL button uses the original entrances. It includes people whose entrance you cut and leaves out people you brought on yourself. `components/ScriptEditor/SceneBlock.tsx:291`
- **C80** Adding a new speech shifts every later line number in that scene, so the numbers no longer match the original text as the guide promises. `components/ScriptEditor/SceneBlock.tsx:245`
- **C82** Opening a note, stage direction or name editor and leaving without changing anything still counts as an edit. It adds an undo step and wipes Redo. `components/ScriptEditor/SpeechBlock.tsx:248`
- **C102** If a saved scene order is missing a scene, that scene silently disappears from the script, the dashboard and the HTML export. `components/ScriptEditor/ScriptEditor.tsx:866`
- **C103** If you put an interval in the middle of a subdivided scene, the dashboard shows it but the script page does not. `components/ScriptEditor/ActBlock.tsx:179`
- **C104** If you move a scene into another act, the act heading appears twice, and each copy shows the full act's line count. `components/ScriptEditor/ActBlock.tsx:114`
- **C109** If you switch to Clean view with the keyboard while the Cut tool is on, cuts on lines that already have cuts land in the wrong place and can leave broken words. `lib/cuts/resolveSelection.ts:27`

**Server and desktop app**

- **C15** This only affects whoever maintains the app: the play-text check always reports failure, so it cannot reveal a real problem such as the missing letters. `scripts/validate-counts.ts:27`

## Second round: checking the fixes, then casting, stage time and pages again

52 faults.

- *loses or corrupts work* · A "Delete option?" question left open drops the unsaved changes of another option, or ends Auditions, without a word
- *loses or corrupts work* · Undo in Script after choosing a cast option deletes that option's must-double pairs everywhere, while the cast stays
- *loses or corrupts work* · The guide says each cut keeps its own actor assignments; recasting in one cut changes them all
- *loses or corrupts work* · The expired-login message tells people to reload, which throws away unsaved Auditions work
- *loses or corrupts work* · A second split that 1.2.2 ignored takes effect when the project is opened now: cut lines come back and lines change speaker
- *loses or corrupts work* · Splits saved in 1.2.2 move to another line in speeches where a letter was recovered, and cuts before the split are lost
- *loses or corrupts work* · A trial cast in Auditions is lost without a question on reload or close, and the app itself tells the user to reload
- *loses or corrupts work* · Word cuts inside the songs of The Two Noble Kinsmen are lost or land on other words
- *broken or blocked* · Casting cards cut off names, and the 'Mark for removal' flag cannot be clicked for more than half the characters
- *broken or blocked* · The guide describes an edit toolbar that no longer exists
- *broken or blocked* · With the documented start command, nobody on another computer can log in
- *broken or blocked* · One person can keep the whole team from logging in, for as long as they like
- *broken or blocked* · The app stays blank on a network that stalls, because every page waits for Google Fonts
- *broken or blocked* · After the login expires, the right password leaves the user on the login page with no message
- *broken or blocked* · Minutes cannot be added to a sung line that has a stage direction in the middle (worked in the released version)
- *wrong result* · Suggest below the minimum says "forced conflicts below", lists none, and does not mention the impossible quick changes it makes
- *wrong result* · An actor with two parts in one scene is counted twice, so Rehearsal and Casting disagree and time on stage exceeds the length of the scene
- *wrong result* · A character marked for removal still causes doubling conflicts that cannot be cleared, and Suggest creates new ones
- *wrong result* · A must-double link drags a namesake along and puts two people who meet on one actor, although it can be avoided
- *wrong result* · Quick-change warnings for a change the actor does not make
- *wrong result* · The On Stage panel ignores the order the scenes are played in
- *wrong result* · A cut that leaves only a full stop or comma keeps the speech: it is printed, counted and used as a cue
- *wrong result* · Delivery notes of speeches by ALL are printed twice in every export
- *wrong result* · The Casting notice says 'no entrance brings them on' about characters who do enter in that scene, and advises a wrong repair
- *wrong result* · Focus mode opens at the wrong place, and leaving it drops the user in another scene
- *wrong result* · Presence chart: act lines do not stand where the acts begin
- *wrong result* · King Lear projects with a changed scene order show the recovered scene 4.4 after the end of the play
- *wrong result* · Minutes added to Autolycus's first song in The Winter's Tale disappear from the running time
- *wrong result* · Undo on the Script page deletes the "must double" pairs of the cast option just chosen
- *wrong result* · Minutes on a sung line are left out of the running time when the words before its direction are cut
- *wrong result* · Something inserted at the end of Part A of a divided scene lands in Part B, after the interval
- *wrong result* · An interval can disappear from every page and still count in the running time
- *wrong result* · Merging a split speech moves what stood between its parts behind everything that followed it
- *wrong result* · The Script page and the Dashboard give different times for the same scene
- *wrong result* · The Rehearsal tab counts a shared speech twice for an actor who plays two of its speakers
- *minor* · The Script panel shows a renamed character under the old name in the By Actor list
- *minor* · Casting keeps saying the option "was changed in Auditions" when nothing differs
- *minor* · Quick-change gaps can read "1m 60s" or "60s"
- *minor* · Getting Started names buttons and pages that are not there
- *minor* · The guide places '+ time' for songs and dances in the script; it exists only on the Dashboard
- *minor* · More statements in the User Guide that no longer match the app
- *minor* · Jumping to a scene hides its heading and first direction behind the bars
- *minor* · With a character filter on, the filter bar covers part of the scene list
- *minor* · On a phone, Casting, Rehearsal and the home page are wider than the screen
- *minor* · The Dashboard counts a prologue or induction as an act
- *minor* · Unnamed messengers and servants still have a stray 'X' in their names
- *minor* · Exported HTML, Diff: the same speech is headed '(cont.)' on the left and with the name on the right
- *minor* · Presence chart in dark mode: the chosen scene's label cannot be read
- *minor* · A link to the app from an email or another site shows the login page to people who are logged in
- *minor* · With browser storage blocked, the app does not open at all
- *minor* · A speech given to ALL is headed "ALL" on screen but with a long list of names in every export
- *minor* · Quick-change warnings give line numbers that do not match the script

## Third round

45 faults.

- *loses or corrupts work* · Work left over from an old, removed split replaces the cuts and speaker of the present second part when a 1.2.2 project is opened
- *loses or corrupts work* · Cutting the words that 1.2.2 printed twice now cuts the words after them
- *broken or blocked* · The new 'Updating the app' steps fail at 'git pull' for people who ran version 1.2.2 as its guide said
- *broken or blocked* · Splitting inside a line that has cut or added words does nothing, without a message
- *wrong result* · When 'some' of a group leave, every speaking member is taken off stage, although they stay and go on speaking
- *wrong result* · 'No written exit' is reported for groups although the text says that they exit
- *wrong result* · No warning when an exit or entrance is missing in the middle of a scene
- *wrong result* · Replacing a word before “’s” or after a hyphen puts a space inside the word
- *wrong result* · 'Restore all' joins a restored word to the word typed in its place
- *wrong result* · Changing an added word that stands before a cut moves it and joins it to the next added word
- *wrong result* · With the word box open, removing another added word makes Enter overwrite a cut
- *wrong result* · An interval between two parts of a scene moves to another place
- *wrong result* · An interval inside a scene disappears when the speech before it had been joined again in 1.2.2
- *wrong result* · Extend never gives a new part to an actor who already has one, yet calls the result the minimum
- *wrong result* · The 'algorithm minimum' is sometimes one or two actors too high for a cut script, and asking for the true number then gives quick changes that are not needed
- *wrong result* · Othello's Presence chart is squeezed into the first 15% of its width
- *wrong result* · Pressing Enter in the New Cut dialog opens the dialog again, and a second Enter makes an extra blank draft
- *wrong result* · "⟳ sync entrances" adds people who have their own later entrance; the guide says it adds only those who never entered
- *minor* · Entrances and exits that are printed are reported as 'No written entrance', or leave people on, in The Two Noble Kinsmen; one wrong exit in Coriolanus 3.1
- *minor* · Marked-up Word and HTML exports head reassigned speeches differently from the script
- *minor* · Side by side in the app leaves out the intervals that the exported Side by side shows
- *minor* · Added directions that 1.2.2 no longer showed come back, and in another place
- *minor* · The second half of a cut speech is spoken again if someone clicked its restore button twice in 1.2.2
- *minor* · Asking for as many actors as there are characters is refused with 'There are only enough parts for 44'
- *minor* · A trial cast can be saved with an actor who no longer exists, when that actor was removed in another tab
- *minor* · The quick-change example in the User Guide shows '~l.0', which the app no longer prints
- *minor* · The changelog says nobody can lock the rest of the team out, but new browsers can still be kept out
- *minor* · Without a password set up, the app shows only 'Internal Server Error', and the message written for this case is never seen
- *minor* · The Two Noble Kinsmen: act headings in the Presence chart do not stand at their lines
- *minor* · A renamed character still has the old name in three pick lists of the editor
- *minor* · On a phone the Save and Cancel buttons of the pause editor are off the right edge
- *minor* · In the 1602 theme, cue lines in the cue script are at the left, away from the speaker's name
- *minor* · The ⚠ does not stand "beside each time that depends on" a missing entrance or exit
- *minor* · The example of a quick-change card shows wording the app no longer uses
- *minor* · In Side by side most edit tools do nothing, and the guide suggests that they work
- *minor* · Changelog: two characters with one name do not usually become "First Messenger (2)"
- *minor* · Changelog: uncut Hamlet runs 3h 40m, not 3h 41m
- *minor* · "Doubling Conflicts" also lists pairs who need not be on stage together
- *minor* · Act and scene headings show fewer lines in amber, not in red
- *minor* · "Each piece that is left counts as one line" is not true for a line cut in the middle
- *minor* · The ⚠ for little time on stage is beside the actor's name, not beside the time
- *minor* · Rehearsal says "Scenes split at major entrances." also when Sub-scenes uses the director's own parts
- *minor* · architecture.md describes parts of the Dashboard and the script page that are gone or work differently
- *minor* · CLAUDE.md says the texts come from the DraCor API; they are read from the app's own files
- *minor* · The ? help in the red bar names Dashboard tabs that do not exist

## Fourth round: added words, and projects from 1.2.2

20 faults.

- *loses or corrupts work* · A word added in version 1 is lost when the speech was later joined and split again at an earlier place
- *broken or blocked* · A line that is wholly cut cannot be replaced, and nothing says why
- *wrong result* · A word typed in the place of a cut word lands behind a comma, ’s or word that was added after it
- *wrong result* · Splitting puts words added right before the clicked word into the second part, and a click on a replacement splits after it
- *wrong result* · Cutting a word together with both spaces around it joins its neighbours
- *wrong result* · A direction or division after the repeated words moves in front of an added speech
- *wrong result* · An interval after a removed added speech is lost when the scene also has a pause at its end
- *wrong result* · A cut that starts at the comma before a word and takes the spaces on both sides of the word still joins its neighbours
- *minor* · Changing the first of two added words to a comma leaves a space before the comma
- *minor* · Replacing a word that ends with a dash adds a space, and 'restore all' moves the new word past a word that was never cut
- *minor* · On a phone the box for typing words runs off the right edge of the screen
- *minor* · A delivery note on the part after a direction is lost in Love's Labour's Lost 5.2
- *minor* · Work that version 1 saved but did not show can still come back in speeches without a direction inside
- *minor* · Split: a click on the second or a later word of words that were typed together begins the second part with the first of them
- *wrong result, minor* · Typing on a line that is all struck brings back its commas and full stop, which the screen showed as struck
- *wrong result, minor* · Cutting the first letters of a word joins the rest to a separate word added before it. The same happens at the end of a line
- *medium: wrong words in the script, but only where someone corrected both copies* · A word added to both printings of the doubled words now stands twice in the line
- *low: rare, but it leaves a stray spoken word* · A word added to the second printing stands alone in the script when the first printing was cut by dragging
- *low: rare, close to the disclosed rule 'as the first printing had them', but the text was typed by the user and visible* · New wording of the second copy of a repeated direction is lost
- *low: rare, and joining or Undo brings the minutes back* · Splitting a sung line right after its cut words drops the minutes added to that line

## Last round: all 162 looked at again, and what that brought up

45 faults.

- *loses or corrupts work* · While edits cannot be saved, '↓ Save' and 'Save all' on the home page make a backup without the latest changes
- *broken or blocked* · Side by side opened from a scene leaves the lists for choosing the two drafts far out of sight
- *wrong result* · Find gives no results when you type an ordinary apostrophe
- *wrong result* · A cut drag that ends slightly to the left of the text also cuts lines above it, or cuts the wrong lines
- *wrong result* · The page jumps to another scene when Edit SDs or + Insert is chosen right after picking a scene from the scene list
- *wrong result* · Suggest with fewer actors than the fewest found proposes long clashes that are easy to avoid
- *wrong result* · A speech with no words is shown as cut in an uncut play, and Clean leaves it out
- *wrong result* · In Rehearsal, By Actor leaves out scenes where the actor is on stage without a line, unless Time is chosen
- *wrong result* · Scenes & Pauses shows actors in scenes that are cut, or that their character was cut from
- *wrong result* · In the exported HTML, speeches without a named speaker lose their note or look like the previous character carries on
- *medium* · If the mouse is let go over the page margin or the counts panel while dragging a cut, nothing is cut. The text just stays highlighted, with no message.
- *minor* · A line the director added carries a line number in the exports but none on the screen
- *minor* · The middle part of a speech split in three has no merge button
- *minor* · Changes you take back by hand still count as edits, with nothing to restore
- *minor* · The second half of a split speech cannot be joined again once it is cut completely
- *minor* · 'Enter Brutus and Cassius' is added as 'Business' by default and then does not count as an entrance
- *minor* · Leaving a scrolled script for another page raises a script error in the console
- *minor* · A closing bracket stands at the start of spoken words after a bracketed direction
- *minor* · Splitting a line in the middle raises both line totals, although no word was added
- *minor* · Side by side in the exported HTML shows a changed verse indent on the Original side too
- *minor* · Two actors with the same name share one heading in the HTML script's character list
- *minor* · The page header of a Word export has the play's title twice when the project has no name of its own
- *minor* · Enter in the 'Project name' field of Settings does nothing
- *minor* · Opening the ZIP that 'Save all' made says that the backup is damaged
- *minor* · The Two Noble Kinsmen 5.4: 'ALL KNIGHTS: Commend us to her.' belongs to nobody
- *minor* · 'A Lady exits' and 'some of the Plebeians' take off members who are still there, without a warning
- *minor* · False warnings about missing directions in The Two Noble Kinsmen 5.4 and Antony and Cleopatra 4.15
- *minor* · Woodville in Henry VI Part 1 1.3 is counted on stage for the whole scene although the text says he speaks within
- *minor* · Balthasar's missing exit in Romeo and Juliet 5.3 is not warned about
- *minor* · The Integrity tab counts a divided line twice and disagrees with every other page
- *minor* · After a passage is cut by dragging, the name of a speech without words stays in the clean script
- *low* · Opening a note, stage direction or name editor and leaving without changing anything still counts as an edit. It adds an undo step and wipes Redo.
- *low* · Many stage directions lose a space, so 'Flourish. They exit.' prints as 'Flourish.They exit.' on screen and in exports.
- *low* · The 'original' line total is slightly too high, because a line interrupted by a stage direction counts as two. Splitting a line in the middle adds one more.
- *low* · A damaged or hand-edited project file can be accepted as valid and then crash the Script page every time you open it.
- *trivial* · The help beside 'Lines' no longer describes how lines are counted
- *wrong result, and in Scenes & Pauses worse than before* · Scenes & Pauses and By Actor leave out an actor who still comes on in a scene when no words are spoken while they are there
- *minor, rare* · A damaged project no longer shows its name, so two damaged projects cannot be told apart
- *minor, rare, nothing is lost* · While edits cannot be saved, opening an older backup of the same project calls that file '(newer)'
- *wrong result* · Dragging a cut upwards past the top of the script cuts only a few of the highlighted lines
- *minor* · A note such as 'Brutus blocks the exit' becomes an Exit and takes Brutus off the stage
- *minor* · On a phone, choosing Edit SDs moves a direction at the top of the screen up, partly or wholly under the bars
- *minor* · A new project of Pericles or All's Well shows '1 edit' although nothing was changed, and that speaker is crossed out
- *minor* · Side by side hides that a filter is on, and with focus the page can be empty
- *minor* · Switching line numbers off in Side by side changes only the left column
- *minor* · A direction inside a speech, such as 'She spits at him' in Richard III, is missing from the cue script of the person it names if somebody else speaks
- *minor* · The Two Noble Kinsmen: a speech cannot be divided after a dash, because the text has no space there

## Smallest casts

For the uncut text and a quick-change limit of 2 minutes. A smaller number is not possible in any of the 38 plays: in 37 there is a group of that many characters of whom no two can share an actor, and for *Henry IV, Part 2* a search through all possibilities with 12 actors found none.

| Play | Actors | Play | Actors |
|---|---|---|---|
| All's Well That Ends Well | 13 | Measure for Measure | 11 |
| Antony and Cleopatra | 15 | The Merchant of Venice | 12 |
| As You Like It | 13 | The Merry Wives of Windsor | 16 |
| The Comedy of Errors | 13 | A Midsummer Night's Dream | 15 |
| Coriolanus | 18 | Much Ado About Nothing | 17 |
| Cymbeline | 14 | Othello | 13 |
| Hamlet | 12 | Pericles | 12 |
| Henry IV, Part 1 | 11 | Richard II | 16 |
| Henry IV, Part 2 | 13 | Richard III | 14 |
| Henry V | 15 | Romeo and Juliet | 13 |
| Henry VI, Part 1 | 17 | The Taming of the Shrew | 13 |
| Henry VI, Part 2 | 17 | The Tempest | 15 |
| Henry VI, Part 3 | 15 | Timon of Athens | 17 |
| Henry VIII | 12 | Titus Andronicus | 18 |
| Julius Caesar | 16 | Troilus and Cressida | 17 |
| King John | 15 | Twelfth Night | 14 |
| King Lear | 13 | The Two Gentlemen of Verona | 10 |
| Love's Labour's Lost | 17 | The Two Noble Kinsmen | 14 |
| Macbeth | 13 | The Winter's Tale | 12 |

## Every word compared with the Folger's originals

After the review, the text of all 38 plays was compared with the files the Folger Shakespeare Library publishes: about 837,000 spoken words and 39,000 words of stage directions. None is missing. Every play then went through the script view, the HTML and Word exports, all cue scripts (as PDF too), Line Buddy, the counts, Find, Presence, side by side and the Word import, uncut and with random cuts, and was compared with a result worked out separately.

Found and fixed:

- *wrong words* · "vvz" for "is" and "av" for "hence" in *Romeo and Juliet* 3.3, and a doubled "’s" in *King John* 3.1. They come from the DraCor files. "Shall" in *Hamlet* 3.2 is "shalt" now, as the Folger prints it today
- *wrong result* · Cue scripts and Line Buddy leave out entrances and exits that name only the character's group: 470 of 10,130, in 31 plays
- *minor* · Word import: "Lord" in "Lord Chief Justice" takes the last word of the speech before it ("My lord."), which then stays
- *loses work, only for projects of 1.2.2* · *The Two Noble Kinsmen*: a song split before "Strew flowers" loses the cuts of its second half; cutting the stray name "SCHOOLMASTER" cuts "Ladies"; words printed twice go when only the first printing was cut

- *minor* · Three lines have two directions, and the second stood too early, beside the first: *As You Like It* 2.7 ("To Lords. To Orlando."), *The Taming of the Shrew* 2.1 ("To Hortensio as Litio. To Lucentio as Cambio.") and *The Tempest* 1.2 ("To Miranda. To Ferdinand.")
- *wrong result* · Four pieces of text have no speaker in the Folger either, so they were in nobody's lines and in no cue script. They have one now, going by the text beside them, and the Speaker tool can change it:
  - *As You Like It* 4.2, the refrain of the song: "The rest shall bear this burden", so everyone there but the Second Lord, who sings the lines before it
  - *As You Like It* 5.4, the wedding song: Hymen, who says "Whiles a wedlock hymn we sing"
  - *Hamlet* 4.5, "Let her come in!" from within: Laertes' Followers, whom he sent out earlier in the scene to keep the door
  - *The Tempest* 1.1, "Mercy on us!" and the other cries within: the Mariners, who have just gone off
- *minor* · *The Two Noble Kinsmen* 4.1: the "others" who join in a shout could not be cast, because they are not in the Folger's list of characters
- *minor* · The headings above songs ("Song."), "Apemantus’ grace." in *Timon of Athens* 1.2 and "spoken by Prospero" above the epilogue of *The Tempest* were left out

- *minor* · *All's Well That Ends Well* 2.4: a reply of Parolles that is missing in the source looked like an empty speech. It shows "[…]" now
- *minor* · Find did not find words after an opening quotation mark or bracket when they were typed with the mark, because the DraCor files have a space there ("“ keeping")

A review of these changes found more, all fixed:

- *wrong result* · Where a draft had already cut a song, its new heading "Song." stayed alone in the script. A heading goes with its song now, and comes back with it, also where it stands inside a speech (*The Winter's Tale* 4.4, *Timon of Athens* 1.2)
- *loses work, only for projects saved with the unreleased version between 1.2.2 and this one* · Work on *The Two Noble Kinsmen* and on eight speeches of seven other plays moved to other words. These projects are converted now, like those of 1.2.2
- *minor* · Minutes added to the song "Will you buy any tape" in *The Winter's Tale* 4.4 and to "Apemantus’ grace" went to the words before it
- *minor* · In converted projects of *The Two Noble Kinsmen*, minutes of a line counted after its song mark was taken off, and did not count when the first line of a song was cut. A song that was marked by hand was listed line by line
- *minor* · In converted projects, a comma added after "vvz" in *Romeo and Juliet* 3.3 had a space before it, and a direction put between the page heading "SCHOOLMASTER" and the speech below it went to the end of the speech
- *minor* · A direction added after "A noise within:" in *Hamlet* 4.5 gave a warning that somebody speaks who is not on stage, and the cue script of Laertes' Followers lacked "A noise within:"
- *minor* · Cue scripts lacked the direction between two lines of the actor's own speech when the lines before it were cut
- *minor* · Word import listed names such as "LAERTES' FOLLOWERS" and "SIR JOHN FALSTAFF & BARDOLPH & PETO & GADSHILL [advancing]" as text that is not in the play

The printed preface of *Troilus and Cressida* ("A never writer to an ever reader") can be read above Act 1 on the script page. It was a note to people who bought the book and was never spoken, so it is not in the counts, the exports or Find.

Fixed afterwards:

- *minor* · *Love's Labor's Lost* 4.3: "coming forward" and "To Longaville.", both at the start of one speech of the King, were shown in the opposite order. Both stand beside the name now, in the order of the play. Projects are converted (version 4). "To Longaville." is therefore no longer in Longaville's own cue script, like every other note beside somebody else's name
- *minor* · Taking the indent off a line that has none in the play any more counted as an edit, and the button that takes it back added an indent first. This could happen to five lines, in projects of 1.2.1: four in *A Midsummer Night's Dream* 5.1 and the King's first line
- *loses work, only for projects of 1.2.1 and 1.2.2* · Six lines that now stand before a direction instead of after it lost their speaker if they had been given to someone else than the words before that direction: "Where heart doth hop.", "Moon, take thy flight!", "Come, blade, my breast imbrue!" and "Adieu, adieu, adieu." in *A Midsummer Night's Dream* 5.1, "You gave me this." and "Much upon this 'tis." in *Love's Labor's Lost* 5.2. Such a line is a part of its own now, marked "split"
- *wrong result* · The installed app still asked Google for a spelling dictionary when it looked for a new version, although the README says that it uses the internet for nothing else. Nothing of a project was in the request

## Not tested

Firefox and Safari, real phones (only a phone-sized window with touch), Word itself (the files were read back and checked), and the installed desktop app on macOS and Windows.
