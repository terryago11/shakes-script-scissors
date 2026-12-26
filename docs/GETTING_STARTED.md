# Getting Started with ShakesScriptScissors

ShakesScriptScissors is a tool for directors and dramaturgs to cut Shakespeare scripts for production. This page takes you from an empty app to your first cut and your first cue script.

> **Haven't installed the app yet?** The easiest option is to [download the desktop app installer](https://github.com/terryago11/shakes-script-scissors/releases/latest) — no terminal required. For browser / self-hosted use, see the [Setup Guide](SETUP.md).

---

## What you can do

- Open any of 38 Shakespeare plays
- Cut anything from one word to whole scenes, with every cut still visible and easy to bring back
- See line counts and the running time change as you cut
- Keep several versions of the script, such as "First pass", "Matinee" and "Touring"
- Cast the play with actors who double, and be warned of clashes and quick changes
- Give each actor a cue script, or a page to learn lines with
- Send your version to others as a web page or a Word document

---

## Opening a play

<img src="images/home.webp" width="800" alt="The home page: the button Open Project, a search box and the list of plays" />

1. Open **ShakesScriptScissors**. (If you run it from source, go to `http://localhost:3000`.)
2. Under **Start a new project — choose a play**, click a play. To find one quickly, type in **Search plays…**.
3. Give your project a name, such as "Summer Macbeth", and click **Create project**.

The script opens. Your project has one version of it, called "Draft 1", with nothing cut yet.

---

## Making your first cut

1. Click **✎ Edit** at the top right. On a small screen it is in the **☰** menu there. The bar turns red, and the **✂ Cut** tool is ready.
2. Drag across some text and let go. It turns red and is struck through: it is cut. You can cut one word, or drag across several speeches.
3. To cut a whole speech, point at it and click **✂ cut** beside the speaker's name.
4. To bring something back, choose **↺ Restore** in the red bar and click **↩ restore** beside the speaker's name. For your last step only, **⟲ Undo** is quicker.
5. Click **✕ Done** when you have finished.

<img src="images/cutting.webp" width="800" alt="The Script page in edit mode: the red bar with all the tools, cut speeches struck through, and the button ✂ cut beside the speech under the mouse" />

To read your version without the cut text, open the **Script** menu and choose **Clean**. **Standard** in the same menu shows the cuts again.

**?** in the red bar explains the tool you are using. With **✂ Cut** chosen, it also has advice on how to cut a play.

---

## Understanding line counts

The panel on the right shows what is left. On a small screen, tap **≡ Info** below the bar, at the right, to open it.

- **Lines** — lines left, and lines in the full text, for the play and for each character
- **Words** — the same in words
- **Time** — how long the show runs, and how long each character is on stage

Red means less than in the full text, and green means more.

<img src="images/panel.webp" width="288" alt="The panel with Time chosen: a running time of 2h 3m with the interval, and the time each actor is on stage" />

The running time depends on how fast your company speaks. You set that under **Words per minute** in **⚙** Settings.

---

## Saving your work

The app saves every change by itself, but **only on this computer and in this browser**. You lose it if you clear your browser's data, close a private window, or change to another computer.

So keep a file as well:

1. Click **⚙** at the right of the bar.
2. Click **Save Project (.sss.json)**.

Do this at the end of each session.

To open the file again, on this computer or another, go to the home page (click the scissors) and click **↑ Open Project**. If the project is already in the app and the two are different, you can keep both, or replace the one in the app with the file.

---

## Managing cuts

A project can hold several versions of the script. Each is a **draft**.

1. Click **⚙** and look under **Draft**.
2. Click **+ New** to start another, from the full text or as a copy of one you have.
3. Pick a draft from the list to change to it. **Rename** and **Delete** are beside the list.

Each draft has its own cuts, order of scenes and pauses. The cast is shared by all drafts. You can keep more than one cast too: see [Auditions](USER_GUIDE.md#auditions--comparing-cast-options).

---

## Exporting

Click **⚙** and, under **Export**, choose:

- **HTML** — one file that opens in any browser, without the app. Readers can change between **Clean**, **Standard** and **Side by side**.
- **Word** — a Word document, with your cuts hidden or struck through.

---

## Assigning your first actor

1. Click **Casting** in the bar.
2. Type a name in the **Actor name…** box, such as "Jane Smith", and click **Add Actor**.
3. Find a character's card further down the page. Open the list that says **Unassigned** and pick Jane.

<img src="images/casting.webp" width="800" alt="The Casting page: a card for each character with lines, words, time on stage, the actor who plays the part, and what else that actor could play" />

Add the rest of your company in the same way. If one actor has to be two people on stage at the same time, the page says so under **Doubling Conflicts**.

Want to know how few actors you need? Click **Suggest**.

---

## Generating a cue script

A cue script has one actor's lines, each with the last few words of the speech before it: the cue they listen for.

1. Click **Cue Scripts** in the bar.
2. Choose the actor from the list. Their script appears below.
3. Click **Print / Save PDF**, or **Download All as ZIP** to get a PDF for every actor.

<img src="images/cue-script.webp" width="800" alt="The Cue Scripts page with the script of one actor, who plays Lady Macbeth and Lady Macduff" />

**Export Line Buddy** gives you a page for learning lines: it shows the cues and hides the lines. The actor says a line, reveals it to check, and goes on to the next.

---

## Next steps

- The [User Guide](USER_GUIDE.md) covers everything else: stage directions, intervals, rehearsal plans, importing cuts from Word, and more.
- The [Features Reference](FEATURES.md) is a short list of what the app can do, with all keyboard shortcuts.
