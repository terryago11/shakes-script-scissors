import assert from "node:assert/strict";
import test from "node:test";
import { cloneElement, createElement, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SpeechBlock from "@/components/ScriptEditor/SpeechBlock";
import type { Segment } from "@/lib/cuts/applyEdits";
import { buildSceneView, type ScriptSpeech } from "@/lib/cuts/scriptView";
import { ProjectProvider } from "@/lib/project/ProjectStore";
import { EditModeProvider, type EditTool } from "@/lib/ui/EditModeContext";
import { MetricProvider } from "@/lib/ui/MetricContext";
import { ViewModeProvider } from "@/lib/ui/ViewModeContext";
import type { EditOp } from "@/types/edit";
import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import { loadPlay, makeCut, makeDirection, makePlay, makeSpeech, randomFrom, skipWithoutTexts } from "./helpers";

type ViewMode = NonNullable<ComponentProps<typeof ViewModeProvider>["forceValue"]>;

const TOOLS: EditTool[] = ["none", "cut", "insert", "restore", "edit-sds", "reassign", "split", "song-dance"];

/** `EditModeProvider` with this tool active */
function WithTool({ tool, children }: { tool: EditTool; children?: ReactNode }) {
  const provider = EditModeProvider({ children }) as ReactElement<{ value: object }>;
  return cloneElement(provider, { value: { ...provider.props.value, activeTool: tool } });
}

function InView({ view, children }: { view: ViewMode; children?: ReactNode }) {
  return createElement(ViewModeProvider, { forceValue: view } as ComponentProps<typeof ViewModeProvider>, children);
}

/** The HTML of a speech. `editing` as the script page gives it, or left out to only show the speech. */
function render(item: ScriptSpeech, cut: Cut, play: Play, tool: EditTool, view: ViewMode, editing?: ComponentProps<typeof SpeechBlock>["editing"]) {
  const block = createElement(SpeechBlock, { item, cut, castList: play.castList, editing });
  const inView = createElement(InView, { view }, block);
  return renderToStaticMarkup(createElement(ProjectProvider, null, createElement(WithTool, { tool }, createElement(MetricProvider, null, inView))));
}

const nothing = () => {};
const EDITING = { sceneUnits: [], charsWithEntrance: new Set<string>(), onStage: new Set<string>(), onCut: nothing, onRestore: nothing, onReassign: nothing, onSplit: nothing };

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#x27;": "'" };
/** Without tags, but with cut words in [del] and added ones in [ins] */
const textOf = (html: string) => html.replace(/<button.*?<\/button>/g, "").replace(/<(\/?(?:del|ins))\b[^>]*>/g, "[$1]").replace(/<[^>]*>/g, "").replace(/&[^;]+;/g, (e) => ENTITIES[e] ?? e);
const marked = ({ type, text }: Segment) => (type === "kept" ? text : type === "cut" ? `[del]${text}[/del]` : `[ins]${text}[/ins]`);
/** The words of each line, by line id, without line numbers and buttons */
function shownLines(html: string) {
  return html.split(/<div data-line-id="/).slice(1).map((line) => [
    line.slice(0, line.indexOf('"')),
    textOf(line.slice(line.indexOf(">", line.indexOf("data-line-text")) + 1).replace(/<span class="[^"]*(?:select-none|not-italic text-xs)[^"]*".*$/, "")),
  ]);
}
const buttons = (html: string) => [...html.matchAll(/<button.*?<\/button>/g)].map(([b]) => /title="([^"]*)"/.exec(b)?.[1]);

test("a speech shows the words of the scene view, with every tool and in every view", { skip: skipWithoutTexts }, async () => {
  const random = randomFrom(5);
  let compared = 0;
  for (const id of ["MND", "Lr"]) {
    const play = await loadPlay(id);
    for (const scene of play.acts.flatMap((act) => act.scenes)) {
      const cut = makeCut({ lineCutMap: {}, speechEdits: {} });
      for (const unit of scene.units) {
        if (unit.type !== "speech") continue;
        if (random(6) === 0) cut.cutMap[unit.id] = "cut";
        const ops: EditOp[] = [];
        for (const { id: lineId, text } of unit.lines) {
          if (random(8) === 0) cut.lineCutMap![lineId] = "cut";
          if (text.length < 5 || random(3) > 0) continue;
          const start = random(text.length - 2);
          ops.push({ type: "cut", lineId, start, end: Math.min(text.length, start + 1 + random(12)) });
          ops.push({ type: "insert", lineId, offset: random(text.length), text: "added" });
        }
        if (ops.length) cut.speechEdits![unit.id] = { unitId: unit.id, ops };
      }
      for (const item of buildSceneView(scene, cut, play.castList)) {
        if (item.type !== "speech") continue;
        const inFull = item.lines.map((l) => [l.line.id, l.text ? l.segments.map(marked).join("") : l.line.text]);
        const tool = TOOLS[random(TOOLS.length)];
        assert.deepEqual(shownLines(render(item, cut, play, tool, "standard", EDITING)), inFull, `${id} ${item.id} with ${tool}`);
        assert.deepEqual(shownLines(render(item, cut, play, "none", "diff")), inFull, `${id} ${item.id} side by side`);
        const left = item.resolved.status === "cut" ? [] : item.lines.filter((l) => l.text).map((l) => [l.line.id, l.segments.filter((s) => s.type !== "cut").map((s) => s.text).join("")]);
        assert.deepEqual(shownLines(render(item, cut, play, "none", "clean")), left, `${id} ${item.id} clean`);
        if (item.resolved.status === "cut") assert.equal(render(item, cut, play, "none", "clean"), "", `${id} ${item.id}`);
        compared++;
      }
    }
  }
  assert.ok(compared > 1500, `${compared} speeches`);
});

const play = makePlay([[[makeDirection("in", "entrance", ["A", "B"]), makeSpeech("s1", "A", "one two|three four|five six"), makeSpeech("s2", "B", "seven")]]]);
const speech = (cut: Cut, id = "s1") =>
  buildSceneView(play.acts[0].scenes[0], cut, play.castList).find((i): i is ScriptSpeech => i.type === "speech" && i.id === id)!;

test("each tool has its own buttons, and a speech that is only shown has none", () => {
  const cut = makeCut({
    speechEdits: { s1: { unitId: "s1", ops: [{ type: "insert", lineId: "s1-l1", offset: 3, text: "and" }] } },
    speechReassignments: { s1: ["B"] },
  });
  const indent = "Add shared-verse indent (mark this as a shared metric line)";
  const split = "Split here — Part 1 ends at this line, Part 2 starts at the next";
  const expected: Record<EditTool, (string | undefined)[]> = {
    none: [],
    cut: ["Cut this speech"],
    insert: ["Remove this inserted word"],
    restore: ["Restore this speech"],
    "edit-sds": ["Add delivery note"],
    reassign: ["Click to edit speakers for this speech"],
    split: ["Merge Part 2 back into Part 1", indent, split, split, indent],
    "song-dance": [],
  };
  for (const tool of TOOLS) {
    assert.deepEqual(buttons(render(speech(cut), cut, play, tool, "standard", { ...EDITING, onMerge: nothing })), expected[tool], tool);
    for (const view of ["standard", "clean", "diff"] as const) {
      const html = render(speech(cut), cut, play, tool, view);
      assert.deepEqual(buttons(html), [], `${tool} ${view}`);
      assert.doesNotMatch(html, /cursor-/, `${tool} ${view}`);
    }
  }
  assert.deepEqual(buttons(render(speech(makeCut()), makeCut(), play, "restore", "standard", EDITING)), [], "nothing to restore");
});

test("the heading strikes the old speaker and adds the new one, and only strikes that of a cut speech", () => {
  const heading = (cut: Cut) => textOf(render(speech(cut), cut, play, "none", "standard").split("data-line-id")[0].replace(/<span[^>]*line-through[^>]*>([^<]*)/g, "-$1-"));
  assert.match(heading(makeCut()), /^A\(3L\)/);
  assert.match(heading(makeCut({ speechReassignments: { s1: ["B"] } })), /^-A-B\(3L\)/);
  assert.match(heading(makeCut({ speechReassignments: { s1: ["B"] }, cutMap: { s1: "cut" } })), /^-A-0 \/ 3L/);
  assert.match(heading(makeCut({ speechReassignments: { s1: ["A"] } })), /^A\(3L\)/, "saved by an older version, and what the play says");
});
