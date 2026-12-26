# The videos

The scripts that film the twelve videos about the app. Each one drives the real app in a browser, draws a cursor and captions on it, and joins the pictures into a video. When the app changes, film the scenes that show the change again.

## Filming

You need `ffmpeg` and Playwright. Video 2 also needs `pandoc`, video 5 LibreOffice (`soffice`) and Poppler (`pdftoppm`), and video 10 LibreOffice, Poppler and `unzip`.

```bash
git submodule update --init                                           # the plays, once
npm install --no-save playwright && npx playwright install chromium   # once, and again after every npm install
npm run build && AUTH_DISABLED=true npm start                         # in another window

node scripts/videos/03-cut-and-rewrite/film.mjs                       # the whole video
node scripts/videos/03-cut-and-rewrite/film.mjs words                 # only this scene, then join
node scripts/videos/03-cut-and-rewrite/film.mjs join                  # only join
```

**Film a video as a whole first.** The scenes it is joined from are not in the repository, so after a fresh clone a single scene has nothing to be joined with. A video takes two to five minutes.

Everything goes to `scripts/videos/out`, which git ignores:

| File | What it is |
|---|---|
| `ShakesScriptScissors 3 of 12 – Cut and rewrite.mp4` | The video |
| The same name with `.srt` | Its captions, with their times |
| `03-cut-and-rewrite/sheet.png` | One picture every 2.5 seconds, to look the video over |
| `03-cut-and-rewrite/failed-words.png` | What stood on the screen when the scene `words` failed |

Three settings go in front of the command: `APP=http://…` for an app at another address than `http://localhost:3000`, `TOGETHER=1` to record one scene at a time instead of two, and `FINAL=1` for the best quality when joining.

**Look at the result.** A scene can run to its end and still show the wrong thing, for example a caption with a number that is no longer true. Look at `sheet.png`, and at single pictures: `ffmpeg -ss 12.4 -i video.mp4 -frames:v 1 x.png`.

The titles and descriptions for YouTube are in [youtube.md](youtube.md).

## Changing a scene

A scene is a function in `film.mjs`. Its order there is its order in the video.

```js
import { film } from "../kit.mjs";
await film({ dir: import.meta.dirname, number: 3, title: "Cut and rewrite", subtitle: "…", next: "Who speaks, who enters", scenes: {
  async words(t) {
    await t.open("start.sss.json");            // not filmed
    await t.at("wherefore art thou", 260);     // scroll there, not filmed
    t.place(900, 500);                         // where the cursor starts
    t.say("Cut a single word");                // the caption from now on
    await t.hold(1);
    await t.click(t.button("✎ Edit"));
    const w = await t.words("wherefore");
    await t.zoom(await t.speech("wherefore art thou"), 640);
    await t.drag(w.start, w.end, 0.8);
    await t.hold(1.2);
    await t.zoom(null);
  },
} });
```

- **What is filmed**: only `hold`, `move`, `click`, `drag`, `type`, `key`, `scroll`, `zoom`, `glide` and `frame`. Everything done through `t.page` (plain Playwright) happens between two pictures. The functions are explained in [kit.mjs](kit.mjs).
- **Every scene is a new browser** with nothing stored in it. So it begins with a project file, which stands beside `film.mjs`. Many scenes save the project at their end, under the name of the file that the next scene opens: `t.save(await t.project(), "2.sss.json")`. That copy goes to `out/`. When you change what a scene does to the project, copy it beside `film.mjs`, and film the next scenes again. In video 11, a file `2.view.json` with the tool and the place on the page belongs to each `2.sss.json`.
- **A scene that shows what another one made**, such as an exported file, is named in `after`: `after: { b_file: "a_html" }`. It waits for that one, and is filmed again whenever that one is.
- **Places are taken when you ask for them.** After the page has moved, ask again.
- **Lists** (`<select>`) cannot be filmed open. Click the list, use `selectOption`, and hold so that the new value is seen.
- **Show the real thing**: open the exported file itself, never an imitation of it.
- **Captions** have at most about 52 characters.
- The people in the project files are invented. Keep it so: this folder is public.
