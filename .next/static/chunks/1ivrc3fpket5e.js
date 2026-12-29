(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(["object"==typeof document?document.currentScript:void 0,90406,a=>{"use strict";var b=a.i(43476),c=a.i(71645),d=a.i(93807),e=a.i(22016),f=a.i(64283),g=a.i(20904),h=a.i(20637),i=a.i(36121),j=a.i(90478),k=a.i(52240);function l(a){return a.text.split("\n").map((b,c)=>({text:b,isSong:a.songLines?a.songLines[c]:a.isSong??!1}))}function m(a){return a.isDance?"⊛ ":a.isSong?"♪ ":""}var n=a.i(91311),o=a.i(71374),p=a.i(62984),q=a.i(51525),r=a.i(95005);function s({id:a,text:c,find:d}){let e=a===d.currentId,f=e?"bg-amber-400 text-stone-900":"bg-amber-200 dark:bg-amber-800 dark:text-stone-100";return(0,b.jsx)("span",{"data-find-current":e||void 0,children:(0,n.a)(c,d.query).map((a,c)=>c%2==1?(0,b.jsx)("mark",{className:`${f} rounded-sm`,children:a},c):a)})}function t({cueScript:a,find:c}){let{actorName:d,playTitle:e,cutName:f,characterNames:g,entries:h}=a,i=g.join(", "),j=i.length>60?i.slice(0,58)+"…":i,k=new Date().toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"}),l=`
@page {
  margin-top: 15mm;
  margin-bottom: 18mm;
  @top-left   { content: "${(0,o.R)(e)}  \xb7  ${(0,o.R)(f)}"; font-family: Georgia, serif; font-size: 8pt; color: #666; }
  @top-right  { content: "${(0,o.R)(d)}${j?`  \xb7  ${(0,o.R)(j)}`:""}"; font-family: Georgia, serif; font-size: 8pt; color: #666; }
  @bottom-center { content: "Page " counter(page) "  \xb7  ${(0,o.R)(k)}  \xb7  Generated with the Shakespeare Script Scissors tool"; font-family: Georgia, serif; font-size: 8pt; color: #999; }
}
@page :first {
  margin-top: 5mm;
  @top-left   { content: none; }
  @top-right  { content: none; }
  @bottom-center { content: none; }
}
@media print {
  body { background: white !important; }
}
`.trim();return(0,b.jsxs)("div",{className:"font-serif max-w-2xl mx-auto px-8 py-10 print:px-6 print:py-4 print:bg-white print:text-black",children:[(0,b.jsx)("style",{dangerouslySetInnerHTML:{__html:l}}),(0,b.jsxs)("div",{className:"text-center mb-8 print:mb-6",children:[(0,b.jsx)("div",{className:"text-2xl font-bold uppercase tracking-widest mb-1",children:e}),(0,b.jsx)("div",{className:"text-sm text-muted mb-0.5",children:"Cue Script"}),(0,b.jsx)("div",{className:"text-lg font-semibold",children:d}),(0,b.jsxs)("div",{className:"text-xs text-muted mt-1",children:["Cut: ",f]}),j&&(0,b.jsx)("div",{className:"text-xs text-muted mt-0.5",children:j}),(0,b.jsx)("div",{className:"border-t border-stone-300 mt-4 print:mt-2"})]}),(0,b.jsx)("div",{className:"space-y-3",children:h.map((a,d)=>(0,b.jsx)(u,{index:d,entry:a,find:c},d))})]})}function u({entry:a,index:c,find:d}){let e=a=>(0,b.jsx)(s,{id:`${c}-name`,text:a,find:d}),f=(a,e=0)=>(0,b.jsx)(s,{id:`${c}-${e}`,text:a,find:d});return"cue"===a.type?(0,b.jsxs)("div",{className:"break-inside-avoid text-right pr-2 border-r-2 border-stone-300",children:[a.cueSpeakerName&&(0,b.jsx)("div",{className:"text-xs font-bold uppercase tracking-wider text-muted mb-0.5",children:e(a.cueSpeakerName)}),(0,b.jsx)("div",{className:"text-sm italic text-muted",children:f(a.text)})]}):"stage"===a.type?(0,b.jsxs)("div",{className:"break-inside-avoid text-sm italic text-muted text-center",children:["[",m(a),f(a.text),"]"]}):(0,b.jsxs)("div",{className:"break-inside-avoid pl-2",children:[a.characterName&&(0,b.jsx)("div",{className:"text-xs font-bold uppercase tracking-wider text-muted mb-0.5",children:e(a.characterName)}),(0,b.jsx)("div",{className:"text-base leading-relaxed text-stone-900 dark:text-stone-100",children:l(a).map(({text:a,isSong:c},d)=>(0,b.jsx)("div",{className:c?"text-violet-700 dark:text-violet-400 italic":void 0,children:f(a,d)},d))})]})}let v=[{route:"cue-scripts-zip",label:"Download All as ZIP"},{route:"line-buddy-zip",label:"All Line Buddies (ZIP)"}];function w({projectId:a,play:d,cut:s,actors:u,assignments:x}){let[y,z]=(0,c.useState)(u[0]?.id||""),[A,B]=(0,c.useState)(null),[C,D]=(0,c.useState)(null),[E,F]=(0,c.useState)(!1),[G,H]=(0,c.useState)(""),[I,J]=(0,c.useState)({index:0}),K=(0,c.useRef)(null),L=u.find(a=>a.id===y)||null,M=(0,c.useMemo)(()=>L?function(a,b,c,d){let e=new Set(d.filter(a=>a.actorId===c.id).map(a=>a.characterId)),l=(0,g.L)(a,b),m=a=>a.some(a=>e.has(a)),n=new Map(a.acts.flatMap(a=>a.scenes.map(b=>[b.id,{act:a,scene:b}]))),o=[];for(let c of(0,f.D)(a,b)){let d=n.get(c);if(!d)continue;let{act:e,scene:f}=d,g={sceneId:c,sceneTitle:f.title,actTitle:e.title},l=null,p=!1,q=()=>{if(!l)return;let a=function(a){let b=a.replace(/\[[^\]]*\]/g,"").trim().split(/\s+/).filter(Boolean),c=b.flatMap((a,b)=>(0,k.S)(a)>0?[b]:[]);return b.slice(c.at(-3)??c[0]).join(" ")||"..."}(l.resolved.keptLines.map(a=>a.text).join(" "));o.push({type:"cue",text:a,cueSpeakerName:l.speaker,...g}),l=null},r=new i.C((0,k.W)(f,b,a.castList)),s=(0,j.y)(f,b,a.castList);for(let[a,b]of s.entries()){if("divider"===b.type)continue;let{entered:c,left:d}=r.step(b.resolved);if("cut"===b.resolved.status)continue;if("speech"===b.type){if(!m(b.resolved.speakers)){l=b,p=!1;continue}q();let a=b.lines.filter(a=>a.text),c=a.every(a=>a.isSong);o.push({type:"lines",text:a.map(a=>a.text).join("\n"),characterName:b.deliveryNote?`${b.speaker} ${b.deliveryNote}`:b.speaker,isSong:c||void 0,songLines:!c&&b.hasSong?a.map(a=>a.isSong):void 0,...g}),p=!0;continue}let{unit:e,characters:f}=b.resolved,i="entrance"===e.stageType||"exit"===e.stageType;if(m([...f,...c,...d]))i&&(q(),p="entrance"===e.stageType);else if(i)continue;else if(!p){let b=s.slice(a+1).find(a=>"speech"===a.type&&"kept"===a.resolved.status);if(b?.type!=="speech"||!m(b.resolved.speakers)||!function({id:a,heads:b,inlineSpeechId:c},d){if(b)return b.includes(d);if(c)return(0,h._)(c)===d;let[,e]=/^(.+)-emb-stg-\d+$/.exec(a)??[];return!!e&&d.startsWith(`${e}-p`)}(e,(0,h._)(b.id)))continue;q()}o.push({type:"stage",text:b.text,isSong:b.isSong||void 0,isDance:b.isDance||void 0,...g})}}return{actorId:c.id,actorName:c.name,playTitle:a.title,cutName:b.name,characterNames:[...e].filter(a=>!l.has(a)).map(c=>(0,f.O)(c,b.characterAliases,a.castList)),entries:o}}(d,s,L,x):null,[d,s,L,x]),N=(0,c.useMemo)(()=>(M?.entries??[]).flatMap((a,b)=>[{id:`${b}-name`,text:a.cueSpeakerName??a.characterName??""},...("lines"===a.type?l(a):[a]).map(({text:a},c)=>({id:`${b}-${c}`,text:a}))]),[M]),O=(0,c.useMemo)(()=>(0,n.z)(N,G),[N,G]),P=O.length>0?I.index%O.length:0,Q=(0,c.useCallback)(a=>{F(a),a||H("")},[]);return((0,r.c)(Q),(0,c.useEffect)(()=>{K.current?.querySelector("[data-find-current]")?.scrollIntoView({block:"center",behavior:"smooth"})},[I]),0===u.length)?(0,b.jsxs)("div",{className:"max-w-4xl mx-auto px-6 py-12 text-muted text-sm",children:["No actors assigned yet."," ",(0,b.jsx)(e.default,{href:`/projects/${a}/casting`,className:"text-amber-700 dark:text-amber-400 underline",children:"Go to Casting to add actors."})]}):(0,b.jsxs)("div",{ref:K,className:"max-w-4xl mx-auto",children:[(0,b.jsxs)("div",{className:"no-print px-6 py-4 border-b border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900",children:[(0,b.jsxs)("div",{className:"flex items-center gap-2 flex-wrap",children:[(0,b.jsx)("label",{htmlFor:"cue-script-actor",className:"text-sm font-medium text-stone-700 dark:text-stone-200 shrink-0",children:"Actor Cue Script"}),(0,b.jsx)("select",{id:"cue-script-actor",value:y,onChange:a=>{z(a.target.value),J({index:0})},className:"border border-stone-300 dark:border-stone-600 rounded px-3 py-1.5 text-sm bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 focus:outline-none focus:ring-2 focus:ring-amber-400",children:u.map(a=>(0,b.jsx)("option",{value:a.id,children:a.name},a.id))}),(0,b.jsx)("button",{onClick:function(){window.print()},className:"no-print px-3 py-1.5 text-sm rounded border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-700",children:"Print / Save PDF"}),(0,b.jsx)("button",{onClick:function(){let a,b,c;if(!L||!M)return;let d=new Blob([(a=(0,o.o)((function(a){let b=new Map;for(let c of a){let{sceneId:a,sceneTitle:d,actTitle:e}=c;b.has(a)||b.set(a,{title:`${e} \xb7 ${d}`,items:[]}),b.get(a).items.push(c)}return[...b.values()].filter(a=>a.items.some(a=>"lines"===a.type&&a.text))})(M.entries).map(a=>({title:a.title,items:a.items.map(a=>({type:a.type,text:a.text,characterName:a.characterName,cueSpeaker:a.cueSpeakerName,lines:"lines"===a.type?l(a).filter(a=>a.text):void 0,mark:"stage"===a.type?m(a):void 0,isDance:a.isDance}))}))),b=(0,o.I)(`${M.actorName} — Line Buddy`),c=(0,o.I)(`${M.playTitle} \xb7 ${M.cutName}`),`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<title>${b}</title>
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

  /* The actor's speech. A hidden line keeps its place, with a dotted rule under it. */
  .lines-block {
    background: var(--reveal-bg);
    border-radius: 8px;
    padding: 12px 14px;
  }
  .line { border-bottom: 1px dotted transparent; }
  .line.hidden { border-color: var(--muted); }
  .line.next { border-bottom: 1px solid var(--amber); }
  .line.hidden span { visibility: hidden; }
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
    padding: 10px 8px;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    z-index: 8;
  }
  button.btn-primary {
    min-height: 44px;
    min-width: 136px;
    padding: 8px 12px;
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
    padding: 8px 12px;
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
  button.btn-secondary:disabled { opacity: .35; cursor: default; }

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
    <div class="header-title">${b}</div>
    <span class="header-sub">${c}</span>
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
  <button class="btn-secondary" id="btnBack" onclick="goBack()" title="One step back (&#8592;)">Back</button>
  <button class="btn-primary" id="btnReveal" onclick="advance()" title="Reveal the next line (Space or &#8594;)">Reveal &#9660;</button>
  <button class="btn-secondary" id="btnSpeech" onclick="revealSpeech()" title="Reveal the rest, up to the next cue (s)">Whole speech</button>
</div>

<script>
const ALL_SCENES = ${a};

let sceneIdx = 0;
let revealed = 0; // how many of the actor's lines in this scene can be read
let steps = []; // the scene and that number before each step, to go back in the same steps

// For each of the actor's lines in a scene, the number of lines up to the next cue. A direction divides
// a speech but does not end it. There is at least one line, because scenes without any are left out.
function speechEnds(scene) {
  var ends = [], start = 0;
  scene.items.forEach(function(item) {
    if (item.type === 'cue') start = ends.length;
    if (item.type !== 'lines') return;
    var end = ends.length + item.lines.length;
    ends.length = end;
    ends.fill(end, start);
  });
  return ends;
}

function updateButtons(isAllRevealed) {
  var isLastScene = sceneIdx === ALL_SCENES.length - 1;
  document.getElementById('btnPrev').disabled = sceneIdx === 0;
  document.getElementById('btnNext').disabled = isLastScene;
  document.getElementById('btnBack').disabled = steps.length === 0;
  document.getElementById('btnSpeech').disabled = isAllRevealed;
  document.getElementById('btnReveal').textContent = !isAllRevealed ? 'Reveal ▼' : isLastScene ? 'Done ✓' : 'Next Scene →';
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

// first: the first line that was just revealed, to bring into view. Without it, the page goes to the top.
function render(first) {
  if (ALL_SCENES.length === 0) {
    document.getElementById('app').innerHTML = '<div class="empty">No lines found for this actor.</div>';
    document.getElementById('revealBar').style.display = 'none';
    return;
  }

  var scene = ALL_SCENES[sceneIdx];
  var count = speechEnds(scene).length;

  // Build item HTML
  var itemsHtml = '';
  var lineIdx = 0;
  for (var i = 0; i < scene.items.length; i++) {
    var item = scene.items[i];
    if (item.type === 'cue') {
      var spk = '<span class="cue-speaker">' + esc(item.cueSpeaker) + '</span>';
      var txt = '<span class="cue-text">…' + esc(item.text) + '</span>';
      itemsHtml += '<div class="entry"><div class="cue-zone">' + spk + txt + '</div></div>';
    } else if (item.type === 'lines') {
      var nameHtml = '<div class="speech-name">' + esc(item.characterName) + '</div>';
      var textHtml = '<div class="speech-text">' + item.lines.map(function(line) {
        var look = (line.isSong ? ' song-text' : '') + (lineIdx < revealed ? '' : ' hidden') + (lineIdx === revealed ? ' next' : '');
        return '<div class="line' + look + '" data-line="' + lineIdx++ + '"><span>' + esc(line.text) + '</span></div>';
      }).join('') + '</div>';
      itemsHtml += '<div class="entry"><div class="lines-block">' + nameHtml + textHtml + '</div></div>';
    } else {
      var markHtml = '<span style="color:var(' + (item.isDance ? '--dance' : '--song') + ')">' + item.mark + '</span>';
      itemsHtml += '<div class="entry"><div class="stage-dir">[' + markHtml + esc(item.text) + ']</div></div>';
    }
  }

  document.getElementById('app').innerHTML =
    '<div class="scene-header">' + esc(scene.title) + '</div>' +
    '<div class="progress-label">' + revealed + ' / ' + count + (count === 1 ? ' line' : ' lines') + '</div>' +
    itemsHtml;

  document.getElementById('sceneJump').value = sceneIdx;
  updateButtons(revealed === count);

  if (first === undefined) window.scrollTo(0, 0);
  else bringIntoView(first);
}

// Scroll until what was revealed is clear of the two bars, with the place of the next line and its cue if there is room
function bringIntoView(first) {
  window.scrollTo({ top: window.scrollY, behavior: 'instant' }); // after a quick tap the page may still be moving
  var line = function(i) { return document.querySelector('[data-line="' + i + '"]'); };
  var start = line(first).previousElementSibling ? line(first) : line(first).closest('.entry'); // with the name above it
  var end = line(revealed) || line(revealed - 1);
  var above = start.getBoundingClientRect().top - document.querySelector('header').getBoundingClientRect().bottom - 8;
  var below = end.getBoundingClientRect().bottom - document.getElementById('revealBar').getBoundingClientRect().top + 12;
  var by = above < 0 ? above : Math.min(above, Math.max(below, 0));
  if (by !== 0) window.scrollBy({ top: by, behavior: 'smooth' });
}

function keepStep() {
  steps.push({ sceneIdx: sceneIdx, revealed: revealed });
}

function revealUpTo(end) {
  var first = revealed;
  keepStep();
  revealed = end;
  render(first);
}

function advance() {
  if (revealed < speechEnds(ALL_SCENES[sceneIdx]).length) revealUpTo(revealed + 1);
  else nextScene();
}

function revealSpeech() {
  var ends = speechEnds(ALL_SCENES[sceneIdx]);
  if (revealed < ends.length) revealUpTo(ends[revealed]);
}

function goBack() {
  if (steps.length === 0) return;
  var step = steps.pop();
  sceneIdx = step.sceneIdx;
  revealed = step.revealed;
  render(revealed > 0 ? revealed - 1 : undefined);
}

function nextScene() {
  if (sceneIdx < ALL_SCENES.length - 1) jumpScene(sceneIdx + 1);
}

function prevScene() {
  if (sceneIdx > 0) jumpScene(sceneIdx - 1);
}

function jumpScene(idx) {
  keepStep();
  sceneIdx = idx;
  revealed = 0;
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
  // Ctrl+S and the like belong to the browser. Some keyboards type the brackets with such a key.
  if ((e.ctrlKey || e.metaKey || e.altKey) && e.key !== '[' && e.key !== ']') return;
  if (e.key === ' ' || e.key === 'ArrowRight') {
    e.preventDefault();
    advance();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    goBack();
  } else if (e.key === 's' || e.key === 'S') {
    e.preventDefault();
    revealSpeech();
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

// Some browsers press the button that has the focus when Space is let go
document.addEventListener('keyup', function(e) {
  if (e.key === ' ' && !isListOpen()) e.preventDefault();
});

// Init
buildSceneSelect();
render();
</script>
</body>
</html>`)],{type:"text/html"});(0,q.v)(d,(0,p.f)(L.name)+"_line_buddy.html")},disabled:!L,className:"px-3 py-1.5 text-sm rounded border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-700 disabled:opacity-50 disabled:cursor-not-allowed",children:"Export Line Buddy"}),(0,b.jsx)("button",{onClick:()=>Q(!E),title:"Find in cue script (Cmd+F / Ctrl+F)",className:`p-1.5 rounded border transition-colors ${E?"bg-amber-100 border-amber-300 text-amber-700 dark:bg-amber-900/40 dark:border-amber-800 dark:text-amber-400":"border-stone-200 dark:border-stone-700 text-muted hover:text-stone-800 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 hover:border-stone-300 dark:hover:border-stone-600"}`,children:(0,b.jsxs)("svg",{width:"14",height:"14",viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round",children:[(0,b.jsx)("circle",{cx:"11",cy:"11",r:"8"}),(0,b.jsx)("line",{x1:"21",y1:"21",x2:"16.65",y2:"16.65"})]})}),(0,b.jsx)("div",{className:"flex items-center gap-2 ml-auto border-l border-stone-200 dark:border-stone-700 pl-3",children:v.map(({route:a,label:c})=>(0,b.jsxs)("button",{onClick:()=>(async function(a){D(null),B(a);try{D((await (0,q.k)(a,{playId:d.id,cut:s,actors:u,assignments:x})).warning)}catch(a){D(`Nothing was downloaded. ${a.message}`)}finally{B(null)}})(a),disabled:null!==A,className:"grid px-3 py-1.5 text-xs rounded border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-700 disabled:opacity-50 disabled:cursor-not-allowed shrink-0",children:[(0,b.jsx)("span",{className:`[grid-area:1/1] ${A===a?"invisible":""}`,children:c}),A===a&&(0,b.jsx)("span",{className:"[grid-area:1/1]",children:"Generating…"})]},a))})]}),C&&(0,b.jsx)("p",{role:"alert",className:"mt-2 text-xs text-red-600 dark:text-red-400",children:C})]}),E&&(0,b.jsx)(r.U,{placeholder:"Find in cue script…",query:G,onQueryChange:a=>{H(a),J({index:0})},count:O.length,current:P,onMove:a=>J({index:P+a+O.length}),onClose:()=>Q(!1),className:"sticky top-14 z-30"}),M?(0,b.jsx)(t,{cueScript:M,find:{query:G,currentId:O[P]?.id}}):(0,b.jsx)("div",{className:"text-muted text-sm p-6",children:"Select an actor above."})]})}var x=a.i(25604);a.s(["default",0,function({params:a}){let{projectId:e}=(0,c.use)(a),{project:f,activeCut:g}=(0,d.useProject)(),{play:h,error:i}=(0,x.z)(f?.playId);return f&&f.id===e&&g?i?(0,b.jsx)("div",{className:"text-red-600 dark:text-red-400 text-sm p-6",children:i}):h?(0,b.jsx)(w,{projectId:e,play:h,cut:g,actors:f.actors,assignments:f.assignments}):(0,b.jsx)("div",{className:"text-muted text-sm p-6",children:"Loading play…"}):null}],90406)}]);