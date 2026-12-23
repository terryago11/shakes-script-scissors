import assert from "node:assert/strict";
import test from "node:test";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { buildCueScript } from "@/lib/cuts/CueScriptBuilder";
import { buildSceneView, type ScriptSpeech } from "@/lib/cuts/scriptView";
import type { EditOp } from "@/types/edit";
import type { Play, Speech } from "@/types/play";
import type { Cut } from "@/types/project";
import { loadPlay, makeCut, makeDirection, makePlay, makeSpeech, skipWithoutTexts } from "./helpers";

function cueScript(play: Play, characterId: string, cut: Cut = makeCut()) {
  return buildCueScript(play, cut, { id: "actor", name: "Actor", color: "#000" }, [{ characterId, actorId: "actor" }]).entries;
}

const summary = (entries: ReturnType<typeof cueScript>) => entries.map((e) => `${e.type}: ${e.text}`);

test("a cue is the end of the speech right before the actor's own", () => {
  const play = makePlay([[[
    makeSpeech("s1", "A", "this comes much too early"),
    makeSpeech("s2", "B", "the first line|and these three words"),
    makeSpeech("s3", "C", "my line"),
  ]]]);
  assert.deepEqual(summary(cueScript(play, "C")), ["cue: these three words", "lines: my line"]);
});

test("a cue skips what was cut and never comes from the scene before", () => {
  const play = makePlay([[
    [makeSpeech("s1", "B", "one two three"), makeSpeech("s2", "D", "never spoken now"), makeSpeech("s3", "C", "first")],
    [makeSpeech("s4", "C", "second")],
  ]]);
  assert.deepEqual(summary(cueScript(play, "C", makeCut({ cutMap: { s2: "cut" } }))), ["cue: one two three", "lines: first", "lines: second"]);
});

test("punctuation that a cut leaves behind goes with its words", () => {
  const play = makePlay([[[
    makeSpeech("s1", "B", "The guest of summer – “ O"), makeSpeech("s2", "D", "Unto our gentle senses.|I love you, sir."),
    makeSpeech("s3", "C", "my line"), makeSpeech("s4", "B", "[…]"),
  ]]]);
  const scene = play.acts[0].scenes[0];
  const cutWords = (lineId: string, end: number): EditOp => ({ type: "cut", lineId, start: 0, end });
  const withOps = (...ops: EditOp[]) => makeCut({ speechEdits: { s2: { unitId: "s2", ops } } });
  const lines = (cut: Cut) => buildSceneView(scene, cut, play.castList).flatMap((i) => (i.type === "speech" ? i.lines.map((l) => l.text) : []));

  const allWords = withOps(cutWords("s2-l1", 22), cutWords("s2-l2", 15));
  assert.deepEqual(lines(allWords), ["The guest of summer – “ O", "", "", "my line", "[…]"], "a line without words in the text stays");
  assert.deepEqual(summary(cueScript(play, "C", allWords)), ["cue: of summer – “ O", "lines: my line"]);
  assert.deepEqual(summary(cueScript(play, "D", allWords)), []);
  assert.equal(computeCuts(play, allWords, [], []).lineCounts.byCharacter.D.afterCut, 0);

  const [first, second] = (buildSceneView(scene, withOps(cutWords("s2-l1", 22)), play.castList)[1] as ScriptSpeech).lines;
  assert.deepEqual([first.keptNumber, first.segments.map((s) => s.type), second.keptNumber], [null, ["cut"], 2]);

  const replaced = withOps(cutWords("s2-l1", 23), { type: "insert", lineId: "s2-l1", offset: 23, text: "…" }, cutWords("s2-l2", 16));
  assert.deepEqual(lines(replaced).slice(1, 3), ["…", ""], "what the director wrote stays");
});

test("a cue script has the entrances and exits of the actor's group", { skip: skipWithoutTexts }, async () => {
  const play = await loadPlay("TNK");
  const directions = (characterId: string, sceneId: string) => cueScript(play, characterId)
    .flatMap((e) => (e.type === "stage" && e.sceneId === sceneId ? [e.text.split(/[,.;]/)[0]] : []));
  assert.deepEqual(directions("#COUNTRYMEN.0.1_TNK", "TNK-a2-s3"), ["Enter four Country people", "Arcite steps aside", "The four exit"]);
  assert.equal(directions("#KNIGHTS.PALAMON.0.1_TNK", "TNK-a5-s4")[0], "Enter Guard with Palamon and his Knights");
});

test("a cue script has the heading or the direction right above the actor's own words", { skip: skipWithoutTexts }, async () => {
  const followers = summary(cueScript(await loadPlay("Ham"), "#FOLLOWERS.LAERTES_Ham"));
  assert.deepEqual(followers.slice(-3), ["cue: to your eye.", "stage: A noise within:", "lines: “ Let her come in!”"]);
  const singer = summary(cueScript(await loadPlay("AYL"), "#LORDS.SENIOR.Amiens_AYL"));
  const at = singer.findIndex((entry) => entry.startsWith("lines: Blow, blow"));
  assert.equal(singer[at - 1], "stage: Song.");
  assert.match(singer[at - 2], /^cue: /);
  // "To Touchstone." stands between two lines of Celia's speech, and the first is cut
  const celia = summary(cueScript(await loadPlay("AYL"), "#Celia_AYL", makeCut({ cutMap: { "sp-0221-p0": "cut" } })));
  const wit = celia.findIndex((entry) => entry.startsWith("lines: How now, wit"));
  assert.deepEqual(celia.slice(wit - 2, wit), ["cue: of Nature’s wit.", "stage: To Touchstone."]);
});

test("a cue script follows reassigned and shared speeches", () => {
  const play = makePlay([[[makeSpeech("s1", "A", "a b c"), makeSpeech("s2", "B", "given away"), makeSpeech("s3", ["A", "C"], "said together")]]]);
  const cut = makeCut({ speechReassignments: { s2: ["C"] } });
  assert.deepEqual(summary(cueScript(play, "C", cut)), ["cue: a b c", "lines: given away", "lines: said together"]);
  assert.deepEqual(summary(cueScript(play, "B", cut)), []);
});

test("an actor is cued to enter", () => {
  const play = makePlay([[[makeSpeech("s1", "A", "here he comes"), makeDirection("d1", "entrance", ["C"]), makeSpeech("s2", "C", "hello")]]]);
  assert.deepEqual(summary(cueScript(play, "C")), ["cue: here he comes", "stage: d1 entrance", "lines: hello"]);
});

test("every cue in real plays matches the speech before it", { skip: skipWithoutTexts }, async () => {
  // A line that ends with a direction has its words before that
  const isWord = (part: string) => /[\p{L}\p{N}]/u.test(part);
  const words = (s: Speech) => {
    const parts = s.lines.flatMap((l) => [l.stageNotePre, l.text]).filter(Boolean).join(" ").split(/\s+/);
    while (!isWord(parts[0]) || parts.filter(isWord).length > 3) parts.shift();
    return parts.join(" ");
  };
  let checked = 0;
  for (const id of ["Ham", "MND", "Rom", "Mac", "TN"]) {
    const play = await loadPlay(id);
    const speeches = play.acts.flatMap((a) => a.scenes.flatMap((s) => s.units)).filter((u): u is Speech => u.type === "speech");
    // Only speeches whose text occurs once can be found again in the cue script
    const byText = new Map<string, number[]>();
    speeches.forEach((s, i) => {
      const text = s.lines.map((l) => l.text).join("\n");
      byText.set(text, [...(byText.get(text) ?? []), i]);
    });
    for (const { id: characterId } of play.castList) {
      const entries = cueScript(play, characterId);
      entries.forEach((entry, i) => {
        const at = byText.get(entry.text);
        if (entry.type !== "lines" || entries[i - 1]?.type !== "cue" || at?.length !== 1 || at[0] === 0) return;
        const previous = speeches[at[0] - 1];
        if (!previous.lines.length || (previous.characterIds ?? [previous.characterId]).includes(characterId)) return;
        checked++;
        assert.equal(entries[i - 1].text, words(previous), `${id}: cue for "${entry.text.slice(0, 40)}"`);
      });
    }
  }
  assert.ok(checked > 3000, `only ${checked} cues checked`);
});
