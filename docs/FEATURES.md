# Features Reference — ShakesScriptScissors

A short list of everything the app can do. The [User Guide](USER_GUIDE.md) explains how.

---

## Desktop App

| Feature | Details |
|---------|---------|
| **Installer** | macOS 13 or later (Apple Silicon and Intel), Windows, and Linux (untested) |
| **Nothing else to install** | No terminal and no other programs needed |
| **Works without internet** | All plays come with the app |
| **Updates** | The app looks for a new version when it starts. On Windows and Linux it downloads it and asks whether to restart; if you choose Later, it installs the update when you quit. On macOS it takes you to the download page |
| **No login** | The app opens on the home page |

→ [Download the latest release](https://github.com/terryago11/shakes-script-scissors/releases/latest)

---

## Play Library

| Feature | Details |
|---------|---------|
| **38 Shakespeare plays** | The Folger Shakespeare texts: 37 plays by way of DraCor, and *The Two Noble Kinsmen* from the Folger Digital Texts |
| **Full text** | All acts, scenes, speeches and stage directions, with prologues, epilogues, inductions and choruses |
| **Included** | The plays come with the app, so opening one needs no internet connection |

---

## Cutting

Click **✎ Edit** in the script to see these tools.

| Feature | Details |
|---------|---------|
| **Cut** | Drag across any text, from one word to several speeches, or click **✂ cut** beside a name for the whole speech. For a long passage, click where it begins and **Shift**+click where it ends. On a touch screen, select text and tap **✂ Cut selection** |
| **Insert words** | Click in a line and type. Added words are green and underlined |
| **Insert a speech** | **+ Insert here** between any two speeches, for any character. Marked "inserted" |
| **Restore** | Bring back a speech, a stage direction or its printed words, or every cut in a scene |
| **Edit SDs** | Cut, reword or add stage directions, and change the note beside a speaker's name |
| **Who enters and exits** | Add or remove names on any entrance or exit. **⟳ sync exits** lists everyone who is on stage, and nobody else; **⟳ sync entrances** adds those for whom the scene has no entrance |
| **Reassign** | Give a speech to another character, to several, or to everyone on stage. The original count stays with the printed speaker |
| **Split/Indent** | Divide a speech at any word, also one you added, or between two lines. Then give either part to someone else with Reassign. Indent a shared line of verse, or take the indent away |
| **Song/Dance** | Mark a stage direction as ♪ song or ⊛ dance, and a line as sung |
| **Undo and redo** | 20 steps, until you change to another draft or reload the page |
| **Go from edit to edit** | The arrows in the red bar go through the changes of the tool you are using. With Restore, they go through all changes |

---

## Line Counts and Running Time

| Feature | Details |
|---------|---------|
| **Lines, Words, Time** | Before and after, for the play, each act and scene, each character and each actor |
| **Colours** | On the script page, red numbers are less than in the full text, and green ones more |
| **One scene** | With focus on a scene, the panel counts only that scene |
| **Stage time** | From a character's entrance to their exit, as written in the script. A moment counts once for an actor who plays two people at the same time |
| **Missing entrances and exits** | Someone with no entrance counts as on stage from the start of the scene, and with no exit until its end. A notice lists them scene by scene, and ⚠ marks the times in those scenes, so that you can add the direction |
| **Songs and dances** | Add minutes with **+ time** in Dashboard → Scenes & Pauses. They count for the scene and the show |
| **Pauses** | Named, with a length in minutes, after any scene or part of a scene |
| **Line numbers** | Every fifth line of a scene. Turn them on or off in the **Script** menu |

---

## Cuts (Versions)

| Feature | Details |
|---------|---------|
| **Several drafts in a project** | As many as you like. Change, add, rename and delete them in ⚙ Settings, under **Draft** |
| **Copy a draft** | **+ New**, then **Clone from:** the draft to start from |
| **Each draft has its own** | Cuts, insertions, speakers, stage directions, order of scenes, parts of scenes, pauses, song and dance minutes, names of characters, and characters marked for removal |
| **All drafts share** | The actors, the cast and the must-double pairs, the notes on acts and scenes, and the settings. To keep more than one cast, save each as a cast option in Auditions |

---

## View Modes

| Mode | Description |
|------|-------------|
| **Standard** | The whole text, with cuts struck through in red |
| **Clean** | Only what is left |
| **Side by side** | Your version on the left and the original on the right, or two drafts beside each other. For reading only: **✎ Edit** goes to Standard. The lists of drafts and scenes stay in sight |

Choose one from the **Script** menu, on any page. The exported HTML file has the same three.

---

## Casting and Doubling

| Feature | Details |
|---------|---------|
| **Actors** | Add, rename, recolour, sort and remove. Each shows their parts, lines, words and time on stage |
| **Cast a character** | Pick an actor on the character's card. ⚠ in the list warns of a clash before you choose |
| **Doubling conflicts** | Lists every actor who has to be two people on stage at the same time, or whose two characters both speak in a scene while one of them is off stage |
| **Quick-change warnings** | Lists changes shorter than the time you set, with who, where and how long |
| **Missing entrances and exits** | Listed scene by scene, because who meets whom depends on them |
| **Can also play** | On a card: the other parts that fit this actor, and those that would clash |
| **Must double** | Keep two characters with the same actor |
| **Names** | Call a character something else in this draft. The new name appears everywhere |
| **Remove a character** | One step cuts their speeches or gives them to somebody else, and takes them out of every stage direction. The app says when a character is gone, and lists the directions that still have the name. **Bring back** takes it back at any time |
| **Mark for removal** | Set a character aside with ⚑ without cutting anything. They cause no conflicts, and Dashboard → Integrity lists what is left of them |
| **Suggest** | Finds the smallest cast, or a cast of the size you ask for. **Replace** casts every part again; **Extend** keeps your cast and fills the rest. Below the smallest number, it lists the clashes and quick changes that come with it |
| **Unassign all** | Takes all parts away at once |
| **Low stage time** | ⚠ beside actors with less time on stage than the minimum in Settings |
| **Auditions** | Try other actors in the same parts, or a cast of another size, without changing the cast you have. Keep each as a cast option, and choose one for the project. Asks before you lose unsaved changes |
| **Compare** | Up to three cast options side by side: who plays what, by words, lines or time |
| **Download Casting Sheet** | In Auditions: a PDF to write on, with a card for each character and each actor. It never shows who is cast as whom |

---

## Scene Dashboard

Click your project's name in the bar. **Lines**, **Words** and **Time** at the top change most of the numbers on the page.

| Feature | Details |
|---------|---------|
| **Scenes & Pauses** | Length and actors of each scene. Drag scenes into another order, add pauses, and add minutes for songs and dances |
| **Parts of a scene** | Divide a scene into up to three parts, A, B and C, by line number or where the app suggests it |
| **Notes** | On any act or scene. They are not exported |
| **Matrix** | Scenes and characters in a table. Click characters, actors and scenes to filter |
| **Charts** | **Bar**: the size of each part. **Presence**: when each character speaks, by line number and by scene, with cut text in a paler colour |
| **Rehearsal** | Each actor's scenes, suggested blocks of scenes that need the same people, and the scenes that fit in no block |
| **Props** | A first list of props from stage directions and speeches |
| **Integrity** | Missing entrances and exits, characters with little or nothing left to say and where they are, and what is left of characters you removed |

---

## Exporting and Importing

| Feature | Details |
|---------|---------|
| **Project file** | **Save Project** saves everything as an `.sss.json` file. If you open a file for a project that is already in the app, you can keep both or replace it |
| **HTML** | One file that opens in any browser: three views, one character's part, scene list and print |
| **Word** | Clean, or Standard with cuts struck through in red and additions in green. Line numbers if you want them |
| **Import cuts from Word** *(experimental)* | Makes a new draft in which the text you highlighted in a `.docx` is cut. Works in any layout, and lists what it could not find in the play |
| **Cue scripts** | One actor's lines with cues and stage directions. Print one, or download a PDF for every actor in a ZIP file |
| **Line Buddy** | A page for learning lines, for one actor or for all. It shows the cues and reveals the lines one at a time, or a whole speech at once |
| **Casting sheet** | See [Casting and Doubling](#casting-and-doubling) |
| **Print the script** | The printer in the bar prints the script as you see it |

---

## Settings

| Setting | Starts at | Description |
|---------|---------|-------------|
| **Project name** | The name you gave it | The name of your production |
| **Draft** | Draft 1 | Change, add, rename and delete drafts |
| **Theme** | Auto | **Light**, **Dark**, **Auto** (as your computer is set) or **1602** (like an old printed book). Also on the home page and the login page |
| **Words per minute** | 135 | How fast your company speaks. Slow 100, Amateur 130, Default 135, Experienced 150, Professional 180, or anything from 80 to 220 |
| **Quick-change threshold (minutes)** | 2 | Shorter changes are listed in Casting |
| **Rehearsal block duration (minutes)** | 5 to 60 | The shortest and longest block of several scenes that the Rehearsal tab suggests |
| **Min actor stage time (minutes)** | 10 | Actors with less get a ⚠ in Casting. 0 for no warnings |

---

## Script Editor Sidebar

| Feature | Details |
|---------|---------|
| **Info** | Lines, words and time for each actor and character. Click one to see only their part |
| **On Stage** | Who is on stage in the scene you are reading, and who plays them |

On a small screen, tap **≡ Info** below the bar, at the right, to open the panel.

---

## Script Search

| Feature | Details |
|---------|---------|
| **Find in script** | **Cmd+F** (Mac) or **Ctrl+F** (Windows, Linux), or the magnifying glass |
| **Where it looks** | Speeches, names, stage directions and notes, with your changes. In the Clean view it leaves out what is cut. Plain quotes and letters without accents find the printed ones |
| **Find in a cue script** | The same keys on the Cue Scripts page. It looks in the cues, the names above them, the actor's lines and the stage directions |

---

## Keyboard Shortcuts

| Shortcut | Where | Action |
|----------|-------|--------|
| **Cmd/Ctrl+F** | Script, Cue Scripts | Find |
| **Enter**, **Shift+Enter** | Find | Next match, previous match |
| **Esc** | Find, edit mode, any dialog | Close, or leave edit mode. In edit mode the first press closes Find |
| **Shift**+click | Cut tool | Cut from the last click to here |
| Double click, triple click | Cut tool | Cut the word, cut the line |
| **Cmd/Ctrl+Z** | Script, in the Standard view | Undo |
| **Cmd/Ctrl+Shift+Z**, **Ctrl+Y** | Script, in the Standard view | Redo |
| **Space**, **→** | Line Buddy | Reveal the next line |
| **s** | Line Buddy | Reveal the speech to its end |
| **←** | Line Buddy | One step back |
| **[**, **]** | Line Buddy | Previous scene, next scene |
| **g** | Line Buddy | Go to the list of scenes |

While you type in a box, the undo keys work on that box.

---

## File Format

A project file (`.sss.json`) holds your changes, actors, casts and settings, but not the text of the play. It is a plain text file, so it can be kept in version control.

For the full data model, see [CLAUDE.md](../CLAUDE.md#data-models).
