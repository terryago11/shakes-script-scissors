import assert from "node:assert/strict";
import test from "node:test";
import { buildCueScript } from "@/lib/cuts/CueScriptBuilder";
import { buildEditIndex } from "@/lib/cuts/scriptIndex";
import { buildSceneView } from "@/lib/cuts/scriptView";
import { loadPlay, makeCut, PLAYS, skipWithoutTexts } from "./helpers";

test("nothing is cut in an uncut play, a speech without words included", { skip: skipWithoutTexts }, async () => {
  for (const { id } of PLAYS) {
    const play = await loadPlay(id);
    for (const scene of play.acts.flatMap((act) => act.scenes)) {
      const view = buildSceneView(scene, makeCut(), play.castList);
      const cutItems = view.filter((item) => item.type !== "divider" && item.resolved.status === "cut");
      assert.deepEqual(cutItems.map((item) => item.id), [], `${id} ${scene.id}`);
      assert.deepEqual(buildEditIndex(view, makeCut(), "restore"), [], `${id} ${scene.id}`);
    }
  }
  // Marina sings, and the text has no words for it
  const pericles = await loadPlay("Per");
  const scene = pericles.acts.flatMap((act) => act.scenes).find((s) => s.units.some((u) => u.id === "sp-2154"))!;
  const song = (cut = makeCut()) => {
    const item = buildSceneView(scene, cut, pericles.castList).find((i) => i.id === "sp-2154");
    return item?.type === "speech" && [item.speaker, item.deliveryNote, item.resolved.status];
  };
  assert.deepEqual(song(), ["Marina", "[sings]", "kept"]);
  assert.deepEqual(song(makeCut({ cutMap: { "sp-2154": "cut" } })), ["Marina", "[sings]", "cut"]);
  const { entries } = buildCueScript(pericles, makeCut(), { id: "a", name: "Ann", color: "" }, [{ characterId: "#Marina_Per", actorId: "a" }]);
  assert.ok(entries.some((e) => e.characterName === "Marina [sings]"));
});
