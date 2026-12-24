import type { CueScript, CueEntry } from "@/types/cut";
import { cueLines, directionMark } from "./cueLines";
import { escHtml, scriptJson } from "./HtmlExporter";

/** Goes after the actor's name in a file name */
export const LINE_BUDDY_SUFFIX = "_line_buddy.html";

interface SceneBlock {
  title: string;
  items: CueEntry[];
}

/** The entries scene by scene, in their order. Scenes in which the actor has no lines are left out. */
function buildScenes(entries: CueEntry[]): SceneBlock[] {
  const scenes = new Map<string, SceneBlock>();
  for (const entry of entries) {
    const { sceneId, sceneTitle, actTitle } = entry;
    if (!scenes.has(sceneId)) scenes.set(sceneId, { title: `${actTitle} · ${sceneTitle}`, items: [] });
    scenes.get(sceneId)!.items.push(entry);
  }
  return [...scenes.values()].filter((s) => s.items.some((i) => i.type === "lines"));
}

export function exportLineBuddy(cueScript: CueScript): string {
  const sceneData = scriptJson(
    buildScenes(cueScript.entries).map((s) => ({
      title: s.title,
      items: s.items.map((e) => ({
        type: e.type,
        text: e.text,
        characterName: e.characterName,
        cueSpeaker: e.cueSpeakerName,
        lines: e.type === "lines" ? cueLines(e) : undefined,
        mark: e.type === "stage" ? directionMark(e) : undefined,
        isDance: e.isDance,
      })),
    }))
  );

  const title = escHtml(`${cueScript.actorName} — Line Buddy`);
  const subtitle = escHtml(`${cueScript.playTitle} · ${cueScript.cutName}`);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<title>${title}</title>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --amber: #b45309;
    --on-amber: #fff;
    --amber-light: #fef3c7;
    --stone: #6b6560;
    --stone-light: #f5f5f4;
    --card-bg: #fff;
    --text: #1c1917;
    --muted: #6b6560;
    --border: #e7e5e4;
    --reveal-bg: #fffbeb;
    --song: #7c3aed;
    --dance: #0e7490;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --amber: #fbbf24;
      --on-amber: #1c1917;
      --amber-light: #451a03;
      --card-bg: #1c1917;
      --text: #f5f5f4;
      --muted: #a8a29e;
      --border: #44403c;
      --stone-light: #292524;
      --reveal-bg: #1c1400;
      --song: #a78bfa;
      --dance: #22d3ee;
    }
  }
  html { height: 100%; }
  body {
    font-family: Georgia, serif;
    background: var(--stone-light);
    color: var(--text);
    min-height: 100%;
    padding: 0;
  }

  /* ── Sticky header ──────────────────────────────────────────── */
  header {
    width: 100%;
    background: var(--card-bg);
    border-bottom: 1px solid var(--border);
    padding: 8px 16px;
    position: sticky;
    top: 0;
    z-index: 10;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .header-top {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .header-title { font-size: 14px; font-weight: bold; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .header-sub { font-size: 11px; color: var(--muted); font-style: italic; white-space: nowrap; }
  .header-nav {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: nowrap;
  }
  .scene-select {
    flex: 1;
    min-width: 0;
    font-size: 12px;
    padding: 3px 6px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--stone-light);
    color: var(--text);
    font-family: inherit;
    cursor: pointer;
  }
  .btn-nav {
    min-height: 32px;
    padding: 4px 10px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--card-bg);
    color: var(--text);
    font-size: 13px;
    cursor: pointer;
    font-family: inherit;
    transition: background .15s;
    white-space: nowrap;
    flex-shrink: 0;
  }
  .btn-nav:hover { background: var(--stone-light); }
  .btn-nav:disabled { opacity: .35; cursor: default; }

  /* ── Scene content ──────────────────────────────────────────── */
  main {
    max-width: 640px;
    margin: 0 auto;
    padding: 16px;
  }

  .scene-header {
    font-size: 11px;
    font-style: normal;
    text-transform: uppercase;
    letter-spacing: .08em;
    color: var(--muted);
    margin-bottom: 12px;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--border);
  }

  .progress-label {
    font-size: 11px;
    color: var(--muted);
    margin-bottom: 10px;
    text-align: right;
  }

  /* ── Entry blocks ───────────────────────────────────────────── */
  .entry { margin-bottom: 10px; }

  /* Cue */
  .cue-zone {
    border-left: 3px solid var(--amber);
    padding: 6px 10px;
    font-style: italic;
    color: var(--muted);
  }
  .cue-speaker {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: .07em;
    color: var(--amber);
    display: block;
    margin-bottom: 2px;
    font-style: normal;
  }
  .cue-text { font-size: 15px; }

  /* Lines — hidden until revealed */
  .lines-block {
    background: var(--reveal-bg);
    border-radius: 8px;
    padding: 12px 14px;
  }
  .lines-block.hidden { visibility: hidden; }
  .speech-name {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: .07em;
    color: var(--amber);
    margin-bottom: 4px;
  }
  .speech-text {
    font-size: 16px;
    line-height: 1.6;
    white-space: pre-wrap;
  }
  .song-text { color: var(--song); font-style: italic; }

  /* Stage direction */
  .stage-dir {
    font-size: 13px;
    font-style: italic;
    color: var(--muted);
    padding-left: 10px;
  }

  /* ── Bottom reveal button ───────────────────────────────────── */
  .reveal-bar {
    position: sticky;
    bottom: 0;
    background: var(--card-bg);
    border-top: 1px solid var(--border);
    padding: 10px 16px;
    display: flex;
    justify-content: center;
    gap: 10px;
    z-index: 8;
  }
  button.btn-primary {
    min-height: 44px;
    padding: 8px 28px;
    border-radius: 8px;
    border: none;
    background: var(--amber);
    color: var(--on-amber);
    font-size: 15px;
    font-weight: bold;
    cursor: pointer;
    font-family: inherit;
    transition: opacity .15s;
    -webkit-tap-highlight-color: transparent;
  }
  button.btn-primary:hover { opacity: .9; }
  button.btn-primary:active { opacity: .75; }
  button.btn-secondary {
    min-height: 44px;
    padding: 8px 20px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--card-bg);
    color: var(--text);
    font-size: 14px;
    cursor: pointer;
    font-family: inherit;
    transition: background .15s;
    -webkit-tap-highlight-color: transparent;
  }
  button.btn-secondary:hover { background: var(--stone-light); }

  .empty {
    text-align: center;
    color: var(--muted);
    font-style: italic;
    padding: 60px 20px;
  }

  @media (max-width: 400px) {
    main { padding: 10px; }
    .speech-text { font-size: 15px; }
  }
</style>
</head>
<body>

<header>
  <div class="header-top">
    <div class="header-title">${title}</div>
    <span class="header-sub">${subtitle}</span>
  </div>
  <div class="header-nav">
    <button class="btn-nav" id="btnPrev" onclick="prevScene()" title="Previous scene ([)" disabled>&#8592;</button>
    <select class="scene-select" id="sceneJump" onchange="jumpScene(Number(this.value))" title="Jump to scene (g)"></select>
    <button class="btn-nav" id="btnNext" onclick="nextScene()" title="Next scene (])" disabled>&#8594;</button>
  </div>
</header>

<main id="app">
  <div class="empty">Loading&#8230;</div>
</main>

<div class="reveal-bar" id="revealBar">
  <button class="btn-primary" id="btnReveal" onclick="advance()">Reveal &#9660;</button>
</div>

<script>
const ALL_SCENES = ${sceneData};

let sceneIdx = 0;
let revealIdx = -1; // the last of the actor's speeches in this scene that is revealed (-1 = none)

// How many speeches the actor has in a scene: at least one, because other scenes are left out
function speechCount(scene) {
  return scene.items.filter(function(item) { return item.type === 'lines'; }).length;
}

function updateNavButtons() {
  var s = ALL_SCENES;
  document.getElementById('btnPrev').disabled = sceneIdx === 0;
  document.getElementById('btnNext').disabled = sceneIdx === s.length - 1;
}

function buildSceneSelect() {
  var sel = document.getElementById('sceneJump');
  sel.innerHTML = '';
  ALL_SCENES.forEach(function(s, i) {
    var opt = document.createElement('option');
    opt.value = i;
    opt.textContent = s.title;
    sel.appendChild(opt);
  });
  sel.value = sceneIdx;
}

function render() {
  if (ALL_SCENES.length === 0) {
    document.getElementById('app').innerHTML = '<div class="empty">No lines found for this actor.</div>';
    document.getElementById('revealBar').style.display = 'none';
    return;
  }

  var scene = ALL_SCENES[sceneIdx];
  var count = speechCount(scene);

  // Build item HTML
  var itemsHtml = '';
  var lineItemCounter = 0;
  for (var i = 0; i < scene.items.length; i++) {
    var item = scene.items[i];
    if (item.type === 'cue') {
      var spk = '<span class="cue-speaker">' + esc(item.cueSpeaker) + '</span>';
      var txt = '<span class="cue-text">…' + esc(item.text) + '</span>';
      itemsHtml += '<div class="entry"><div class="cue-zone">' + spk + txt + '</div></div>';
    } else if (item.type === 'lines') {
      var revealed = lineItemCounter <= revealIdx;
      var hiddenClass = revealed ? '' : ' hidden';
      var nameHtml = '<div class="speech-name">' + esc(item.characterName) + '</div>';
      var textHtml = '<div class="speech-text">' + item.lines.map(function(line) {
        return '<div' + (line.isSong ? ' class="song-text"' : '') + '>' + esc(line.text) + '</div>';
      }).join('') + '</div>';
      itemsHtml += '<div class="entry" data-line-idx="' + lineItemCounter + '"><div class="lines-block' + hiddenClass + '">' + nameHtml + textHtml + '</div></div>';
      lineItemCounter++;
    } else {
      var markHtml = '<span style="color:var(' + (item.isDance ? '--dance' : '--song') + ')">' + item.mark + '</span>';
      itemsHtml += '<div class="entry"><div class="stage-dir">[' + markHtml + esc(item.text) + ']</div></div>';
    }
  }

  document.getElementById('app').innerHTML =
    '<div class="scene-header">' + esc(scene.title) + '</div>' +
    '<div class="progress-label">' + (revealIdx + 1) + ' / ' + count + (count === 1 ? ' line' : ' lines') + '</div>' +
    itemsHtml;

  // Update reveal button
  var btn = document.getElementById('btnReveal');
  if (revealIdx < count - 1) btn.textContent = 'Reveal ▼';
  else btn.textContent = sceneIdx < ALL_SCENES.length - 1 ? 'Next Scene →' : 'Done ✓';

  document.getElementById('sceneJump').value = sceneIdx;
  updateNavButtons();

  if (revealIdx < 0) window.scrollTo(0, 0);
  else showRevealed();
}

// Scroll until the revealed speech is clear of the two bars, with the cue for the next speech if there is room
function showRevealed() {
  var speech = document.querySelector('[data-line-idx="' + revealIdx + '"]');
  var next = document.querySelector('[data-line-idx="' + (revealIdx + 1) + '"]');
  var end = next ? next.previousElementSibling : speech;
  var above = speech.getBoundingClientRect().top - document.querySelector('header').getBoundingClientRect().bottom - 8;
  var below = end.getBoundingClientRect().bottom - document.getElementById('revealBar').getBoundingClientRect().top + 8;
  var by = above < 0 ? above : Math.min(above, Math.max(below, 0));
  if (by !== 0) window.scrollBy({ top: by, behavior: 'smooth' });
}

function advance() {
  if (revealIdx < speechCount(ALL_SCENES[sceneIdx]) - 1) {
    revealIdx++;
    render();
  } else {
    // All lines revealed — advance to next scene
    nextScene();
  }
}

function goBack() {
  if (revealIdx >= 0) {
    revealIdx--;
    render();
  } else if (sceneIdx > 0) {
    sceneIdx--;
    revealIdx = speechCount(ALL_SCENES[sceneIdx]) - 1;
    render();
  }
}

function nextScene() {
  if (sceneIdx < ALL_SCENES.length - 1) jumpScene(sceneIdx + 1);
}

function prevScene() {
  if (sceneIdx > 0) jumpScene(sceneIdx - 1);
}

function jumpScene(idx) {
  sceneIdx = idx;
  revealIdx = -1;
  render();
}

function esc(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isListOpen() {
  try { return document.querySelector('select:open') !== null; } catch (e) { return false; } // older browsers
}

document.addEventListener('keydown', function(e) {
  // The list keeps the focus after a choice. While it is open, all keys are its own; up and down always are.
  if (isListOpen() || ALL_SCENES.length === 0) return;
  if (e.key === ' ' || e.key === 'ArrowRight') {
    e.preventDefault();
    advance();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    goBack();
  } else if (e.key === ']') {
    e.preventDefault();
    nextScene();
  } else if (e.key === '[') {
    e.preventDefault();
    prevScene();
  } else if (e.key === 'g' || e.key === 'G') {
    e.preventDefault();
    document.getElementById('sceneJump').focus();
  }
});

// Init
buildSceneSelect();
render();
</script>
</body>
</html>`;
}
