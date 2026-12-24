import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import InsertedSDBlock from "@/components/ScriptEditor/InsertedSDBlock";
import StageDirectionBlock from "@/components/ScriptEditor/StageDirectionBlock";
import { buildSceneView, type ScriptDirection } from "@/lib/cuts/scriptView";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import type { EditTool } from "@/lib/ui/EditModeContext";
import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import { loadPlay, makeCut, makeDirection, makePlay, makeSpeech, randomFrom, skipWithoutTexts } from "./helpers";
import { buttons, renderBlock, textOf, TOOLS, type ViewMode } from "./renderBlock";

const nothing = () => {};

/** The HTML of a direction, as the script page draws it, or only to read as side by side does */
function render(item: ScriptDirection, cut: Cut, { castList }: Play, tool: EditTool, view: ViewMode, canChange: boolean) {
  const block = item.resolved.isInsertion
    ? createElement(InsertedSDBlock, { item, castList, characterAliases: cut.characterAliases, ...(canChange && { onRestore: nothing, onRemove: nothing, onEdit: nothing }) })
    : createElement(StageDirectionBlock, { item, cut, castList, ...(canChange && { onCut: nothing, onRestore: nothing }) });
  return renderBlock(block, tool, view);
}

const directions = (play: Play, cut: Cut) => play.acts.flatMap((act) => act.scenes)
  .flatMap((scene) => buildSceneView(scene, cut, play.castList)).filter((item): item is ScriptDirection => item.type === "stage");

test("a direction shows the words, signs and characters of the scene view", { skip: skipWithoutTexts }, async () => {
  const play = await loadPlay("MND");
  const random = randomFrom(9);
  const someone = () => play.castList[random(8)].id;
  const flags = () => ({ isSong: random(2) === 0, isDance: random(2) === 0 });
  const cut = { ...makeCut(), sdTextEdits: {}, sdFlagOverrides: {}, stageDirectionEdits: {}, insertedSDs: {}, characterAliases: { [play.castList[0].id]: "Zed" } } as
    Cut & Required<Pick<Cut, "sdTextEdits" | "sdFlagOverrides" | "stageDirectionEdits" | "insertedSDs">>;
  for (const { id, type } of play.acts.flatMap((act) => act.scenes).flatMap((scene) => scene.units)) {
    if (random(6) === 0) cut.cutMap[id] = "cut";
    if (random(4) === 0) {
      const stageType = (["entrance", "exit", "business"] as const)[random(3)];
      cut.insertedSDs[`new-${id}`] = { id: `new-${id}`, afterUnitId: id, text: "Bell & <drum>.", characters: [someone()], stageType, ...flags() };
      if (random(5) === 0) cut.cutMap[`new-${id}`] = "cut";
    }
    if (type !== "stage") continue;
    if (random(3) === 0) cut.sdTextEdits[id] = "Changed.";
    if (random(3) === 0) cut.sdFlagOverrides[id] = flags();
    if (random(3) === 0) cut.stageDirectionEdits[id] = [someone(), someone()];
  }
  const shown = directions(play, cut);
  assert.ok(shown.length > 200, `${shown.length} directions`);
  for (const item of shown) {
    const { status, isInsertion, characters, unit } = item.resolved;
    const isCut = status === "cut";
    const signs = item.isSong && item.isDance ? "♪⊛ " : item.isSong ? "♪ " : item.isDance ? "⊛ " : "";
    const moves = !isCut && (unit.stageType === "entrance" || unit.stageType === "exit");
    const names = moves ? characters.map((id) => resolveCharacterName(id, cut.characterAliases, play.castList)).join("") : "";
    const badge = isInsertion ? "inserted" : item.isEdited && !isCut ? "edited" : "";
    for (const view of ["standard", "clean", "diff"] as const) {
      const html = render(item, cut, play, "none", view, view === "standard");
      // The clean view marks no changes, and gives no names below an added direction
      const expected = view !== "clean" ? badge + signs + item.text + names : signs + item.text + (isInsertion ? "" : names);
      assert.equal(textOf(html), expected, `${item.id} ${view}`);
      assert.equal(html.includes("line-through"), isCut, `${item.id} ${view}`);
    }
  }
});

test("each tool has its own buttons on a direction, and one that is only shown has none", () => {
  const play = makePlay([[[makeDirection("in", "entrance", ["A", "B"]), makeSpeech("s1", "A", 5), makeSpeech("s2", "B", 5)]]]);
  const cut = makeCut({
    stageDirectionEdits: { in: ["A"] },
    sdTextEdits: { in: "Enter A." },
    insertedSDs: { new: { id: "new", afterUnitId: "s1", text: "Bell.", characters: [], stageType: "business" } },
  });
  const [printed, added] = directions(play, cut);
  const forPrinted: Partial<Record<EditTool, string[]>> = {
    restore: ["Restore original stage direction text"],
    "edit-sds": ["Edit stage direction text", "Remove A from this entrance", "Restore B to this entrance", "Cut this stage direction entirely (use Restore tool or undo to recover)"],
    "song-dance": ["Mark as song", "Mark as dance"],
  };
  const forAdded: Partial<Record<EditTool, string[]>> = { "edit-sds": ["Edit this stage direction", "Remove this stage direction"] };
  for (const tool of TOOLS) {
    assert.deepEqual(buttons(render(printed, cut, play, tool, "standard", true)), forPrinted[tool] ?? [], tool);
    assert.deepEqual(buttons(render(added, cut, play, tool, "standard", true)), forAdded[tool] ?? [], tool);
    for (const item of [printed, added]) assert.deepEqual(buttons(render(item, cut, play, tool, "diff", false)), [], tool);
  }
  const struck = { ...cut, cutMap: { in: "cut", new: "cut" } } as Cut;
  for (const item of directions(play, struck)) {
    for (const tool of TOOLS) assert.deepEqual(buttons(render(item, struck, play, tool, "standard", true)), tool === "restore" ? ["Restore stage direction"] : [], `${item.id} ${tool}`);
  }
});
