import assert from "node:assert/strict";
import test from "node:test";
import type { AddedWords, EditOp } from "@/types/edit";
import type { Cut } from "@/types/project";
import { applyEditsToLine, segmentsToText } from "@/lib/cuts/applyEdits";
import { applyCuts, removeWords, restoreUnits, setWords } from "@/lib/cuts/editCut";
import { allSpeeches, loadPlay, makeCut, makeSpeech, randomFrom, skipWithoutTexts } from "./helpers";

/** Edit a line the way the editor does, and read it. Words are typed where `at` is clicked, or at the end. */
type Step = { cut: string } | { type: string; at?: string } | { change: string; to: string } | { remove: string } | "restore all";

function read(text: string, ...steps: Step[]): string {
  const speech = makeSpeech("s", "A", text);
  const [line] = speech.lines;
  const opsOf = (cut: Cut) => cut.speechEdits?.s?.ops ?? [];
  const added = (cut: Cut, words: string) => opsOf(cut).find((op): op is AddedWords => op.type === "insert" && op.text === words)!;
  const place = (at: string) => {
    assert.ok(text.includes(at));
    return text.indexOf(at);
  };
  const cut = steps.reduce((was: Cut, step) => {
    if (step === "restore all") return restoreUnits(was, [speech], ["s"]);
    if ("cut" in step) {
      const op: EditOp = { type: "cut", lineId: line.id, start: place(step.cut), end: place(step.cut) + step.cut.length };
      return applyCuts(was, [speech], [], [{ unitId: "s", op }]);
    }
    if ("change" in step) return setWords(was, "s", line, added(was, step.change), step.to);
    if ("remove" in step) return removeWords(was, "s", added(was, step.remove));
    return setWords(was, "s", line, step.at === undefined ? text.length : place(step.at), step.type);
  }, makeCut());
  return segmentsToText(applyEditsToLine(line.id, text, opsOf(cut)));
}

test("words are typed where they are clicked", () => {
  const line = "To be, or not to be";
  assert.equal(read(line, { type: "Well,", at: "To" }), "Well, To be, or not to be");
  assert.equal(read(line, { type: " and ", at: "or" }), "To be, and or not to be");
  assert.equal(read(line, { type: "now" }), "To be, or not to be now");
  assert.equal(read(line, { type: "and", at: "or" }, { type: "yes", at: "or" }), "To be, and yes or not to be");
  assert.equal(read(line, { type: "  ", at: "or" }), line);
});

test("words in the place of cut words have the spaces of those", () => {
  assert.equal(read("To be, or not", { cut: "or" }, { type: "and", at: "or" }), "To be, and not");
  assert.equal(read("To be, or not", { cut: "or " }, { type: "and", at: "or" }), "To be, and not");
  assert.equal(read("To be, or not", { cut: " or" }, { type: "and", at: " or" }), "To be, and not");
  assert.equal(read("To be, or not", { cut: "To be, or not" }, { type: "I am", at: "To" }), "I am");
  assert.equal(read("A sailor’s wife", { cut: "sailor" }, { type: "tinker", at: "sailor" }), "A tinker’s wife");
  assert.equal(read("A sailor’s wife", { cut: "’s" }, { type: "and", at: "’s" }), "A sailor and wife");
  assert.equal(read("the sea-coal fire", { cut: "sea" }, { type: "salt", at: "sea" }), "the salt-coal fire");
  assert.equal(read("the sea-coal fire", { cut: "coal" }, { type: "salt", at: "coal" }), "the sea-salt fire");
  assert.equal(read("(foul, “fair”)", { cut: "foul" }, { type: "bright", at: "foul" }, { cut: "fair" }, { type: "dark", at: "fair" }), "(bright, “dark”)");
  assert.equal(read("The day—we come", { cut: "day" }, { type: "night", at: "day" }, { cut: "we" }, { type: "they", at: "we" }), "The night—they come");
});

test("a comma or full stop that is typed follows the word before", () => {
  assert.equal(read("So foul and fair", { type: ",", at: "and" }), "So foul, and fair");
  assert.equal(read("So foul and fair", { type: "; but", at: "and" }), "So foul; but and fair");
  assert.equal(read("So foul and fair", { type: "!" }), "So foul and fair!");
  assert.equal(read("So foul and fair", { type: "(", at: "foul" }, { type: ")", at: "and" }), "So (foul) and fair");
  assert.equal(read("So foul, and fair", { cut: "," }, { type: ";", at: "," }), "So foul; and fair");
  assert.equal(read("So foul and fair", { type: "most", at: "foul" }, { type: ",", at: "foul" }), "So most, foul and fair");
  assert.equal(read("So foul and fair", { type: "most", at: "foul" }, { change: "most", to: "," }), "So, foul and fair");
  assert.equal(read("the king crown", { type: "'s", at: "crown" }), "the king's crown");
  assert.equal(read("and ’tis done", { type: "’tis", at: "’tis" }), "and ’tis ’tis done");
});

test("cuts that come back do not run into the words typed in their place", () => {
  const restored = (line: string, cut: string, type: string) => read(line, { cut }, { type, at: cut }, "restore all");
  for (const cut of ["foul", "foul ", " foul"]) assert.equal(restored("So foul and fair", cut, "bright"), "So foul bright and fair");
  assert.equal(restored("A sailor’s wife", "sailor", "tinker"), "A sailor’s tinker wife");
  assert.equal(restored("The day—he comes", "day", "night"), "The day night—he comes");
});

test("changed words stay where they are", () => {
  const line = "So foul and fair";
  assert.equal(read(line, { type: "most", at: "foul" }, { cut: "foul" }, { type: "bright", at: "foul" }, { change: "most", to: "very" }), "So very bright and fair");
  assert.equal(read(line, { type: "A", at: "foul" }, { type: "B", at: "foul" }, { cut: "foul" }, { change: "A", to: "A2" }), "So A2 B and fair");
  assert.equal(read(line, { cut: "foul" }, { cut: " and" }, { type: "or", at: "and" }, { type: "bright", at: "foul" }), "So bright or fair");
  assert.equal(read(line, { type: "A", at: "foul" }, { type: "B", at: "foul" }, { remove: "A" }), "So B foul and fair");
});

test("words that are gone, or that do not change, change nothing", () => {
  const { lines: [line] } = makeSpeech("s", "A", "So foul");
  const cut = setWords(makeCut(), "s", line, 3, "most");
  const [words] = cut.speechEdits!.s.ops as AddedWords[];
  assert.equal(setWords(cut, "s", line, words, " most "), cut);
  assert.equal(setWords(cut, "s", line, words, " "), cut);
  assert.equal(removeWords(cut, "s", words).speechEdits, undefined);
  assert.equal(setWords(cut, "s", line, { ...words }, "very"), cut);
  assert.equal(removeWords(cut, "s", { ...words }), cut);
});

test("a cut with the spaces on both sides of its words does not join the words around it", () => {
  assert.equal(read("So foul and fair", { cut: " foul " }), "So and fair");
  assert.equal(read("So foul and fair", { cut: " foul and " }), "So fair");
  assert.equal(read("So foul and fair", { cut: " fou" }, { cut: "l " }), "So and fair");
  assert.equal(read("So foul and fair", { cut: " foul " }, { type: "bright", at: "foul" }), "So bright and fair");
  assert.equal(read("So foul and fair", { cut: "So foul " }), "and fair");
  // Inside a word, or a space alone, it may be meant to
  assert.equal(read("the unkindest cut", { cut: "kind" }), "the unest cut");
  assert.equal(read("the hand saw", { cut: " " }), "thehand saw");
});

test("random typing never joins two words, loses one or leaves a cut word behind", { skip: skipWithoutTexts }, async () => {
  const lines = allSpeeches(await loadPlay("Mac")).flatMap((s) => s.lines).filter((l) => /\S \S/.test(l.text));
  const wordsIn = (text: string) => text.match(/[\p{L}\p{N}’'-]+/gu) ?? [];
  for (let seed = 1; seed <= 3000; seed++) {
    const random = randomFrom(seed);
    const { text } = lines[random(lines.length)];
    const speech = makeSpeech("s", "A", text);
    const typed: string[] = [];
    const isWordStart = (i: number) => i === 0 || i === text.length || (/\S/.test(text[i]) && /\s/.test(text[i - 1]));
    const wordStarts = [...Array(text.length + 1).keys()].filter(isWordStart);
    const isKept = Array<boolean>(text.length).fill(true);
    let cut = makeCut();
    for (let step = 0; step < 8; step++) {
      const from = random(wordStarts.length - 1);
      if (random(2)) {
        // Whole words, with the space after them or not
        const [start, end] = [wordStarts[from], wordStarts[from + 1 + random(Math.min(3, wordStarts.length - 1 - from))]];
        const op: EditOp = { type: "cut", lineId: "s-l1", start, end: random(2) ? end : text.slice(0, end).trimEnd().length };
        isKept.fill(false, op.start, op.end);
        cut = applyCuts(cut, [speech], [], [{ unitId: "s", op }]);
      } else {
        typed.push(`typed${step}`);
        cut = setWords(cut, "s", speech.lines[0], random(2) ? wordStarts[from] : random(text.length + 1), typed.at(-1)!);
      }
    }
    const reads = (c: Cut) => segmentsToText(applyEditsToLine("s-l1", text, c.speechEdits?.s?.ops ?? []));
    const left = text.split("").map((char, i) => (isKept[i] || char === " " ? char : "")).join("");
    for (const [reading, uncut] of [[reads(cut), left], [reads(restoreUnits(cut, [speech], ["s"])), text]]) {
      const isTyped = (word: string) => typed.includes(word);
      assert.deepEqual(wordsIn(reading).filter((w) => !isTyped(w)), wordsIn(uncut), `seed ${seed}: ${reading}`);
      assert.deepEqual(wordsIn(reading).filter(isTyped).sort(), [...typed].sort(), `seed ${seed}: ${reading}`);
    }
  }
});

test("edits of older versions read as they did, but for words that a cut had joined", { skip: skipWithoutTexts }, async () => {
  const lines = allSpeeches(await loadPlay("TN")).flatMap((s) => s.lines).filter((l) => l.text);
  for (let seed = 1; seed <= 3000; seed++) {
    const random = randomFrom(seed);
    const { id, text } = lines[random(lines.length)];
    const ops = Array.from({ length: 1 + random(5) }, (): EditOp => {
      const at = random(text.length + 1);
      const space = at > 0 && text[at - 1] !== " " ? " " : "";
      if (random(2)) return { type: "insert", lineId: id, offset: at, text: `${space}${["most", ",", "’s", "—", "and yet"][random(5)]} ` };
      return { type: "cut", lineId: id, start: at, end: at + 1 + random(text.length) };
    });
    // Each edit at its own character, and nothing worked out. "_" is a cut space, and "#" any other cut character.
    const addedAt = (at: number) => ops.map((op) => (op.type === "insert" && op.offset === at ? op.text : "")).join("");
    const isCut = (at: number) => ops.some((op) => op.type === "cut" && op.start <= at && at < op.end);
    const struck = (char: string) => char.replace(/\s/, "_").replace(/[^_]/, "#");
    const saved = [...Array(text.length + 1).keys()].map((i) => addedAt(i) + (isCut(i) ? struck(text.charAt(i)) : text.charAt(i))).join("");
    const reading = saved.replace(/(?<=[^\s_#])_+#[_#]*_(?=[^\s_#])/g, " ").replace(/[_#]/g, "");
    assert.equal(segmentsToText(applyEditsToLine(id, text, ops)), reading, `seed ${seed}`);
  }
});
