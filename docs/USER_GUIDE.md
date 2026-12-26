# User Guide — ShakesScriptScissors

A walk through the whole app for directors and dramaturgs.

> **Haven't set up the app yet?** [Download the desktop app](https://github.com/terryago11/shakes-script-scissors/releases/latest) — no terminal required. Or see the [Setup Guide](SETUP.md) for step-by-step source instructions, or the [Developer Setup in the README](../README.md#developer-setup) if you're comfortable with a terminal.
>
> **First time here?** Start with [Getting Started](GETTING_STARTED.md). It takes you from an empty app to your first cue script.

The pictures show one example, a *Macbeth* cut for a tour with twelve actors. To look around in it, download [macbeth-on-tour.sss.json](macbeth-on-tour.sss.json) (the button **Download raw file** on that page) and open it with **Open Project** on the home page.

Two words to know:

- A **project** is your production: the play, your actors, who plays whom, and one or more drafts.
- A **draft** is one version of the script. What you print or hand out calls it a "cut": "Cut: Rehearsal draft" under the title is the name of the draft.

**I want to…**

| | |
|---|---|
| cut lines or words | [Making cuts](#making-cuts) |
| see how long the show runs | [Running time](#running-time) |
| try a second version of the script | [Managing Cuts (Versions)](#5-managing-cuts-versions) |
| cast the play, with actors who double | [Casting and Doubling](#7-casting-and-doubling) |
| add an interval, or play the scenes in another order | [Scenes & Pauses](#tab-1--scenes--pauses) |
| give the actors their parts | [Cue scripts](#cue-scripts), [Line Buddy](#line-buddy--learn-lines-one-at-a-time) |
| plan the rehearsals | [Rehearsal](#tab-4--rehearsal) |
| send the script to someone who doesn't have the app | [HTML export](#html-export), [Word export](#word-export-docx) |
| make sure my work is safe | [Saving and Opening Projects](#11-saving-and-opening-projects) |

---

## Table of Contents

1. [The Script Editor](#1-the-script-editor)
2. [Making Cuts](#2-making-cuts)
3. [Word-Level Editing](#3-word-level-editing)
4. [Line Counts and Running Time](#4-line-counts-and-running-time)
5. [Managing Cuts (Versions)](#5-managing-cuts-versions)
6. [View Modes](#6-view-modes)
7. [Casting and Doubling](#7-casting-and-doubling)
8. [Scene Dashboard](#8-scene-dashboard)
9. [Exporting and Importing](#9-exporting-and-importing)
10. [Settings](#10-settings)
11. [Saving and Opening Projects](#11-saving-and-opening-projects)
12. [Authentication](#12-authentication)

---

## 1. The Script Editor

The Script page shows the whole play, by act and scene. It opens when you create or open a project.

<img src="images/script.webp" width="800" alt="The Script page of Macbeth, Act 2, Scene 2. Cut speeches are red and struck through, and the panel on the right shows 2,108 of 2,366 lines left, with a bar for each actor" />

**The bar at the top**, from left to right:

| | |
|---|---|
| The scissors | Back to the home page, with all your projects |
| Your project's name | The [Dashboard](#8-scene-dashboard): scenes, pauses, charts, rehearsals |
| **Script** | A menu with the ways to show the script (see [View Modes](#6-view-modes)). On another page, pick one to go back to the script |
| **Casting** | Your actors and who plays whom |
| **Cue Scripts** | Each actor's own part |
| **✎ Edit** | Cut and change the text |
| The magnifying glass | Find in the script |
| The printer | [Print the script](#printing-the-script) as you see it |
| **⚙** | [Settings](#10-settings): drafts, saving and exporting |

On a small screen, Edit, Find and Print are in the **☰** menu, and you swipe the red edit bar sideways to reach all tools and **✕ Done**. On a phone, the bar also shows icons without names (the printer there is Cue Scripts).

**Go to a scene**
- The strip under the bar shows where you are, for example "ACT 1 · Scene 1". Click it to open the list of scenes, and pick one. In the list, `pr` is a prologue, `ep` an epilogue, `in` an induction and `ch` a chorus.
- Click the heading of an act or a scene to fold it away. Click it again to open it.
- *Troilus and Cressida* begins with a **Printed preface** in the Standard view. Click it to read it. It is not part of the play, so it is not counted or exported.

**Work on one scene (focus)**
- Click the small circle at the left end of the strip. Only the current scene is shown, the panel on the right counts only that scene, and the printer prints only that scene. Click the circle again to see the whole play.

**See one character's part**
- In the panel on the right, click a character or an actor. The script then shows only their own speeches and the stage directions that involve them. The list of scenes greys out the scenes where they have no part.
- The bar above the script says how much of the character is left in this draft: speeches, stage directions, and what was cut or given to somebody else. Once nothing is left, it turns red and says "is no longer in this draft".
- To take the character out in one step, click **Remove…** in that bar. See [Removing a character](#removing-a-character).
- Click **✕** beside the name to see everyone again.
- What you cut or restore while only one character is shown changes only what you see. Nobody else's cuts are touched.

**Who is on stage**
- Click **On Stage** at the top of the panel on the right. It lists who is on stage at some point in the scene you are reading, and who plays them.

**Find words**
1. Press **Cmd+F** (Mac) or **Ctrl+F** (Windows, Linux), or click the magnifying glass.
2. Type. Find looks through speeches, names and stage directions. In the Clean view it leaves out what is cut. If you show only one scene or one character, it searches only that.
3. Press **Enter** for the next match and **Shift+Enter** for the one before, or use the arrows.
4. Press **Esc** to close.

Plain quotes and letters without accents are enough: 'tis finds ’Tis, and unimproved finds unimprovèd.

**Signs in the script**
- ♪ and violet text: sung
- ⊛ in cyan: danced, or a dumb show
- *within* or *aside* beside a name: how the speech is spoken
- a coloured name and bar: the colour of the actor who plays the part
- *cont.* beside a name: the same character goes on
- a dashed line: you split the speech there

---

## 2. Making Cuts

### Entering edit mode

Click **✎ Edit**. The bar turns red, and the **✂ Cut** tool is ready. The red bar covers the other buttons at the top. Click **✕ Done** to get back to them. **Cmd/Ctrl+F** still works.

<img src="images/cutting.webp" width="800" alt="The Script page in edit mode: the red bar with all the tools, cut speeches struck through, and the button ✂ cut beside the speech under the mouse" />

### The edit toolbar (red bar)

| Tool | What it does |
|------|--------------|
| **✂ Cut** | Cut anything, from one word to several speeches |
| **+ Insert** | Add words to a line, or a whole new speech |
| **↺ Restore** | Bring back what you cut or changed |
| **⊕ Edit SDs** | Cut, reword or add stage directions, and choose who enters and exits ("SD" is short for stage direction) |
| **⇄ Reassign** | Give a speech to another character |
| **⌥ Split/Indent** | Divide a speech in two, or indent a shared line of verse |
| **♪⊛ Song/Dance** | Mark what is sung or danced |

- **?** explains the tool you are using. For the Cut tool it also has advice on how to cut a play.
- **‹ 3 / 12 edits ›** takes you from one of this tool's changes to the next. With Restore it goes through all changes. You see it once there is something to go to. A speech with several changes counts once.
- **⟲ Undo** and **⟳ Redo**, or **Cmd/Ctrl+Z** and **Cmd/Ctrl+Shift+Z** (or **Ctrl+Y**), go back and forward up to 20 steps. The steps are forgotten when you change to another draft or reload the page.
- **✕ Done**, or **Esc**, leaves edit mode. While Find is open, the first **Esc** closes Find. Your changes are already saved.

### Making cuts

**With the mouse**: with **✂ Cut** chosen, drag across the text and let go. That text is cut: it turns red and is struck through. You can drag across several speeches, and let go beside the text: the cut ends in the line where the pointer is. Stage directions in between are not cut; use **⊕ Edit SDs** for those.

**A long passage**: click where it begins, scroll to where it ends, then hold **Shift** and click there. **One word**: double-click it. Three clicks cut the line.

When all its speeches are cut, a scene is marked "fully cut". Its entrances and exits, and most other stage directions, stay in the script, also in the Clean view, until you cut them too. Some go with the words around them, and come back with them: the heading of a song, and many short directions in the middle of a speech, such as *Aside.*

**A whole speech**: point at the speech and click **✂ cut** beside the speaker's name. If a stage direction interrupts the speech, each part has its own button.

**On a touch screen**: select the text as you normally would, then tap **✂ Cut selection** at the bottom right.

Beside each name you see how many lines the speech has, such as "(8L)". After a cut it reads "5 / 8L": five of eight lines are left. With **Words** or **Time** chosen in the panel on the right, it counts words: "(55W)".

### Restoring

1. Choose **↺ Restore**.
2. Click **↩ restore** beside the name of a cut or changed speech, or beside a cut stage direction.

**↩ restore** undoes what you cut or added in the speech, and brings back its speaker and the note beside the name. Other changes are undone with the tool that made them: who enters and exits, splits, indents, songs, and what you inserted. To undo only the last thing you did, use **⟲ Undo**.

**↩ restore all**, in the heading of a scene, restores every cut in that scene. What you added there stays. While the script shows only one character, it restores only what you see.

### Stage directions

<img src="images/directions.webp" width="800" alt="With ⊕ Edit SDs chosen, each stage direction has a pencil, the names of the people it moves, a list to add more, and a ✂ cut button" />

Choose **⊕ Edit SDs**. Every stage direction then has these buttons:

- **✂ cut** cuts the direction. To bring it back, use **↺ Restore**.
- **✎** changes its words. Click **✓**, press **Enter** or click elsewhere to save. **✕** or **Esc** cancels. The direction is then marked "edited". To go back to the printed words, choose **↺ Restore** and click **↩ restore text**.

**Who enters and who exits**: under each entrance and exit are the names of the people it moves. They decide who is on stage, and so [stage time](#running-time), clashes in [Casting](#7-casting-and-doubling) and quick changes.

- Click a name to take that person out. Click the struck-through name to put them back.
- Pick someone from the **+ add** list to bring them in.
- **⟳ sync exits**, on an exit, fills in everyone who is on stage at that moment.
- **⟳ sync entrances**, on an entrance, adds the people for whom the scene has no entrance, unless they have already spoken. You see it only where there is someone to add.

**Add a stage direction**: point at the gap between two speeches, or above the first one of the scene, and click **+ Insert SD**. Write the direction. From words such as Enter, Exit or Exeunt, and from the names in it, the app chooses the type (**Entrance** or **Exit**, and **Business** for anything else) and the characters. **Delivery**, for how something is spoken, you choose yourself. Check the type and the characters, change them if you need to, and click **Insert**. After “They exit” or “Exeunt” you choose the characters yourself. The new direction is marked "inserted". With **⊕ Edit SDs** chosen, it has **✎ edit** and **✕ remove** buttons.

**The note beside a name**, such as *aside*: click **✎** to change it, or **+ note** to add one. **✓** or **Enter** saves, **✕** or **Esc** cancels. To take a note away, empty it and save.

### Speech reassignment

1. Choose **⇄ Reassign**.
2. Click the speaker's name.
3. Click the name in the box and choose another character. If the box says **ALL ↓**, click that first to see the names. You can also add a second speaker with **＋ add**, take one of several out with **×**, or give the speech to everyone on stage with **→ ALL**.
4. Click **✓**, or click elsewhere, to save. If you change your mind, use **⟲ Undo**.

The old name is struck through in red, and the new one is green. A speech for everyone on stage is headed "ALL" in the script and in every export. **↺ orig** in the same box goes back to the printed speaker. In the counts, the lines left now belong to the new speaker, and the original count stays with the old one.

⚠ beside a name in the list means that no entrance in your draft names this character. They may still come on with a group, like the First Plebeian in *Julius Caesar*.

### Splitting speeches

1. Choose **⌥ Split/Indent**.
2. Click the word that the second part should begin with. It can also be a word you added; words you added before it stay in the first part. To split between two lines, click the **✂** that appears between them.
3. To give one part to someone else, choose **⇄ Reassign** and click its speaker's name.

To join a part to the one before it, point at it and click **↩ merge**. This also works when the part is cut.

The arrow buttons on the first and last line of a speech (**⊕⇥** and **⇤**) indent the line, or take the indent away, to show that two speakers share a line of verse.

### Inserting text

**A new speech**: choose **+ Insert**, point at the gap between two speeches, or above the first one of the scene, and click **+ Insert here**. Choose the character, write the lines, and click **Insert**. The speech is marked "inserted" and has a green edge. While **+ Insert** is chosen, **✎ edit** and **✕ remove** are beside it. New speeches count in line counts, running time and cue scripts.

To add words to a line that is there already, see [Word-Level Editing](#3-word-level-editing).

If a scene is divided into parts, what you insert above a "Part B" line stays above it, in Part A.

### Songs and dances

Choose **♪⊛ Song/Dance**. Click **♪ song** or **⊛ dance** under a stage direction to mark it, and again to unmark it. Click a line to mark it as sung, and again to unmark it. This works only on what is printed in the play, not on speeches and directions you inserted. To count the time of a dance you added, mark a printed stage direction near it.

To say how long a song or a dance lasts, see [Running time](#running-time).

---

## 3. Word-Level Editing

- **Cut a word**: choose **✂ Cut** and drag across it.
- **Add words**: choose **+ Insert** and click in the line where they should go. Type them and press **Enter**. The app adds the spaces around them. To add words at the end of a sentence, click the last letters of its last word: "nine." becomes "nine sharp." Click after the full stop, and they come behind it. Added words are green and underlined.
- **Change words you added**: with **+ Insert** chosen, click them.
- **Remove words you added**: with **+ Insert** chosen, point at them and click the small **×**.
- **Replace words**: cut them, choose **+ Insert**, and click on what you cut. What you type goes in its place. This also works on a whole line or a whole speech that is cut: then only the words you type are spoken.

<img src="images/words.webp" width="640" alt="Two speeches with changed words: “raveled sleave” is struck through, “tangled threads” stands behind it in green, and in the second speech a line and a half is cut" />

The Standard view shows cut and added words. The Clean view shows the finished text.

---

## 4. Line Counts and Running Time

The panel on the right of the script shows what is left after your cuts. On a small screen, tap **≡ Info** below the bar, at the right, to open it.

<img src="images/panel.webp" width="288" alt="The panel with Time chosen: a running time of 2h 3m with the interval, and the time each actor is on stage" />

### Tabs

- **Lines** — lines left, and lines in the full text, for the play and for each actor and character
- **Words** — the same in words, which says more in plays with much prose
- **Time** — the running time of the show, and how long each actor and character is on stage

Red means less than in the full text, and green means more. Someone's time on stage grows, for example, when you add them to an entrance.

The numbers beside the headings and the names in the script change with the tab, and so does the Dashboard.

A line that two speakers share counts once for each of them. A line that is partly cut still counts as one, and so does a line that a stage direction interrupts or that you split in the middle. If you give the two halves to different speakers, each of them has a line.

### Running time

The running time is the number of words left, divided by the **Words per minute** in ⚙ Settings, plus the time you add for songs, dances and pauses. In Settings, drag the slider to a speed from 80 to 220, or click a common one: **Slow** 100, **Amateur** 130, **Default** 135, **Experienced** 150, **Professional** 180. Then click **Save**. Time a scene or two in rehearsal and set the speed of your own company.

**Songs and dances** take longer than their words. To add minutes:

1. Open the Dashboard (click your project's name) and choose **Scenes & Pauses**.
2. Under the scene, find the violet or cyan bar with the song or dance, and click **+ time**.
3. Type the minutes and press **Enter**.

If a song or dance has no bar, mark it first with the [♪⊛ Song/Dance](#songs-and-dances) tool. These minutes count for the scene and the show, but not for each person's time on stage.

**Intervals** are added on the same page; see [Scenes & Pauses](#tab-1--scenes--pauses).

**Time on stage** runs from a character's entrance to their exit, whether or not they speak. It follows the entrances and exits written in the script. Someone in a scene with no entrance counts as on stage from its start, and someone with no exit until its end. Nobody is carried over to the next scene. An actor who plays two people on stage at the same moment has that moment counted once.

**Missing entrances and exits.** Many scenes leave some of them out. The app then assumes the rule above, and warns you, because you may want to write the direction yourself. Brutus and Cassius in *Julius Caesar* 4.3 are an example: the scene never says that they enter. When you choose **Time** on the Dashboard, a notice with ⚠ says how many directions are missing; click it to see who and where. The same ⚠ stands beside each time that depends on one in the Matrix. Once the parts are cast, it also stands there in Rehearsal, and beside the actor's name under Scenes & Pauses. Totals for the whole play do not carry it. The notice has three lists:

- **No written entrance**: counted as on stage from the start of the scene, or as off stage if they had left it before.
- **No written exit**: counted as on stage until they enter again or the scene ends.
- **Speaks after leaving or before entering**: counted as off stage while they speak.

To add a direction:

1. Open the scene in the script, and choose **✎ Edit**, then **⊕ Edit SDs**.
2. On an entrance or exit in the right place, pick the character from the **+ add** list.
3. If there is none, point at the gap where it belongs, click **+ Insert SD** and write it, for example “Enter Brutus and Cassius”. Check that **Entrance** or **Exit** and the right characters are chosen. For someone who is on from the start, use the gap above the first speech.

If someone is only heard from off stage, choose **⊕ Edit SDs**, click **+ note** beside their name at each of their speeches in the scene, and write *[within]*. They then need no entrance.

### Line numbers

Every fifth line of a scene has a number at the right, to compare with a printed script.

- **Standard** counts all lines, also the cut ones, so the numbers match the full text.
- **Clean** counts only the lines that are left, and the lines you added.
- **Side by side**: the left column counts like Clean, and the right column like Standard, also when you compare two drafts.

To hide them, open the **Script** menu and click **Line numbers**. The same choice is used for the Word export.

---

## 5. Managing Cuts (Versions)

A project can hold several drafts of the script, such as "First pass", "Matinee" and "Touring". A new project has one, called "Draft 1". The bar shows the draft you are in, in brackets under your project's name.

<img src="images/drafts.webp" width="384" alt="Settings: under Draft are the list of drafts and the buttons Rename, Delete and + New" />

Open **⚙** Settings and look under **Draft**:

- **Change to another draft**: pick it from the list. The page behind Settings changes at once.
- **Rename**: click **Rename**, type the new name and press **Enter**.
- **Start another draft**: click **+ New** and type a name. Under **Start from**, choose **Blank (no cuts)**, or **Clone from:** one of your drafts to carry on from there. Click **Create**. You are then in the new draft.
- **Delete**: click **Delete** and confirm. A deleted draft cannot be brought back. The last draft of a project cannot be deleted.

**Each draft has its own**:
- cuts, added words and speeches, splits and speakers
- stage directions, and who enters and exits
- order of scenes, scenes divided into parts, and pauses
- songs and dances, and their minutes
- names you gave to characters
- characters marked for removal

**All drafts share**:
- the actors, the cast and the must-double pairs. To keep more than one cast, save each as a cast option in [Auditions](#auditions--comparing-cast-options)
- the notes on acts and scenes in the Dashboard
- the settings

---

## 6. View Modes

Open the **Script** menu and choose:

- **Standard** — the whole text, with your cuts struck through in red. This is the view to work in.
- **Clean** — only what is left. Use it to read your version through.
- **Side by side** — your version on the left, the original text on the right. The **Left** and **Right** lists at the top change what each side shows, so you can also compare two drafts. Pauses stand in the column of the draft that has them. The two lists and the list of scenes stay in sight while you scroll. The panel on the right is hidden here.

<img src="images/side-by-side.webp" width="800" alt="Side by side: the touring cut on the left with its changes marked, the original text on the right" />

**Line numbers**, in the same menu, turns the numbers on and off.

Clean and Side by side are for reading. If you click **✎ Edit** there, the app changes to Standard. You then edit the draft that is chosen in **⚙** Settings, whatever the two lists show. It has a ● in the lists.

---

## 7. Casting and Doubling

Click **Casting** in the bar. Your actors are at the top, warnings come next, and then there is a card for each character who speaks. Characters who only appear, such as attendants, have no card, and **Suggest** does not count them.

<img src="images/casting.webp" width="800" alt="The Casting page: a card for each character with lines, words, time on stage, the actor who plays the part, and what else that actor could play" />

The cast belongs to the project: all drafts share it. To keep more than one, see [Auditions](#auditions--comparing-cast-options).

### Assigning actors

1. Type a name in the **Actor name…** box and click **Add Actor**. Do this for each actor.
2. On a character's card, open the list that says **Unassigned** and pick an actor.

The app helps you to double:

- **⚠** before a name in the list means that this actor already plays someone who meets this character on stage. It also appears when both speak in a scene and one of them does so while off stage, so that the script does not say whether they meet. It does not warn of quick changes; **can also play** does.
- **Doubling Conflicts**, above the cards, lists every actor who has to be two people on stage at the same time. It also lists an actor whose two characters both speak in a scene while one of them is off stage, because the script does not say whether they meet.
- **▸ … can also play**, on a card, lists the parts that would fit this actor, and the parts that would clash.

A card also shows how many lines and words the character has, and how long they are on stage. Signs beside the name warn you: **⚠** with a number counts doubling conflicts, **⚡** means a quick change, and **⚠ must-double conflict** means that a must-double pair has two different actors. If two characters have the same name, the scene where each first speaks stands beside it. A character with nothing left to say and no entrance or exit has no card, because they need no actor. They are in the list **Not in this draft** below the cards. If you cut only the lines, the character still comes on, so **Suggest** still gives them an actor. [Removing a character](#removing-a-character) takes out both.

### Adding and managing actors

- **Rename**: click the actor's name, or the pencil beside it.
- **Change the colour**: click the coloured dot.
- **Remove**: click **✕**. If the actor has parts, you are asked first. They are also taken out of every cast option.
- **Sort**: by name, lines, words, stage time or first appearance.
- **Unassign all** takes all parts away from all actors, after you confirm. Outside Auditions this cannot be undone, and it also empties the cast option with the ✓.
- **⚠** beside an actor's name means less time on stage than the minimum in ⚙ Settings. **🚫** counts their doubling conflicts and **⚡** their quick changes. Below the name are their parts, and their lines, words and time on stage in all.

### Character aliases

To call a character something else in your production, click the name on the card or the pencil beside it, type the new one and press **Enter**. The printed name stays beside it in brackets. To go back to it, empty the box and press **Enter**. The new name appears at the speeches, in the cue scripts and in the exports of this draft. The words of the stage directions keep the printed name; you can [change them](#stage-directions) yourself.

### Removing a character

1. On the Script page, click the character in the panel on the right, then **Remove…** in the bar above the script. On the Casting page, point at the character's card and click **✕**. For characters you marked, the button is also in the list **Not in this draft** there and in Dashboard → **Integrity**.
2. Choose what happens to the speeches that only they say: **Cut them**, or **Give them to** somebody else. Whoever gets them is then on stage whenever one of the two would have been, and enters and exits for both.
3. The window lists what else changes. Speeches they share with others are left to the others, or, if somebody takes the part, that person says them too. They are taken out of every stage direction, and a direction that is then about nobody is cut.
4. Click **Remove**. One Undo on the Script page takes it all back.

<img src="images/remove.webp" width="420" alt="The window Remove Ross from this draft: cut the 39 speeches or give them to somebody else, what else changes, and the stage directions that will still have the name" />

**Their name in other directions**: "Enter Dogberry and his compartner Verges with the Watch" still says Verges, because the app does not rewrite Shakespeare's sentences. The window lists these directions beforehand. Afterwards, the script filtered to the character shows them with a **✎ Reword** button, and so it does with a note beside a name, such as *[aside to Donalbain]* in *Macbeth*. The bar counts how many are left.

**A whole group**, such as the Citizens: removing it leaves its members alone. A First Citizen who still speaks comes on and leaves by name.

**How to see that a character is gone**: the bar above the script says "is no longer in this draft" and what became of the speeches. On the Casting page the character has no card, and stands crossed out under **Not in this draft**. The Dashboard, Suggest, and the list of characters in the cue scripts and the Clean exports leave them out. The panel on the right of the Script page still has the name, crossed out, and the **Integrity** tab of the Dashboard still lists them. It makes no difference whether you used **Remove…** or cut everything by hand. If you did it by hand and a stage direction still has them, the bar offers **Remove the rest…**.

<img src="images/not-in-draft.webp" width="800" alt="The list Not in this draft: each character is crossed out, with what became of the speeches and the links Show in script and Bring back" />

**To bring a character back**, click **Bring back** in the bar or in the list. This takes back what **Remove…** did, also weeks later, and leaves everything else you have done since. A speech that you had cut before, or that you cut or gave to somebody else later, stays so. Speeches you had added for them yourself are deleted if you chose **Cut them**, and only Undo restores those. If you gave them to somebody, they come back too. If you have restored a few speeches by hand, the button on the Script page is called **Bring back the rest**. If you cut the character by hand, they get everything that the play has for them. If they had an actor, that actor has the part again.

**Only thinking about it?** On the character's card, point at the name and click **⚑** beside it. This marks the character for removal: they move to **Not in this draft**, Suggest leaves them out, and they cause no conflicts or quick-change warnings, but nothing is cut. The list says how much of them is still in the script. **Unmark** takes the mark away.

### Character links

If two characters must be played by the same actor, such as Theseus and Oberon, click **+ must double** on one card and choose the other character. **Suggest** will then give both to one actor. Click **×** on the pair to undo it.

In Auditions, the pairs you change belong to the cast option you are working on. When you choose that option for the project, they become the pairs of every draft.

### Suggesting a small cast

**Suggest** works out how few actors can play the script as you cut it.

1. Click **Suggest**. The box shows the fewest actors it found ("fewest found"). Very rarely, one actor fewer would also have worked.
2. To aim for another number, type it under **Desired # of actors**. The number counts everyone, also actors who are already cast.
3. Click **Suggest**. If you already have actors, choose instead:
   - **Replace** — cast every part again. Your actors are used first, and more are added if needed. The cast you had stays available in Auditions, as an option beside the new one; if the suggestion is the cast you have, no option is added. Characters who are not in this draft keep their actor, because another draft may need them. If you are in Auditions already, click **+ New Option** after **Apply** to keep both.
   - **Extend** — keep the cast. The parts nobody plays yet go to your actors where they fit, and then to new ones.
4. Read the preview, and click **Apply** or **Dismiss**.

<img src="images/suggest.webp" width="800" alt="The preview of Suggest for nine actors: who plays what, and which costume changes would be too quick" />

Suggest never gives one actor two characters who are on stage together, who leave too little time to change, or who both speak in a scene where one of them is off stage (then nobody can tell whether they meet). Must-double pairs always go together, even when they clash; the preview then says so. The only exception is Extend, when the two are already cast with different actors. Characters with the same name, such as a messenger in two acts, share an actor where that causes no clash and costs no extra actor. If you ask for as many actors as there are characters, they go to different actors.

If you ask for fewer actors than the fewest found, some of this cannot be avoided. Suggest then looks for a cast whose characters share little time on stage. It does not try every possible cast, so you may still find a better one by hand. The preview lists the pairs that share an actor although they meet, and the quick changes that leave too little time. If you ask for more actors than there are parts, it says so.

### Missing entrances and exits

The app knows who meets whom only from entrances and exits. Where the script leaves one out, it assumes that the character is there from the start of the scene or until its end. A notice under **Doubling Conflicts** lists these characters scene by scene. It is the same list as on the Dashboard; [Running time](#running-time) says what it means and how to add a direction.

### Auditions — comparing cast options

In **Auditions** you try out casts without changing the one you have: another actor as Macbeth, two leads who trade parts, or the same play with eight actors instead of twelve. Each cast you keep is a **cast option**, such as "Dev and Cleo" or "Eight actors". All options use the same list of actors.

1. On the Casting page, click **Auditions** in the bar. The bar turns blue. The first time, your present cast is saved as an option.
2. Give parts to actors as usual. Who plays whom is not kept until you say so, with one of the buttons in the blue box (**Update Option** is in the blue bar too). Actors you add or change, names of characters and ⚑ marks count at once, and so do the actors that Suggest adds. Removing a character or bringing one back changes the script at once, too.
3. Then choose:
   - **+ New Option** — keep this cast under a new name
   - **Update Option** — save the changes in the option you are working on. The project's cast stays as it was, even if this option has the ✓, until you choose the option
   - **Choose casting option: …** — save it, make it the project's cast, and leave Auditions
4. Click another option in the blue box to see that one. ✓ marks the option that is the project's cast. **✎** beside an option renames it, and **✕** deletes it.
5. **Exit Auditions ×** leaves without changing the project's cast. Going to another page also ends Auditions.

If you have unsaved changes, the app asks before it drops them. The browser also asks when you reload or close the page.

**Compare** puts up to three options side by side, by **Words**, **Lines** or **Time**. So you see what each actor would play in each of them, and how much that is. It shows the options as you last saved them, so click **Update Option** first. Click a heading to sort.

<img src="images/compare.webp" width="720" alt="Compare Cast Options, three casts side by side: Ben plays Macbeth and Ana plays Lady Macbeth, or Dev and Cleo do, or eight actors play everything. Each actor has a row with the parts and the words" />

Changes you make on the Casting page outside Auditions are saved in the option with the ✓ too.

### Download Casting Sheet

In Auditions, click **Download Casting Sheet** to get a PDF to print and write on. It has a card for each character who has one on the Casting page, with their lines, words and time on stage and a blank line for the actor's name, and a card for each actor with room for their parts. It never shows who is cast as whom, so you can hand it out while you are deciding. It does show must-double pairs.

### Quick-change warnings

When an actor leaves as one character and comes back as another too soon, you see a card such as:

```
⚡ Ben Jones   First Witch → Duncan   0s gap
   Act 1, scene 1: ~l.13 → Act 1, scene 2: at the start
```

The first line says who has to change, and how long they have. The second says where they leave and where they come back, counted in lines of the full text. You set how much time is enough in ⚙ Settings, under **Quick-change threshold (minutes)**. It starts at 2.

### The `?` help panel

**?**, at the end of the row with **Suggest**, explains how the suggestion works and has some background on doubling in Shakespeare.

---

## 8. Scene Dashboard

Click your project's name in the bar. At the top, choose **Lines**, **Words** or **Time**: most of the numbers on the page follow that choice. On the right is the running time of the show, pauses included. Once you have cut something, the original time stands below it, without pauses.

### Tab 1 — Scenes & Pauses

All scenes in playing order, with their length and the actors who are in them. Point at an actor to see how long they are on stage. ⚠ beside a name means that an entrance or exit is missing there, so that time is not certain.

<img src="images/dashboard.webp" width="800" alt="Scenes & Pauses: scenes with their lines left and their actors, a note, and an interval of 15 minutes after Act 3, Scene 4" />

- **Add an interval**: click **+ Add pause** below a scene. Give it a name and a length in minutes, and click **Save**. Pauses count in the running time. A pause stays with the scene above it: if you move that scene, the pause moves too.
- **Change the order of scenes**: point at a scene and drag it by the **⠿** that appears. Let go on another scene or between two scenes: an amber line shows where it will go. The script, the counts and the exports follow the new order.
- **Add a note**: point at an act or a scene and click **+ add note**. Notes are for you: they also appear in the Matrix and Rehearsal tabs, but in no export.
- **Add time for a song or a dance**: click **+ time** on the violet or cyan bar below the scene.

**Divide a long scene into parts**, for rehearsal or to put an interval in the middle:

1. Click the small icon beside the scene's name. When you point at it, it says "Subdivide scene by line no".
2. Type the number of the last line of the first part, as the Standard view shows it. The part ends with the speech that has this line. The box shows where Part B would begin.
3. Click **Split here** or press **Enter**. A scene can have up to three parts: A, B and C.

Where several people come on together, with at least a minute of the scene before and after, the app suggests where to divide: "2 places to divide this scene". Click it to see each place: the line and the entrance where Part B would begin, and how long both parts would be. Then click **Apply split here**. The other suggestions for the scene go away; for a third part, use the icon.

Point at Part B or C and click **×** to join it to the part above. A pause between the two is removed as well. In the script, a line marked "Part B" shows where the part begins.

You can take away what you added here: click **✕** on a pause (**✎** changes it), or **×** beside the minutes for a song or on Part B or C. This page has no Undo of its own. To take back a move, or to get back something you removed, open the script, click **✎ Edit** and then **⟲ Undo**.

### Tab 2 — Matrix

A table of scenes and characters, with the lines, words or time of each character in each scene. Characters with an actor stand under the actor's name.

<img src="images/matrix.webp" width="800" alt="The Matrix: a row for each scene and a column for each character, grouped by actor, with the lines in each scene" />

- Click a character or an actor to see only their scenes.
- Click a scene to see only the characters in it.
- You can choose several of each. Click one again, or **Clear**, to go back.

A dot means that the character has no lines, words or time there. Choose **Time** to see also the scenes where someone is on stage without speaking. ⚠ beside a time means that an entrance or exit is missing there, so the time is not certain.

### Tab 3 — Charts

- **Bar** — one bar for each character, the largest part first.
- **Presence** — when each character speaks:
  - **By line number** has a row for each character, from the start of the play to the end, in the order your draft plays the scenes. If you move a scene into another act, its act gets a second heading there.
  - **By scene** has a row for each scene, longer for longer scenes.
  - Solid colour is what is left, and pale is what you cut. Point at a piece for details.
  - Click characters and scenes to pick them out. You can pick several of each. **Clear filters** undoes it.

<img src="images/presence.webp" width="800" alt="The Presence chart: a row for each character, with a mark wherever in the five acts they speak" />

### Tab 4 — Rehearsal

- **By Actor** — each actor's scenes after your cuts, for planning calls. Scenes where they are on stage without speaking are listed too, with "no lines". Type in **Filter actors/characters…** to find one.
- **Suggested Rehearsal Blocks** — scenes that have people in common, grouped so that fewer of them wait around. Any two scenes in a block share at least a third of the people they need. Each block shows its length, the actors to call and the scenes. Characters without an actor are listed under **Not cast**, and each of them counts as one person. Characters who never speak have no card on the Casting page and are not listed, so remember to call them yourself. They can be groups, such as Attendants, or single people, such as Labeo in *Julius Caesar*. **★ Full company** is a block that needs everyone who has something to play; a block with somebody who is not cast is never called that. Some scenes are in no block, because they share too few people with the others, would make too short a block, or were left over from one that became too long. They stand below the blocks under **In no block**, with the people they need, so that you can plan them yourself. **?** beside the heading explains how the app makes the blocks.
  - **By character** or **By actor**: choose **By actor** once the play is cast, so that doubling is taken into account.
  - **Divided at entrances** or **Whole scenes**: with the first, the app itself divides a scene wherever several people come on together, so "Part B" in a block need not be your Part B. Below a part that begins in the middle of a scene it says where, such as "After line 69: Enter Sir Toby and Andrew." Once you have divided a scene, the second choice is called **Your parts** and plans with your parts.
  - Set the shortest and longest block in ⚙ Settings, under **Rehearsal block duration (minutes)**. The long scenes with the most speakers are always blocks of their own: of the scenes of 10 minutes or more, the one with the most speakers, and those with at least four fifths as many. The app does not divide them, also when they are longer than your longest block. If you divide one and choose **Your parts**, each part is a block.

<img src="images/rehearsal.webp" width="800" alt="The Rehearsal tab: the scenes of each actor on the left, suggested blocks with the actors to call on the right" />

### Tab 5 — Props

A first list of props for your stage manager, found in the stage directions and the speeches of the current draft. Grey marks come from stage directions, and are reliable. Amber marks come from speeches, and are guesses: a solid edge is more likely than a dashed one. Point at a mark to read the words around it. The app looks only for common objects, such as swords, letters and cups, so others are missing: Thisbe's mantle in *A Midsummer Night's Dream*, for example. Check the list before you use it.

### Tab 6 — Integrity

Loose ends in the draft. Click a heading to open it. The number on the tab counts what is under Entrance/Exit Checks. It is there before you cut anything, because attendants and small parts are listed too.

- **Entrance/Exit Checks**
  - *Missing Entrances and Exits*: scene by scene, the same list as in the notice. [Running time](#running-time) says how to add them.
  - *Presence-only*: characters who come on but have nothing left to say, and in which scenes.
  - *Small parts*: characters with fewer than 10 lines left, and the scenes where they speak. Those you have cut down come first, such as "9 of 73 lines".
- **Removed / Flagged Characters** — characters you marked for removal or cut completely, and what is still left of them, also stage directions that only mention their name. **Show in script** opens the script with only this character. **× Unmark** takes the mark away. See [Removing a character](#removing-a-character).
- **Name Diagnostics** — a table for tracing where a character's name comes from. Click the words under **SD References** to see in which stage directions they stand.

---

## 9. Exporting and Importing

Every export uses the draft that is open. To export another one, first pick it under **Draft** in **⚙** Settings.

### HTML export

Open **⚙** Settings and, under **Export**, click **HTML**. You get one file that anyone can open in a browser, without the app. In it they can:

- change between **Clean**, **Standard** and **Side by side**
- click a character on the right to see only that part (not on a phone). This list also shows who plays whom
- jump to a scene, and print

The app says when the file is ready, and what it is called. It goes to your downloads, or your browser asks where to save it.

They cannot change the text, and the file cannot be opened in the app again. To pass on a project to work on, send the [project file](#11-saving-and-opening-projects).

### Printing the script

Click the printer in the bar on the Script page. The app prints what you see, so set the page up first:

- choose **Clean**, **Standard** or **Side by side**, and **Line numbers**, in the **Script** menu
- for one scene, click the small circle at the left end of the strip
- for one part, click the character or actor in the panel on the right
- scenes you have folded away are printed as a heading only

For a printout with the title and the name of the draft on it, export HTML and click **Print** in that file.

### Word export (.docx)

1. Open **⚙** Settings and, under **Export**, click **Word**.
2. Choose **Clean** (only what is left) or **Standard** (cuts struck through in red, additions in green).
3. Choose whether you want **Line numbers**.
4. Click **Download Anyway**.

The document begins with the title, the name of the draft and the list of characters. In Standard, those you cut completely are struck through; in Clean they are left out. Each act after the first starts on a new page.

Changes that you make in Word do not come back into the app. The one exception is highlighted text, which can be imported as cuts.

### Importing cuts from Word *(experimental)*

If you marked your cuts in a Word document by highlighting them, the app can read them into a new draft.

1. Open **⚙** Settings and click **Import cuts from a Word document (experimental)**.
2. Read the explanation, tick **I understand — only highlighted text will be imported as cuts**, and click **Continue →**.
3. Click **↑ Choose .docx file** and pick your document.
4. Read the summary. It tells you how much of the document matches the play and what will be cut, and it lists any highlighted text that was not found in the play. Nothing is cut for that text, so check it by hand.
5. Give the draft a name, and click **Create draft**.
6. Click **View in script →**. You are now in the new draft. To go back to another one, pick it under **Draft** in Settings.

The new draft starts from the full play, with only the highlighted text cut. The cuts, added words, pauses and order of scenes in your other drafts are not in it, even if the document came from this app. Your other drafts are not changed.

**The layout does not matter.** The app finds the place by the words. Speeches in paragraphs or line by line, names beside or above the text, tables, another order of scenes, or only a few scenes all work.

**What counts as a cut**: highlighted text, in any colour, and nothing else. Highlighted stage directions, names and headings are left out, and so are Word's tracked changes. Where your document has a different word from the play in the same place, highlighting it cuts the play's word.

**How well it matches**: green means that most of the document is in the play. Amber means that much of it is not, perhaps because it follows another edition, so check the draft with care. If less than 40% matches, the document is refused; it is probably another play.

### Cue scripts

A cue script has one actor's lines, each with the last few words of the speech before it, and the stage directions that concern them. It does not mark where a new scene begins; [Line Buddy](#line-buddy--learn-lines-one-at-a-time) does. Click **Cue Scripts** in the bar.

1. Choose the actor from the list. Their script appears below.
2. Click **Print / Save PDF** to print it, or to save it from the print window.

<img src="images/cue-script.webp" width="800" alt="The Cue Scripts page with the script of one actor, who plays Lady Macbeth and Lady Macduff" />

For everyone at once, click **Download All as ZIP**. You get a PDF for each actor.

To find words in the cue script on the page, press **Cmd+F** or **Ctrl+F**, or click the magnifying glass. It works as [on the Script page](#1-the-script-editor): **Enter** goes to the next match, **Shift+Enter** to the one before, and **Esc** closes it. It also finds names, such as one of your parts.

**Names in other alphabets**: the PDFs can print Latin, Greek, Cyrillic, Hebrew and Arabic letters. Others, such as Chinese or Japanese, appear as □, and the app tells you which. For those actors, use **Print / Save PDF**.

### Line Buddy — learn lines one at a time

Line Buddy is a page for learning lines. It shows the cues and hides the actor's lines. The actor says a line, reveals it to see whether it was right, and goes on to the next one, also inside a long speech. It opens in any browser, also on a phone, and needs no internet connection.

On the Cue Scripts page, click **Export Line Buddy** for the actor you have chosen, or **All Line Buddies (ZIP)** for everyone, and send each actor their file.

<img src="images/line-buddy.webp" width="560" alt="Line Buddy: a cue and a speech of Lady Macbeth with its first lines revealed, the place of the line to say next, and the buttons Back, Reveal and Whole speech" />

How the actor uses it:

- Every hidden line has its place in the speech, with a dotted line below it. An amber line marks the one to say next
- **Reveal ▼** shows that line, in verse and in prose: one line as it is in the cue script. After the last one of the scene it says **Next Scene →**
- **Whole speech** shows the rest at once, up to the next cue, for practising only the cues
- **Back** takes back the last step, also when that step went to another scene
- **←** and **→** at the top go to the scene before and the next scene, and the list between them goes to any scene

With a keyboard:

- **Space** or the right arrow key does the same as the **Reveal ▼** button
- **s** does the same as **Whole speech**, and the left arrow key the same as **Back**
- **[** and **]** go to the scene before and the next scene
- **g** goes to the list of scenes; choose one with the up and down arrow keys

---

## 10. Settings

Click **⚙** at the right of the bar. If the red bar or the blue Auditions bar covers it, click **✕ Done** or **Exit Auditions ×** first. Drafts and the theme change at once. Click **Save** to keep the rest. **Cancel**, **Esc** or a click beside the box drops it. Saving the project and exporting keep it too.

| Setting | What it does |
|---------|--------------|
| **Project name** | The name of your production, such as "2026 Tour". Leave it empty to use the title of the play |
| **Draft** | Change to another draft, or rename, delete and add drafts. See [Managing Cuts (Versions)](#5-managing-cuts-versions) |
| **Theme** | **Light**, **Dark**, **Auto** (as your computer is set) or **1602**, which looks like an old printed book. You can also change it on the home page |
| **Save Project (.sss.json)** | Saves your project as a file on your computer. This is your backup |
| **HTML**, **Word** | Export the script. See [Exporting and Importing](#9-exporting-and-importing) |
| **Import cuts from a Word document** | Makes a new draft from the highlighting in a Word document |
| **Words per minute** | How fast your company speaks. All times depend on it. It starts at 135 |
| **Quick-change threshold (minutes)** | Changes shorter than this are listed in Casting. It starts at 2 |
| **Rehearsal block duration (minutes)** | The shortest and longest block of several scenes that the Rehearsal tab suggests. They start at 5 and 60 |
| **Min actor stage time (minutes)** | Actors with less time on stage get a ⚠ in Casting. It starts at 10. Set it to 0 for no warnings |

---

## 11. Saving and Opening Projects

**The app saves every change by itself**, but only on this computer and in this browser. Keep a file as well.

**Save a file**: open **⚙** Settings and click **Save Project (.sss.json)**. Do this at the end of each session, and keep the file somewhere safe, such as a cloud folder. The file holds everything: all drafts, actors, cast options and settings.

**Open a file**: on the home page, click **↑ Open Project** and choose the `.sss.json` file. If the project is already in the app and the two are different, you are asked what to do:

- **Keep both** opens the file as a separate project, with "(from file)" after its name.
- **Replace** puts the file in place of the project in the app, and the version in the app is lost.
- **Cancel** changes nothing.

The question shows when each was last changed, and which is newer.

**Work with someone else**: send them the project file. Two people cannot work on one project at the same time. On a shared server, too, each person sees only the projects in their own browser.

**The home page** lists the projects in the app. Click one to open it. To start another, click a play under **Start a new project — choose a play**, give it a name and click **Create project**. **↓ Save** saves its file, and **× Delete** removes it after you confirm. **↓ Save all** puts all of them in one ZIP file; unzip it before you open a project from it. If there is only one project, you get its project file instead. **Delete all** removes every project.

A project that can no longer be read has "(damaged)" after its name. **↓ Save** still saves its data, and you can open your last backup in its place.

**More than one tab**: you can have the script open in one tab and Casting in another. Each picks up what the other saves.

**New versions**: the desktop app looks for a new version each time it starts. On Windows and Linux it downloads it and asks whether to restart; if you choose **Later**, it is installed when you close the app. On a Mac, **Download** opens the page where you get it.

### ⚠️ Storage risks

You lose the projects in the app if:

- you clear your browser's data, or the browser clears it because the disk is full
- you worked in a private or incognito window, and close it
- you change to another computer or another browser, or between a browser and the desktop app
- the computer is wiped

So save a file regularly.

If the app has no room left, a red notice says that your latest changes are not saved. Click **Download backup** in the notice first, or **↓ Save** on the home page: both have your latest changes. Then delete projects you no longer need on the home page. As soon as there is room, the app saves your changes and the notice goes away.

---

## 12. Authentication

If you use the app on a shared server, it may ask for the team password. Type it and click **Sign in**. You stay signed in for seven days. After ten wrong passwords you have to wait 15 minutes. The desktop app has no password.

If you run the server yourself, the [Setup Guide](SETUP.md) says how to set the password, or how to turn the login off on your own computer.

---

## Next steps

- See the [Features Reference](FEATURES.md) for a short list of everything the app can do, and all keyboard shortcuts.
- Click **?** in the red Edit toolbar for advice on cutting a play.
- Click **?** on the Casting page for background on doubling.
