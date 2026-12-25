import type { Play } from "@/types/play";
import type { Cut, Actor, ActorAssignment } from "@/types/project";
import type { Segment } from "./applyEdits";
import { getEffectiveSceneOrder, resolveCharacterName } from "@/lib/project/projectUtils";
import { buildSceneView, indentOf, ORIGINAL_TEXT, type ScriptItem } from "./scriptView";

// ---------------------------------------------------------------------------
// Pre-rendered data types (serialised into window.__SCRIPT__ in the HTML file)
// ---------------------------------------------------------------------------

interface Pause {
  name: string;
  minutes: number;
}

interface LineData {
  /** The line as cut: "" when nothing is left to say */
  kept: string;
  /** The line in the uncut play, or null when the director added it */
  original: string | null;
  /** HTML of the line with its cuts struck through and additions in green */
  marked: string;
  /** Scene-relative line numbers, set only on every fifth line */
  keptNumber: number | null;
  originalNumber: number | null;
  /** Shared-verse indent in characters, in this cut and in the uncut play */
  indent: number;
  originalIndent: number;
  isSong: boolean;
}

type UnitData =
  | {
      type: "speech";
      /** Everyone who speaks it in this cut, for the character filter */
      characterIds: string[];
      speaker: string;
      originalSpeaker: string;
      /** HTML of the names where changes are marked, or "" when none is needed */
      markedSpeaker: string;
      isCut: boolean;
      isInserted: boolean;
      /** Same speaker as the speech before: no name needed */
      isContinuation: boolean;
      /** The same in the uncut text */
      originalIsContinuation: boolean;
      note: string;
      originalNote: string;
      hasSong: boolean;
      lines: LineData[];
    }
  | {
      type: "stage";
      characterIds: string[];
      text: string;
      originalText: string;
      isCut: boolean;
      isInserted: boolean;
      isEdited: boolean;
      isSong: boolean;
      isDance: boolean;
    }
  | { type: "divider"; label: string; followsKept: boolean; pause: Pause | null };

interface SceneData {
  id: string;
  actId: string;
  actTitle: string;
  sceneTitle: string;
  units: UnitData[];
}

interface CharacterData {
  id: string;
  name: string;
  actorId: string | null;
  actorName: string | null;
  actorColor: string | null;
  /** Total kept lines across all scenes */
  keptLineCount: number;
}

interface ScriptData {
  title: string;
  cutName: string;
  /** null when project name equals the play title */
  projectName: string | null;
  scenes: SceneData[];
  characters: CharacterData[];
  pauses: Record<string, Pause>;
}

// ---------------------------------------------------------------------------
// Pre-render helpers
// ---------------------------------------------------------------------------

export function escHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** JSON that is safe inside a <script> tag: text such as "</script>" must not end the tag. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

function segmentsToHtml(segments: Array<Pick<Segment, "type" | "text">>, between = ""): string {
  return segments.map((s) => {
    if (s.type === "cut") return `<del>${escHtml(s.text)}</del>`;
    if (s.type === "insert") return `<ins>${escHtml(s.text)}</ins>`;
    // In a <span>, because the style sheet must see that kept words stand between struck and new ones
    return segments.length > 1 ? `<span>${escHtml(s.text)}</span>` : escHtml(s.text);
  }).join(between);
}

const everyFifth = (n: number | null) => (n !== null && n % 5 === 0 ? n : null);

/** @param headed the speeches that have their speaker's name above them in the uncut text */
function toUnitData(item: ScriptItem, headed: Set<string>): UnitData {
  if (item.type === "divider") {
    return { type: "divider", label: item.label, followsKept: item.followsKept, pause: item.pause ?? null };
  }
  const { resolved } = item;
  const isCut = resolved.status === "cut";
  const isInserted = resolved.isInsertion;
  if (item.type === "stage") {
    return {
      type: "stage",
      characterIds: item.resolved.characters,
      text: item.text,
      originalText: item.resolved.unit.text,
      isCut,
      isInserted,
      isEdited: item.isEdited,
      isSong: item.isSong,
      isDance: item.isDance,
    };
  }
  return {
    type: "speech",
    characterIds: item.resolved.speakers,
    speaker: item.speaker,
    originalSpeaker: item.originalSpeaker,
    markedSpeaker: segmentsToHtml(item.marked, " "),
    isCut,
    isInserted,
    isContinuation: item.isContinuation,
    originalIsContinuation: !headed.has(item.id),
    note: item.deliveryNote ?? "",
    originalNote: item.resolved.unit.deliveryNote ?? "",
    hasSong: item.hasSong,
    lines: item.lines.map((l) => ({
      kept: l.text,
      original: isInserted ? null : l.line.text,
      marked: segmentsToHtml(l.segments),
      keptNumber: everyFifth(l.keptNumber),
      originalNumber: everyFifth(l.originalNumber),
      indent: l.indentChars,
      originalIndent: indentOf(l.line),
      isSong: l.isSong,
    })),
  };
}

function buildScriptData(
  play: Play,
  cut: Cut,
  projectName?: string,
  actors?: Actor[],
  assignments?: ActorAssignment[]
): ScriptData {
  const sceneById = new Map(play.acts.flatMap((act) => act.scenes.map((scene) => [scene.id, { act, scene }])));
  // Everyone who speaks in the play or in this cut, with the lines they have left
  const lineCounts = new Map<string, number>();
  const scenes: SceneData[] = [];

  for (const sceneId of getEffectiveSceneOrder(play, cut)) {
    const found = sceneById.get(sceneId);
    if (!found) continue;
    const { act, scene } = found;
    const items = buildSceneView(scene, cut, play.castList);
    const headed = new Set(buildSceneView(scene, ORIGINAL_TEXT, play.castList)
      .flatMap((item) => (item.type === "speech" && !item.isContinuation ? [item.id] : [])));
    for (const item of items) {
      if (item.type !== "speech") continue;
      for (const id of item.resolved.originalSpeakers) lineCounts.set(id, lineCounts.get(id) ?? 0);
      for (const id of item.resolved.speakers) {
        lineCounts.set(id, (lineCounts.get(id) ?? 0) + item.resolved.lineCounts.afterCut);
      }
    }
    scenes.push({
      id: sceneId,
      actId: act.id,
      actTitle: act.title || `Act ${act.number}`,
      sceneTitle: scene.title || `Scene ${scene.number}`,
      units: items.map((item) => toUnitData(item, headed)),
    });
  }

  lineCounts.delete(""); // for speeches without a named speaker
  const characters: CharacterData[] = [...lineCounts]
    .map(([charId, keptLineCount]) => {
      const assignment = assignments?.find((a) => a.characterId === charId);
      const actor = actors?.find((a) => a.id === assignment?.actorId);
      return {
        id: charId,
        name: resolveCharacterName(charId, cut.characterAliases, play.castList),
        actorId: actor?.id ?? null,
        actorName: actor?.name ?? null,
        actorColor: actor?.color ?? null,
        keptLineCount,
      };
    })
    .sort((a, b) => b.keptLineCount - a.keptLineCount);

  return {
    title: play.title,
    cutName: cut.name,
    projectName: projectName && projectName !== play.title ? projectName : null,
    scenes,
    characters,
    pauses: cut.pauses ?? {},
  };
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

/** Escape a string value for embedding in a CSS content: "..." property */
export function escapeCss(s: string): string {
  // "<" is written as a CSS escape so that a name cannot close the <style> tag
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/</g, "\\3c ").replace(/[\r\n\f]+/g, " ");
}

/**
 * Generate a self-contained HTML mini-app of the cut script.
 *
 * Features embedded in the output file (no server required):
 * - Three view modes: Clean (default) / Standard (strikethrough cuts) / Side by side
 * - Character filter sidebar — click to isolate one character's lines
 * - Sticky top bar with title, mode switcher, scene jump select, and print button
 * - Correct project name, character aliases, speech reassignments, scene order, pauses
 */
export function generateScriptHtml(
  play: Play,
  cut: Cut,
  projectName?: string,
  actors?: Actor[],
  assignments?: ActorAssignment[]
): string {
  const data = buildScriptData(play, cut, projectName, actors, assignments);
  const dataJson = scriptJson(data);

  const pageTitle = data.projectName
    ? `${data.projectName} — ${data.title} — ${data.cutName}`
    : `${data.title} — ${data.cutName}`;

  // @page margin boxes for print — strings baked in at export time
  const exportDate = new Date().toLocaleDateString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
  });
  const pageTopLeft = data.projectName
    ? `${escapeCss(data.projectName)}  ·  ${escapeCss(data.cutName)}`
    : `${escapeCss(data.title)}  ·  ${escapeCss(data.cutName)}`;
  const pageTopRight = data.projectName ? escapeCss(data.title) : "";
  const pageCss = `@page{margin-top:15mm;margin-bottom:18mm;@top-left{content:"${pageTopLeft}";font-family:Georgia,serif;font-size:8pt;color:#666;}${pageTopRight ? `@top-right{content:"${pageTopRight}";font-family:Georgia,serif;font-size:8pt;color:#666;}` : ""}@bottom-center{content:"Page " counter(page) "  ·  Exported ${exportDate}  ·  Generated with the Shakespeare Script Scissors tool";font-family:Georgia,serif;font-size:8pt;color:#999;}}@page :first{margin-top:5mm;@top-left{content:none;}@top-right{content:none;}@bottom-center{content:none;}}`;

  // ------------------------------------------------------------------
  // Inline CSS
  // ------------------------------------------------------------------
  const css = `
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Georgia,'Times New Roman',serif;font-size:14px;line-height:1.65;color:#1c1917;background:#fafaf9;overflow:hidden;height:100vh}
#app{display:flex;flex-direction:column;height:100vh}
#topbar{display:flex;align-items:center;gap:8px;padding:0 16px;height:44px;background:#fff;border-bottom:1px solid #e7e5e4;flex-shrink:0;white-space:nowrap;overflow:hidden}
#layout{display:flex;flex:1;overflow:hidden}
#script-col{flex:1;min-width:0;overflow-y:auto;padding:32px 48px 64px}
#char-panel{width:210px;flex-shrink:0;overflow-y:auto;border-left:1px solid #e7e5e4;background:#fafaf9;padding:10px 6px}
#title-area{display:flex;flex-direction:column;margin-right:8px;min-width:0;overflow:hidden;max-width:200px}
#play-title{font-size:13px;font-weight:600;color:#292524;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#project-sub{font-size:10px;color:#6b6560;font-style:italic;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mode-group{display:flex;gap:3px;flex-shrink:0}
.mode-btn{padding:3px 9px;border:1px solid #d6d3d1;border-radius:4px;background:#fff;font-size:12px;cursor:pointer;color:#57534e;font-family:Georgia,serif;transition:all .15s}
.mode-btn.active{background:#fbbf24;border-color:#f59e0b;color:#1c1917;font-weight:600}
#scene-jump{padding:3px 6px;border:1px solid #d6d3d1;border-radius:4px;font-size:12px;color:#57534e;background:#fff;font-family:Georgia,serif;cursor:pointer;max-width:140px;min-width:0}
#print-btn{margin-left:auto;padding:4px 10px;background:#292524;color:#fff;border:none;border-radius:4px;font-size:12px;cursor:pointer;font-family:Georgia,serif;flex-shrink:0}
#print-btn:hover{background:#1c1917}
.page-header{text-align:center;margin-bottom:40px;padding-bottom:20px;border-bottom:1px solid #d6d3d1}
.play-title-h{font-size:20px;font-weight:bold;text-transform:uppercase;letter-spacing:.1em;margin-bottom:4px}
.proj-name{font-size:12px;color:#6b6560;margin-bottom:2px;font-style:italic}
.cut-label{font-size:11px;color:#6b6560}
.act-header{font-size:14px;font-weight:bold;text-transform:uppercase;letter-spacing:.08em;margin:44px 0 6px;border-bottom:2px solid #292524;padding-bottom:5px}
.scene-header{font-size:12px;font-style:italic;color:#57534e;margin:18px 0 10px}
.speech{margin-bottom:14px}
.char-name{font-size:11px;font-weight:bold;text-transform:uppercase;letter-spacing:.1em;color:#57534e;margin-bottom:2px}
del,.cut{text-decoration:line-through;color:#b91c1c}
del+ins,ins+del{margin-left:.2em}
ins,.added{text-decoration:none;color:#15803d}
.song{color:#7c3aed;font-style:italic}
.dance{color:#0e7490}
.name-note{font-weight:normal;font-style:italic;text-transform:none;letter-spacing:0}
.line-num{display:inline-block;width:2.5em;margin-right:6px;text-align:right;color:#6b6560;font-size:11px;user-select:none}
.diff-none{color:#6b6560;font-size:12px;font-style:italic}
.stage-dir{text-align:center;font-style:italic;color:#6b6560;font-size:13px;margin:8px 0}
.stage-dir-edited{text-align:left;border-left:3px solid #4ade80;background:rgba(240,253,244,.5);padding-left:8px}
.stage-dir-edited::before{content:attr(data-change);display:inline-block;font-size:9px;color:#166534;background:#dcfce7;border-radius:2px;padding:0 3px;margin-right:6px;font-style:normal;vertical-align:middle}
.pause{text-align:center;border-top:1px dashed #d6d3d1;border-bottom:1px dashed #d6d3d1;padding:12px 0;margin:24px 0;font-size:13px;color:#6b6560;font-style:italic}
.sub-divider{display:flex;align-items:center;gap:8px;margin:20px 0;user-select:none}
.sub-divider-line{flex:1;height:1px;background:#fcd34d}
.sub-divider-label{font-size:11px;font-weight:bold;color:#b45309;padding:0 4px}
.diff-row{display:flex;gap:0;border-left:3px solid #e7e5e4;margin-bottom:14px}
.diff-col{flex:1;min-width:0;padding:0 12px}
.diff-left{border-right:1px solid #e7e5e4}
.diff-right{color:#57534e}
.diff-label{font-size:9px;font-weight:bold;text-transform:uppercase;letter-spacing:.06em;color:#6b6560;margin-bottom:3px}
.panel-section{font-size:9px;font-weight:bold;text-transform:uppercase;letter-spacing:.07em;color:#6b6560;margin:14px 0 4px 4px}
.panel-char{display:block;width:100%;text-align:left;padding:3px 6px;border-radius:4px;border:none;background:none;font-size:12px;cursor:pointer;font-family:Georgia,serif;color:#44403c}
.panel-char:hover{background:#f0efee}
.panel-char.active{background:#fef9c3;color:#713f12;font-weight:600}
.panel-show-all{display:block;width:100%;text-align:left;padding:3px 6px;margin-bottom:6px;border-radius:4px;border:1px solid #d6d3d1;background:#fff;font-size:11px;cursor:pointer;font-family:Georgia,serif;color:#57534e}
.panel-count{font-size:10px;color:#6b6560;margin-left:4px}
@media(max-width:700px){#char-panel{display:none}#script-col{padding:16px 20px}}
@media print{
  body{overflow:visible;height:auto;background:white!important}
  #app{display:block;height:auto}
  #layout{display:block}
  #topbar,#char-panel{display:none}
  #script-col{overflow:visible;padding:0;max-width:100%}
  .speech{break-inside:avoid}
  .act-header{break-after:avoid}
  .scene-header{break-after:avoid}
  .diff-row{break-inside:avoid}
}
`.trim();

  // ------------------------------------------------------------------
  // Embedded JavaScript rendering engine
  // ------------------------------------------------------------------
  const js = `
(function(){
var D=window.__SCRIPT__;
var mode='clean';
var filterChar=null;
D.scenes.forEach(function(sc,i){sc.units.forEach(function(u,j){u.at=i+'.'+j;});});

function esc(s){
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// Whether a unit involves the character being filtered for
function isShown(u){
  return !filterChar||u.characterIds.indexOf(filterChar)!==-1;
}

function pauseHtml(p){
  return '<div class="pause">— '+esc(p.name)+' ('+p.minutes+' min) —</div>';
}

function render(){
  var col=document.getElementById('script-col');
  var h=[];
  h.push('<div class="page-header">');
  h.push('<div class="play-title-h">'+esc(D.title)+'</div>');
  if(D.projectName)h.push('<div class="proj-name">'+esc(D.projectName)+'</div>');
  h.push('<div class="cut-label">Cut: '+esc(D.cutName)+'</div>');
  h.push('</div>');

  var lastAct=null;
  for(var i=0;i<D.scenes.length;i++){
    var sc=D.scenes[i];
    if(filterChar){
      var vis=false;
      for(var j=0;j<sc.units.length;j++){
        var u=sc.units[j];
        if(u.type==='speech'&&isShown(u)&&(!u.isCut||mode!=='clean')){vis=true;break;}
      }
      if(!vis)continue;
    }
    if(sc.actId!==lastAct){
      lastAct=sc.actId;
      h.push('<div class="act-header">'+esc(sc.actTitle)+'</div>');
    }
    h.push('<div id="sc-'+sc.id.replace(/[^a-zA-Z0-9]/g,'_')+'" class="scene-header" data-at="'+i+'">'+esc(sc.sceneTitle)+'</div>');
    for(var j=0;j<sc.units.length;j++){
      var r=renderUnit(sc.units[j]);
      if(r)h.push(r);
    }
    var pause=D.pauses['after:'+sc.id];
    if(pause)h.push(pauseHtml(pause));
  }
  col.innerHTML=h.join('');
}

// Where the scenes, lines and directions stand, in their order, by names that are the same in every view
function places(){
  var col=document.getElementById('script-col');
  var top=col.getBoundingClientRect().top;
  var known=new Set();
  var list=[];
  col.querySelectorAll('[data-at]').forEach(function(el){
    var name=el.dataset.at;
    // Side by side has most lines twice: the left one counts
    if(known.has(name))return;
    known.add(name);
    list.push({name:name,top:el.getBoundingClientRect().top-top,isDirection:el.dataset.type==='direction'});
  });
  return list;
}

// Draw the script anew and keep what is being read where it is, as the app does (lib/ui/scriptPlace.ts)
function redraw(){
  var visible=places().filter(function(p){return p.top>=-1;});
  render();
  var after=new Map(places().map(function(p){return [p.name,p.top];}));
  var first=visible[0];
  var text=visible.filter(function(p){return !p.isDirection;});
  var kept=first&&after.has(first.name)?first:text.find(function(p){return after.has(p.name);});
  if(!kept)return;
  var col=document.getElementById('script-col');
  // What was at the top may be gone, and the next thing that is left far down the page
  var top=kept===first||kept===text[0]?kept.top:Math.min(kept.top,col.clientHeight/3);
  col.scrollTop+=after.get(kept.name)-top;
}

function showCharacter(id){
  filterChar=id;
  if(id){
    // A part is read from its beginning
    render();
    document.getElementById('script-col').scrollTop=0;
  }else redraw();
  renderPanel();
}

function renderUnit(u){
  if(u.type==='divider')return renderDivider(u);
  if(!isShown(u))return null;
  if(mode==='clean'&&u.isCut)return null;
  if(mode==='diff'){
    var now=u.isCut?'<span class="diff-none">(cut)</span>':renderNow(u);
    var before=u.isInserted?'<span class="diff-none">(added)</span>':renderBefore(u);
    return '<div class="diff-row"><div class="diff-col diff-left"><div class="diff-label">Modified</div>'+now
      +'</div><div class="diff-col diff-right"><div class="diff-label">Original</div>'+before+'</div></div>';
  }
  return renderNow(u);
}

function renderDivider(u){
  var h=u.pause?pauseHtml(u.pause):'';
  if(mode==='clean'&&!u.followsKept)return h;
  return h+'<div class="sub-divider"><div class="sub-divider-line"></div><span class="sub-divider-label">Part '+esc(u.label)+'</span><div class="sub-divider-line"></div></div>';
}

function renderNow(u){
  return u.type==='stage'?renderDirection(u):renderSpeech(u);
}

function renderBefore(u){
  if(u.type==='stage')return '<div class="stage-dir" data-type="direction" data-at="'+u.at+'">['+esc(u.originalText)+']</div>';
  return '<div class="speech">'+heading(esc(u.originalSpeaker),u.originalNote,u.originalIsContinuation)+u.lines.map(function(l,i){
    return lineHtml(u.at+'.'+i,esc(l.original),l.originalNumber,l.originalIndent,'');
  }).join('')+'</div>';
}

function renderDirection(u){
  var marks=(u.isSong?'<span class="song">♪ </span>':'')+(u.isDance?'<span class="dance">⊛ </span>':'');
  var change=mode==='clean'?'':u.isInserted?'inserted':u.isEdited?'edited':'';
  return '<div data-type="direction" data-at="'+u.at+'" class="stage-dir'+(change?' stage-dir-edited':'')+(u.isCut?' cut':'')+'"'+(change?' data-change="'+change+'"':'')+'>'
    +marks+'['+esc(u.text)+']</div>';
}

// A few speeches have no named speaker. Some of those have a note.
function heading(name,note,isContinuation){
  // When only one character is shown, the speech before is out of sight, so name every speech
  if(isContinuation&&!filterChar)return mode==='clean'?'':'<div class="char-name name-note">(cont.)</div>';
  if(!name&&!note)return '';
  return '<div class="char-name">'+name+(note?' <span class="name-note">'+esc(note)+'</span>':'')+'</div>';
}

function lineHtml(at,html,num,indent,cls){
  return '<div data-at="'+at+'"'+(cls?' class="'+cls+'"':'')+(indent?' style="padding-left:'+indent+'ch"':'')+'>'
    +'<span class="line-num">'+(num===null?'':num)+'</span>'+html+'</div>';
}

function renderSpeech(u){
  var marked=mode==='standard'&&u.markedSpeaker;
  var song=u.hasSong&&!u.isCut?'<span class="song">♪ </span>':'';
  var name=heading(song+(marked||esc(u.speaker)),u.note,u.isContinuation&&!marked);
  var lines=u.lines.map(function(l,i){
    var cls=l.isSong?'song':'';
    if(mode!=='standard')return l.kept?lineHtml(u.at+'.'+i,esc(l.kept),l.keptNumber,l.indent,cls):'';
    return lineHtml(u.at+'.'+i,l.marked,l.originalNumber,l.indent,u.isInserted?'added':cls);
  }).join('');
  return '<div class="speech">'+name+lines+'</div>';
}

function renderPanel(){
  var panel=document.getElementById('char-panel');
  var h=[];
  if(filterChar){
    h.push('<button class="panel-show-all" onclick="SSS.clearFilter()">✕ Show all</button>');
  }
  var groups={},order=[];
  for(var i=0;i<D.characters.length;i++){
    var c=D.characters[i];
    if(c.keptLineCount===0)continue;
    var key=c.actorId||'';
    if(!groups[key]){groups[key]=[];order.push(key);}
    groups[key].push(c);
  }
  for(var k=0;k<order.length;k++){
    var akey=order[k];
    var chs=groups[akey];
    if(akey){
      var col=chs[0].actorColor||'#a8a29e';
      // The actor's colour, dark enough to read; a browser that does not know oklch() takes the colour itself
      h.push('<div class="panel-section" style="color:'+esc(col)+';color:oklch(from '+esc(col)+' min(l,.5) c h)">'+esc(chs[0].actorName)+'</div>');
    } else if(order.length>1){
      h.push('<div class="panel-section">Unassigned</div>');
    }
    for(var m=0;m<chs.length;m++){
      var c2=chs[m];
      var act=c2.actorColor?' <span style="color:'+esc(c2.actorColor)+';font-size:10px">●</span> ':' ';
      var isAct=filterChar===c2.id;
      h.push('<button class="panel-char'+(isAct?' active':'')+'" data-char="'+esc(c2.id)+'">'
        +act+esc(c2.name)+'<span class="panel-count">'+c2.keptLineCount+'</span></button>');
    }
  }
  panel.innerHTML=h.join('');
}

function populateJump(){
  var sel=document.getElementById('scene-jump');
  var lastAct=null,grp=null;
  for(var i=0;i<D.scenes.length;i++){
    var sc=D.scenes[i];
    if(sc.actId!==lastAct){
      lastAct=sc.actId;
      grp=document.createElement('optgroup');
      grp.label=sc.actTitle;
      sel.appendChild(grp);
    }
    var opt=document.createElement('option');
    opt.value=sc.id;
    opt.textContent=sc.sceneTitle;
    grp.appendChild(opt);
  }
  sel.addEventListener('change',function(){
    var el=document.getElementById('sc-'+sel.value.replace(/[^a-zA-Z0-9]/g,'_'));
    if(el)el.scrollIntoView();
    setTimeout(function(){sel.value='';},200);
  });
}

window.SSS={
  setMode:function(m){
    mode=m;
    document.querySelectorAll('.mode-btn').forEach(function(b){b.classList.toggle('active',b.dataset.mode===m);});
    redraw();
  },
  filterChar:function(id){showCharacter(filterChar===id?null:id);},
  clearFilter:function(){showCharacter(null);}
};

document.addEventListener('DOMContentLoaded',function(){
  render();renderPanel();populateJump();
  document.getElementById('char-panel').addEventListener('click',function(e){
    var b=e.target.closest('[data-char]');
    if(b)SSS.filterChar(b.dataset.char);
  });
});
})();
`.trim();

  // ------------------------------------------------------------------
  // HTML structure
  // ------------------------------------------------------------------
  const topbarTitle = data.projectName
    ? `<div id="play-title">${escHtml(data.title)}</div><div id="project-sub">${escHtml(data.projectName)}</div>`
    : `<div id="play-title">${escHtml(data.title)} — ${escHtml(data.cutName)}</div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(pageTitle)}</title>
<style>${css}${pageCss}</style>
</head>
<body>
<div id="app">
  <div id="topbar">
    <div id="title-area">${topbarTitle}</div>
    <div id="mode-group">
      <button class="mode-btn active" data-mode="clean" onclick="SSS.setMode('clean')">Clean</button>
      <button class="mode-btn" data-mode="standard" onclick="SSS.setMode('standard')">Standard</button>
      <button class="mode-btn" data-mode="diff" onclick="SSS.setMode('diff')">Side by side</button>
    </div>
    <select id="scene-jump"><option value="">Jump to scene…</option></select>
    <button id="print-btn" onclick="window.print()">Print</button>
  </div>
  <div id="layout">
    <div id="script-col"></div>
    <div id="char-panel"></div>
  </div>
</div>
<script>window.__SCRIPT__=${dataJson};</script>
<script>${js}</script>
</body>
</html>`;
}
