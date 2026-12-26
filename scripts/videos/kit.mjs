// What all the videos have in common: the camera, the cursor, the captions, the cards at both ends. See README.md.
// Every frame is a screenshot, so a video does not depend on the speed of the computer.
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
const { chromium } = createRequire(import.meta.url)("playwright");
const run = promisify(execFile);
export const APP = process.env.APP ?? "http://localhost:3000";
const FPS = 30,
  W = 1280,
  H = 720,
  FADE = 0.35,
  SERIES = "ShakesScriptScissors",
  VIDEOS = 12;
/** Where the frames, the scenes and the finished videos go. Git ignores it. */
const OUT = join(import.meta.dirname, "out");
/** The folder in out/ of the video whose film.mjs stands in `dir` */
export const outOf = (dir) => {
  const folder = join(OUT, basename(dir));
  mkdirSync(folder, { recursive: true });
  return folder;
};
/** The captions of a scene, each with the seconds from and to which it is seen */
function captionsOf(shots) {
  const captions = [];
  let at = 0;
  for (const [, frames, text] of shots) {
    const to = at + frames / FPS,
      last = captions.at(-1);
    if (last?.text === text) last.to = to;
    else captions.push({ from: at, to, text });
    at = to;
  }
  return captions.filter((c) => c.text);
}
/** 83.5 → "00:01:23,500", as subtitle files have it */
const timecode = (seconds) => new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23).replace(".", ",");
/** Makes a PDF of a Word document, in `folder` */
export const wordToPdf = (document, folder) =>
  execFileSync(
    "soffice",
    ["--headless", `-env:UserInstallation=file://${folder}/.office`, "--convert-to", "pdf", "--outdir", folder, document],
    { stdio: "ignore" },
  );

export const card = (inner) =>
  `<!DOCTYPE html><meta charset="utf-8"><body style="margin:0;height:100vh;display:grid;place-content:center;text-align:center;background:#fafaf9;color:#1c1917;font-family:'Source Serif 4',Georgia,serif">${inner}</body>`;
const titleCard = (n, title, subtitle) =>
  card(
    `<div style="font:600 21px system-ui;color:#a8a29e;letter-spacing:.5px;margin-bottom:20px">✂️ &nbsp;${SERIES} &nbsp;·&nbsp; ${n}</div><h1 style="font-size:64px;margin:0;letter-spacing:-.5px">${title}</h1><p style="font:500 27px system-ui;color:#78716c;margin:22px 0 0">${subtitle}</p>`,
  );
const endCard = (next) =>
  card(
    `<div style="font-size:50px;margin-bottom:14px">✂️</div><h1 style="font-size:52px;margin:0">${SERIES}</h1>${next ? `<p style="font:500 25px system-ui;color:#78716c;margin:22px 0 0">Next: ${next}</p>` : ""}`,
  );

function studio(context, page, folder, dir, out) {
  const shots = [];
  let cdp,
    caption = "",
    mouse = { x: 640, y: 600 },
    arrow = true,
    pressed = false,
    ring = null,
    cam = { x: 0, y: 0, w: W };
  const t = {
    page,
    shots,
    /** A file that stands beside film.mjs, or else one that a scene has made */
    path: (file) => (existsSync(join(dir, file)) ? join(dir, file) : join(out, file)),
    /** Where a scene puts a file it makes */
    made: (file) => join(out, file),
    /** The text at the bottom from now on ("" = none). Keep it under about 52 characters. */
    say(text) {
      caption = text;
    },
    /** Show or hide the cursor */
    pointer(on) {
      arrow = on;
    },
    /** Where the cursor stands, without showing how it gets there */
    place(x, y) {
      mouse = { x, y };
    },
    /** Film one picture, and show it for so many thirtieths of a second. All that is filmed goes through here. */
    async frame(frames = 1) {
      const y = await page.evaluate(
        ({ caption, mouse, pressed, arrow, ring, cam, W, H }) => {
          let layer = document.getElementById("film");
          if (!layer) {
            layer = document.createElement("div");
            layer.id = "film";
            layer.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px;z-index:2147483647;pointer-events:none;transform-origin:0 0;font-family:system-ui,sans-serif`;
            layer.innerHTML = `<div style="position:absolute;box-sizing:border-box;border:4px solid #f59e0b;border-radius:10px;box-shadow:0 0 0 3px #fff9"></div>
            <div style="position:absolute;left:50%;bottom:28px;transform:translateX(-50%);background:#1c1917;color:#fff;font-size:24px;font-weight:600;line-height:1.25;padding:12px 26px;border-radius:12px;white-space:nowrap;box-shadow:0 6px 24px #0004"></div>
            <i style="position:absolute;width:38px;height:38px;margin:-19px;border-radius:50%;background:#dc262655"></i>
            <svg width="26" height="32" viewBox="0 0 16 20" style="position:absolute"><path d="M1 1v15l4-4 3 7 3-1-3-7h6z" fill="#111" stroke="#fff" stroke-width="1.3"/></svg>`;
          }
          // A modal dialog hides what is outside it: stand in the topmost one
          const open = [...document.querySelectorAll("dialog[open]")].at(-1);
          const home = open ?? document.documentElement;
          if (layer.parentNode !== home) home.append(layer);
          const k = cam.w / W,
            at = (p) => ({ left: `${(p.x - cam.x) / k}px`, top: `${(p.y - cam.y) / k}px` });
          layer.style.transform = "none";
          const base = layer.getBoundingClientRect(); // a dialog with a transform moves what is fixed in it
          layer.style.transform = `translate(${cam.x - base.left}px,${cam.y - base.top}px) scale(${k})`;
          const [box, text, dot, hand] = layer.children;
          text.textContent = caption;
          text.style.display = caption ? "" : "none";
          for (const part of [dot, hand]) Object.assign(part.style, at(mouse), { display: arrow ? "" : "none" });
          if (!pressed) dot.style.display = "none";
          box.style.display = ring ? "" : "none";
          if (ring)
            Object.assign(box.style, at({ x: ring.x - 6 * k, y: ring.y - 6 * k }), {
              width: `${ring.width / k + 12}px`,
              height: `${ring.height / k + 12}px`,
            });
          return scrollY;
        },
        { caption, mouse, pressed, arrow, ring, cam, W, H },
      );
      cdp ??= await context.newCDPSession(page);
      const name = `${String(shots.length).padStart(5, "0")}.jpg`;
      const { data } = await cdp.send("Page.captureScreenshot", {
        format: "jpeg",
        quality: 95,
        captureBeyondViewport: false,
        clip: { x: cam.x, y: cam.y + y, width: cam.w, height: (cam.w * H) / W, scale: 1920 / cam.w },
      });
      writeFileSync(join(folder, name), Buffer.from(data, "base64"));
      shots.push([name, frames, caption]);
    },
    /** Stand still. One picture, however long it is. */
    async hold(seconds) {
      await t.frame(Math.max(1, Math.round(seconds * FPS)));
    },
    /** The middle of a locator, a {x,y}, or a box, on the screen */
    async spot(target) {
      if ("x" in target && !("width" in target)) return target;
      const b = "width" in target ? target : await target.boundingBox();
      if (!b) throw new Error("not on the screen: " + target);
      return { x: b.x + Math.min(b.width / 2, 160), y: b.y + b.height / 2 };
    },
    /** Film a movement of your own: step(e) is called for each picture, with e going from 0 to 1, slowly at both ends */
    async glide(seconds, step) {
      const n = Math.max(1, Math.round(seconds * FPS));
      for (let i = 1; i <= n; i++) {
        const u = i / n;
        await step(u * u * (3 - 2 * u));
        await t.frame();
      }
    },
    /** Move the cursor to a locator, a {x,y} or a box */
    async move(target, seconds = 0.6) {
      const to = await t.spot(target),
        from = { ...mouse };
      await t.glide(seconds, async (e) => {
        mouse = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
        await page.mouse.move(mouse.x, mouse.y);
      });
    },
    /** Move there and click. `wait`: milliseconds until the page has followed, not filmed. */
    async click(target, seconds = 0.6, wait = 250) {
      await t.move(target, seconds);
      pressed = true;
      await t.frame(5);
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForTimeout(wait);
      await t.frame(4);
      pressed = false;
    },
    /** Press, move and let go: cutting text, moving scenes */
    async drag(from, to, seconds = 1.3, wait = 300) {
      await t.move(from);
      pressed = true;
      await page.mouse.down();
      await t.move(to, seconds);
      await page.mouse.up();
      pressed = false;
      await page.waitForTimeout(wait);
      await t.frame();
    },
    /** Type into what has the focus, letter by letter */
    async type(text, perLetter = 2) {
      for (const letter of text) {
        await page.keyboard.type(letter);
        await t.frame(perLetter);
      }
    },
    /** Press a key or several, such as "Enter" or "ControlOrMeta+a", which is right on every computer */
    async key(name, wait = 200) {
      await page.keyboard.press(name);
      await page.waitForTimeout(wait);
      await t.frame(3);
    },
    /** Scroll the page down, or up with a negative number */
    async scroll(pixels, seconds = 1.2) {
      let done = 0;
      await t.glide(seconds, async (e) => {
        const at = Math.round(pixels * e);
        await page.evaluate((d) => scrollBy({ top: d, behavior: "instant" }), at - done);
        done = at;
      });
    },
    /**
     * Move the camera to a locator or box; null shows the whole screen again. `width`: how many of the 1280 pixels
     * the picture shows (420 is very close, 640 is twice as large, 900 a little closer). Without it, the target fits.
     * What is wider than the picture is shown from its left edge.
     */
    async zoom(target, width = 0, seconds = 0.7) {
      let to = { x: 0, y: 0, w: W };
      if (target) {
        const b = "width" in target ? target : await target.boundingBox();
        const w = Math.min(W, Math.max(420, width || Math.max(b.width / 0.75, ((b.height / 0.62) * W) / H))),
          h = (w * H) / W;
        const clamp = (v, max) => Math.min(Math.max(v, 0), max);
        // A little above the middle, so that the caption does not cover it
        to = {
          w,
          x: clamp(b.width > w * 0.9 ? b.x - 0.04 * w : b.x + b.width / 2 - w / 2, W - w),
          y: clamp(b.y + b.height / 2 - h * 0.42, H - h),
        };
      }
      const from = { ...cam };
      if (seconds === 0) {
        cam = to;
        return;
      }
      await t.glide(seconds, async (e) => {
        cam = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e };
      });
    },
    /** An amber frame around something, until ring(null) */
    async ring(target) {
      ring = target ? ("width" in target ? target : await target.boundingBox()) : null;
    },
    /** A button by its name, or the second (1) or third (2) of that name */
    button: (name, index = 0) => page.getByRole("button", { name }).nth(index),
    /** Scroll (not filmed) so that the first element with this text stands `y` pixels below the top */
    async at(text, y = 260, selector = "[data-unit-id]") {
      await page.evaluate(
        ([text, y, selector]) => {
          const e = [...document.querySelectorAll(selector)].find((x) => x.textContent.includes(text));
          if (!e) throw new Error("no element with: " + text);
          scrollBy({ top: e.getBoundingClientRect().top - y, behavior: "instant" });
        },
        [text, y, selector],
      );
      await page.waitForTimeout(500);
    },
    /** Where words stand in the script: { start, end, x, y, width, height }. `words` must be within one line; `nth` for repeated lines */
    async words(words, nth = 0) {
      const box = await page.evaluate(
        ([words, nth]) => {
          const line = [...document.querySelectorAll("[data-line-id] [data-line-text]")].filter((x) =>
            x.textContent.includes(words),
          )[nth];
          if (!line) return null;
          const from = line.textContent.indexOf(words),
            range = document.createRange();
          let seen = 0,
            begun = false;
          const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n; n = walk.nextNode()) {
            if (!begun && from < seen + n.length) {
              range.setStart(n, from - seen);
              begun = true;
            }
            if (begun && from + words.length <= seen + n.length) {
              range.setEnd(n, from + words.length - seen);
              break;
            }
            seen += n.length;
          }
          const b = range.getBoundingClientRect();
          return { x: b.left, y: b.top, width: b.width, height: b.height };
        },
        [words, nth],
      );
      if (!box) throw new Error("no line with: " + words);
      const y = box.y + box.height / 2;
      return { ...box, start: { x: box.x + 1, y }, end: { x: box.x + box.width - 1, y } };
    },
    /** A speech or direction, found by its text once. It stays found when the text changes. */
    async speech(text, nth = 0) {
      const id = await page.evaluate(
        ([text, nth]) =>
          [...document.querySelectorAll("[data-unit-id]")].filter((x) => x.textContent.includes(text))[nth]?.dataset.unitId,
        [text, nth],
      );
      if (!id) throw new Error("no speech with: " + text);
      return page.locator(`[data-unit-id="${id}"]`).first();
    },
    /** Open a project file made beforehand and go to a page: "" script, "/dashboard", "/casting", "/export". Not filmed. */
    async open(file, path = "") {
      await page.goto(APP);
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        page
          .getByRole("button", { name: /Open Project/ })
          .first()
          .click(),
      ]);
      await chooser.setFiles(t.path(file));
      await page.waitForURL(/\/projects\//);
      const id = /projects\/([^/?#]+)/.exec(page.url())[1];
      await page.goto(`${APP}/projects/${id}${path}`);
      if (path === "") await page.waitForSelector("[data-line-id]");
      await page.waitForTimeout(900);
      return id;
    },
    /** Create a project the way a person does. Not filmed. */
    async create(title) {
      await page.goto(APP);
      await page.getByRole("button", { name: title }).first().click();
      await page.getByRole("button", { name: "Create" }).click();
      await page.waitForSelector("[data-line-id]");
      await page.waitForTimeout(500);
    },
    /** The project as the app has stored it. */
    async project() {
      return page.evaluate(() => {
        const id = location.pathname.split("/")[2];
        return JSON.parse(localStorage.getItem("sss_project_" + id));
      });
    },
    /** Saves it in out/. Give it the name of the file that the next scene opens: when it changes, copy it beside film.mjs. */
    save(project, file) {
      writeFileSync(t.made(file), JSON.stringify(project));
    },
  };
  return t;
}

/**
 * film({ dir, number, title, subtitle, next, scenes: { name: async (t) => {…} } })
 * after: { scene: "the scene whose files it shows" }. It waits for that one, which has to stand above it, and is filmed again with it.
 * cards: { title, end, seconds } instead of the usual ones.
 * Command line: names of scenes (or their beginnings) to record only those, nothing for all, "join" to join only.
 */
export async function film({ dir, number, title, subtitle, next, scenes, after = {}, cards = {} }) {
  const root = outOf(dir),
    only = process.argv.slice(2),
    names = ["title", ...Object.keys(scenes), "end"];
  const { title: first = titleCard(number, title, subtitle), end: last = endCard(next) } = cards;
  const all = {
    title: async (t) => {
      t.pointer(false);
      await t.page.setContent(first);
      await t.hold(cards.seconds ?? 2.6);
    },
    ...scenes,
    end: async (t) => {
      t.pointer(false);
      await t.page.setContent(last);
      await t.hold(cards.seconds ?? 2.4);
    },
  };
  const unknown = only.filter((o) => o !== "join" && !names.some((n) => n.startsWith(o)));
  if (unknown.length) throw new Error(`no scene ${unknown.join(", ")}. There are: ${names.join(", ")}`);
  const asked = (name) => only.length === 0 || only.some((o) => name?.startsWith(o)),
    queue = names.filter((n) => asked(n) || asked(after[n])),
    together = Number(process.env.TOGETHER ?? 2);
  let failed = 0;
  /** For each scene of this run a promise: did it work? */
  const recorded = Object.fromEntries(
    queue.map((name) => {
      let done;
      const promise = new Promise((resolve) => {
        done = resolve;
      });
      return [name, { promise, done }];
    }),
  );
  if (only[0] !== "join") {
    const browser = await chromium.launch();
    await Promise.all(
      Array.from({ length: together }, async () => {
        for (let name = queue.shift(); name; name = queue.shift()) {
          const folder = join(root, "frames-" + name);
          // What an earlier run left must not get into the video when the scene fails now
          for (const old of [
            folder,
            ...["mp4", "json"].map((x) => join(root, `scene-${name}.${x}`)),
            join(root, `failed-${name}.png`),
          ])
            rmSync(old, { recursive: true, force: true });
          if ((await recorded[after[name]]?.promise) === false) {
            failed++;
            console.log(`${name}: not filmed, because ${after[name]} failed`);
            recorded[name].done(false);
            continue;
          }
          mkdirSync(folder);
          const context = await browser.newContext({
            viewport: { width: W, height: H },
            colorScheme: "light",
            acceptDownloads: true,
          });
          // The pop-up in the corner would cover the counts
          await context.addInitScript(() =>
            addEventListener("DOMContentLoaded", () => {
              const s = document.createElement("style");
              s.textContent = ".animate-shakespeare-in{display:none!important}";
              document.head?.append(s);
            }),
          );
          const page = await context.newPage();
          page.setDefaultTimeout(15000);
          // A scene may wait for a download before it clicks. When the click fails, that must end the scene and not the whole run.
          const waitFor = page.waitForEvent.bind(page);
          page.waitForEvent = (...what) => {
            const event = waitFor(...what);
            event.catch(() => {});
            return event;
          };
          let good = false;
          const t = studio(context, page, folder, dir, root);
          try {
            await all[name](t);
            const { shots } = t,
              frames = shots.reduce((a, [, k]) => a + k, 0);
            writeFileSync(
              join(folder, "list.txt"),
              // Without the frame rate, ffmpeg counts pictures in 25ths of a second, and drops some of a movement
              [...shots, [shots.at(-1)[0], 1]]
                .map(([n, k]) => `file '${n}'\noption framerate ${FPS}\nduration ${(k / FPS).toFixed(5)}\n`)
                .join(""),
            );
            writeFileSync(join(root, `scene-${name}.json`), JSON.stringify(captionsOf(shots)));
            await run("ffmpeg", [
              "-y",
              "-loglevel",
              "error",
              "-f",
              "concat",
              "-safe",
              "0",
              "-i",
              join(folder, "list.txt"),
              "-vf",
              `fps=${FPS},scale=1920:1080:out_color_matrix=bt709:out_range=tv,format=yuv420p`,
              "-frames:v",
              String(frames),
              "-c:v",
              "libx264",
              "-crf",
              "12",
              "-preset",
              "veryfast",
              join(root, `scene-${name}.mp4`),
            ]);
            console.log(`${name}: ${(frames / FPS).toFixed(1)} s, ${shots.length} pictures`);
            rmSync(folder, { recursive: true });
            good = true;
          } catch (e) {
            failed++;
            console.log(`${name}: FAILED ${e.message.slice(0, 600)}`);
            await page.screenshot({ path: join(root, `failed-${name}.png`) }).catch(() => {});
          }
          await context.close();
          recorded[name].done(good);
        }
      }),
    );
    await browser.close();
  }
  const missing = names.filter((n) => ["mp4", "json"].some((x) => !existsSync(join(root, `scene-${n}.${x}`))));
  if (failed || missing.length) {
    console.log("not joined, because these scenes are missing: " + missing.join(", "));
    process.exitCode = failed ? 1 : 0;
    return;
  }
  const files = names.map((n) => join(root, `scene-${n}.mp4`)),
    length = async (f) =>
      Number((await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f])).stdout);
  const lengths = await Promise.all(files.map(length)),
    graph = [],
    begins = [0];
  let from = "0:v",
    at = lengths[0];
  for (let i = 1; i < files.length; i++) {
    at -= FADE;
    begins.push(at);
    graph.push(`[${from}][${i}:v]xfade=transition=fade:duration=${FADE}:offset=${at.toFixed(3)}[v${i}]`);
    from = `v${i}`;
    at += lengths[i];
  }
  const out = join(OUT, `${SERIES} ${number} of ${VIDEOS} – ${title}.mp4`);
  await run("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    ...files.flatMap((f) => ["-i", f]),
    "-filter_complex",
    graph.join(";"),
    "-map",
    `[${from}]`,
    "-c:v",
    "libx264",
    "-crf",
    "20",
    "-preset",
    process.env.FINAL ? "medium" : "veryfast",
    "-pix_fmt",
    "yuv420p",
    "-colorspace",
    "bt709",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-movflags",
    "+faststart",
    out,
  ]);
  // The captions as a subtitle file, for whoever wants to read, translate or search them
  const captions = names.flatMap((n, i) =>
    JSON.parse(readFileSync(join(root, `scene-${n}.json`), "utf8")).map((c) => ({
      from: c.from + begins[i],
      to: c.to + begins[i],
      text: c.text,
    })),
  );
  writeFileSync(
    out.replace(/mp4$/, "srt"),
    captions
      // While one scene fades into the next, both captions are in the picture: here the new one takes over at once
      .map((c, i) => ({ ...c, to: Math.min(c.to, captions[i + 1]?.from ?? c.to) }))
      .map((c, i) => `${i + 1}\n${timecode(c.from)} --> ${timecode(c.to)}\n${c.text}\n`)
      .join("\n"),
  );
  // One picture every 2.5 seconds, to look the whole video over
  await run("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-i",
    out,
    "-vf",
    `fps=0.4,scale=640:-1,tile=5x${Math.ceil((at * 0.4 + 1) / 5)}:padding=4`,
    "-frames:v",
    "1",
    join(root, "sheet.png"),
  ]);
  console.log(`${out}: ${at.toFixed(1)} s`);
}
