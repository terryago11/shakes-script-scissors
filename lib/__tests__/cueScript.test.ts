import assert from "node:assert/strict";
import test from "node:test";
import { buildCueScript } from "@/lib/cuts/CueScriptBuilder";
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
  const words = (s: Speech) => s.lines.flatMap((l) => [l.stageNotePre, l.text]).filter(Boolean).join(" ").split(/\s+/).slice(-3).join(" ");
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
