import assert from "node:assert/strict";
import test from "node:test";
import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { buildPresence } from "@/lib/cuts/presence";
import { addSceneSplit, buildSceneEntries } from "@/lib/cuts/SceneSubdivisionUtils";
import { getEffectiveSceneOrder } from "@/lib/project/projectUtils";
import { loadPlay, makeCut, makePlay, makeSpeech, PLAYS, randomFrom, skipWithoutTexts } from "./helpers";

const scenesOf = (play: Play) => play.acts.flatMap((act) => act.scenes);

/** What the Presence chart shows */
function presence(play: Play, cut: Cut) {
  const byId = new Map(scenesOf(play).map((scene) => [scene.id, scene]));
  const entries = getEffectiveSceneOrder(play, cut).flatMap((id) => buildSceneEntries(byId.get(id)!, cut, play));
  const { lineCounts } = computeCuts(play, cut, [], []);
  return { entries, lineCounts, ...buildPresence(play, entries, lineCounts.byUnit) };
}

test("a moved scene takes its speeches along and gives its act a second heading", () => {
  const play = makePlay([
    [[makeSpeech("a", "A", "one|two")], [makeSpeech("b", "B", "one|two|three")]],
    [[makeSpeech("c", "A", "one")], [makeSpeech("d", "B", "one|two")]],
  ]);
  const { scenes, acts, totalLines } = presence(play, makeCut({ sceneOrder: ["1.1", "2.1", "1.2", "2.2"], cutMap: { b: "cut" } }));
  assert.deepEqual(scenes.flatMap((s) => s.bars.map((b) => [b.id, b.start, b.lines, b.keptLines])), [["a", 0, 2, 2], ["c", 2, 1, 1], ["b", 3, 3, 0], ["d", 6, 2, 2]]);
  assert.deepEqual(acts.map((a) => [a.act.title, a.start, a.lines]), [["Act 1", 0, 2], ["Act 2", 2, 1], ["Act 1", 3, 3], ["Act 2", 6, 2]]);
  assert.equal(totalLines, 8);
});

test("in every play each speech stands under the heading of its act, also when scenes are divided or moved", { skip: skipWithoutTexts }, async () => {
  for (const { id } of PLAYS) {
    const play = await loadPlay(id);
    const random = randomFrom(id.length + play.castList.length);
    const order = scenesOf(play).map((scene) => scene.id);
    order.splice(random(order.length), 0, ...order.splice(random(order.length), 1));
    const divided = scenesOf(play).reduce((cut, { id: sceneId, units }) =>
      addSceneSplit(cut, sceneId, units, { id: `split-${sceneId}`, afterUnitId: units[random(units.length)].id }), makeCut());
    for (const cut of [makeCut(), divided, { ...divided, sceneOrder: order }]) {
      const { scenes, acts, totalLines, entries, lineCounts } = presence(play, cut);
      assert.equal(totalLines, lineCounts.total.original, id);
      const speeches = entries.flatMap((e) => e.units.filter((u) => lineCounts.byUnit[u.id]?.lines.original > 0).map((u) => u.id));
      assert.deepEqual(scenes.flatMap((s) => s.bars.map((bar) => bar.id)), speeches, `${id}: every speech with lines once, in playing order`);
      let end = 0;
      for (const bar of scenes.flatMap((s) => s.bars)) {
        assert.equal(bar.start, end, `${id}: ${bar.id} follows the speech before it`);
        end += bar.lines;
        const heading = acts.find((a) => a.start <= bar.start && end <= a.start + a.lines);
        assert.ok(heading && bar.sceneLabel.startsWith(heading.act.title), `${id}: ${bar.id} is under its act`);
      }
      if (!cut.sceneOrder) assert.deepEqual(acts.map((a) => a.act), play.acts, `${id}: one heading for each act`);
      assert.equal(acts.reduce((sum, a) => { assert.equal(a.start, sum); return sum + a.lines; }, 0), totalLines, `${id}: no gaps`);
    }
  }
});
