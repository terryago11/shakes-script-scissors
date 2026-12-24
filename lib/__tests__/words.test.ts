import assert from "node:assert/strict";
import test from "node:test";
import type { AddedWords, EditOp } from "@/types/edit";
import type { Line, Speech } from "@/types/play";
import type { Cut } from "@/types/project";
import { applyEditsToLine, nearestGap, segmentsToText } from "@/lib/cuts/applyEdits";
import { applyCuts, mergeSpeech, removeWords, restoreUnits, setWords, splitSpeech } from "@/lib/cuts/editCut";
import { expandScene } from "@/lib/cuts/expandUtils";
import { isResolvedSpeech, resolveUnits } from "@/lib/cuts/sceneUnits";
import { allSpeeches, loadPlay, makeCut, makeSpeech, randomFrom, skipWithoutTexts } from "./helpers";

/** Words are typed on or before the place `at`, or at the end of the line. */
type Step = { cut: string } | { type: string; at?: string } | { change: string; to: string } | { remove: string } | "restore all";

const opsOf = (cut: Cut) => cut.speechEdits?.s?.ops ?? [];
const segmentsOf = ({ id, text }: Line, cut: Cut) => applyEditsToLine(id, text, opsOf(cut));

/** Type words as the editor does: a click on a struck character replaces what is cut there. */
function typeAt(cut: Cut, line: Line, at: number, words: string): Cut {
  const isStruck = opsOf(cut).some((op) => op.type === "cut" && op.start <= at && at < op.end);
  return setWords(cut, "s", line, isStruck ? at + 0.5 : at, words);
}

function edit(speech: Speech, steps: Step[]): Cut {
  const [line] = speech.lines;
  const added = (cut: Cut, words: string) => opsOf(cut).find((op): op is AddedWords => op.type === "insert" && op.text === words)!;
  const place = (at: string) => {
    assert.ok(line.text.includes(at));
    return line.text.indexOf(at);
  };
  return steps.reduce((was: Cut, step) => {
    if (step === "restore all") return restoreUnits(was, [speech], ["s"]);
    if ("cut" in step) {
      const op: EditOp = { type: "cut", lineId: line.id, start: place(step.cut), end: place(step.cut) + step.cut.length };
      return applyCuts(was, [speech], [], [{ unitId: "s", op }]);
    }
    if ("change" in step) return setWords(was, "s", line, added(was, step.change), step.to);
    if ("remove" in step) return removeWords(was, "s", added(was, step.remove));
    return typeAt(was, line, step.at === undefined ? line.text.length : place(step.at), step.type);
  }, makeCut());
}

/** Edit a line and read it. */
function read(text: string, ...steps: Step[]): string {
  const speech = makeSpeech("s", "A", text);
  return segmentsToText(segmentsOf(speech.lines[0], edit(speech, steps)));
}

/** What is left of each part of a speech. */
const partsOf = (speech: Speech, cut: Cut) =>
  resolveUnits(expandScene([speech], cut, []), cut).filter(isResolvedSpeech).map((part) => part.keptLines.map((l) => l.text).join(" | "));

test("words are typed where they are clicked", () => {
  const line = "To be, or not to be";
  assert.equal(read(line, { type: "Well,", at: "To" }), "Well, To be, or not to be");
  assert.equal(read(line, { type: " and ", at: "or" }), "To be, and or not to be");
  assert.equal(read(line, { type: "now" }), "To be, or not to be now");
  assert.equal(read(line, { type: "and", at: "or" }, { type: "yes", at: "or" }), "To be, and yes or not to be");
  assert.equal(read(line, { type: "  ", at: "or" }), line);
});

test("words go before the punctuation behind a word, or after it, whichever is nearer to the click", () => {
  /** Click in a line at "|" and type */
  const click = (marked: string, words = "sharp") => {
    const at = marked.indexOf("|");
    const speech = makeSpeech("s", "A", marked.replace("|", ""));
    const [line] = speech.lines;
    return segmentsToText(segmentsOf(line, typeAt(makeCut(), line, nearestGap(line.text, at), words)));
  };
  for (const at of ["ni|ne.", "nin|e.", "nine|."]) assert.equal(click(`the hour of ${at}`), "the hour of nine sharp.");
  assert.equal(click("the hour of nine.|"), "the hour of nine. sharp");
  assert.equal(click("the hour of |nine."), "the hour of sharp nine.");
  assert.equal(click("To be|, or not", "alive"), "To be alive, or not");
  for (const at of ["To be,| or not", "To be, |or not"]) assert.equal(click(at, "alive"), "To be, alive or not");
  assert.equal(click("the king|, and"), "the king sharp, and");
  assert.equal(click("the king|, and", "’s"), "the king’s, and");
  assert.equal(click("“Nine|,” he said"), "“Nine sharp,” he said");
  assert.equal(click("“|Nine,” he said", "At"), "“At Nine,” he said");
  assert.equal(click("|“Nine,” he said", "At"), "At “Nine,” he said");
  assert.equal(click("the day|—we come", "now"), "the day now—we come");
  assert.equal(click("the day—|we come", "now"), "the day—now we come");
  // "’" can belong to the word
  assert.equal(click("the lovers’| death"), "the lovers’ sharp death");
  assert.equal(click("’|Tis now"), "sharp ’Tis now");
});

test("words before a full stop stay there when the word is cut, comes back or begins a new part", () => {
  const line = "So foul. And fair";
  const at = { type: "now", at: ". And" };
  assert.equal(read(line, at), "So foul now. And fair");
  assert.equal(read(line, at, { cut: "foul" }), "So now. And fair");
  assert.equal(read(line, { cut: "foul" }, at), "So now. And fair");
  assert.equal(read(line, at, { cut: "foul." }), "So now And fair");
  assert.equal(read(line, at, { cut: "foul" }, { type: "bright", at: "foul" }), "So bright now. And fair");
  assert.equal(read(line, at, { cut: "foul." }, "restore all"), "So foul now. And fair");
  assert.equal(read(line, at, { change: "now", to: "," }), "So foul,. And fair");
});

test("words can still go before a mark that took the place of the printed one", () => {
  const line = "So foul. And fair";
  const now = { type: "now", at: ". And" };
  /** Replace the full stop, then click behind "foul" */
  const replaced = (mark: string, ...steps: Step[]) => {
    const speech = makeSpeech("s", "A", line);
    const cut = edit(speech, [{ cut: "." }, { type: mark, at: "." }]);
    const typed = setWords(cut, "s", speech.lines[0], line.indexOf("."), "now");
    return [cut, typed, ...(steps.length ? [restoreUnits(typed, [speech], ["s"])] : [])].map((c) => segmentsToText(segmentsOf(speech.lines[0], c)));
  };
  assert.deepEqual(replaced("!"), ["So foul! And fair", "So foul now! And fair"]);
  assert.deepEqual(replaced("—"), ["So foul— And fair", "So foul now— And fair"]);
  assert.deepEqual(replaced("!", "restore all").at(-1), "So foul now.! And fair");
  assert.equal(read(line, { cut: "." }, { type: "—", at: "." }, "restore all"), "So foul.— And fair");
  assert.equal(read("the wife’s day", { cut: "’s" }, { type: ",", at: "’s" }), "the wife, day");
  assert.equal(read(line, now, { cut: "." }, { type: "!", at: "." }), "So foul now! And fair");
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
  assert.equal(read("The day—we come", { cut: "day—" }, { type: "night—", at: "day—" }), "The night—we come");
  assert.equal(read("The day—we come", { cut: "day—" }, { type: "night", at: "day—" }), "The night we come");
});

test("words of their own stay apart from what is left of the word beside them", () => {
  assert.equal(read("’Tis said they eat", { type: "Yes,", at: "’Tis" }, { cut: "’T" }), "Yes, is said they eat");
  assert.equal(read("Let your Highness", { type: "speak" }, { cut: "ness" }), "Let your High speak");
  assert.equal(read("the old sea-coal fire", { type: "black", at: "sea" }, { cut: "sea-" }), "the old black coal fire");
  assert.equal(read("the unkind day", { cut: "un" }, { type: "man", at: "un" }), "the mankind day", "in the place of a part of a word");
});

test("words in the place of cut words stand before all that was added after those", () => {
  const line = "So foul and fair";
  for (const cut of ["foul", "foul "]) {
    assert.equal(read(line, { type: ",", at: "and" }, { cut }, { type: "bright", at: "foul" }), "So bright, and fair");
    assert.equal(read(line, { type: "very", at: "and" }, { cut }, { type: "bright", at: "foul" }), "So bright very and fair");
  }
  assert.equal(read(line, { type: "very", at: "and" }, { cut: "foul and" }, { type: "bright", at: "foul" }), "So bright very fair");
  assert.equal(read(line, { type: "very", at: "and" }, { cut: "foul and" }, { type: "or", at: "and" }), "So very or fair");
  assert.equal(read(line, { cut: "foul" }, { type: "bright", at: "foul" }, { type: ",", at: "and" }, { remove: "bright" }, { type: "dark", at: "foul" }), "So dark, and fair");
  assert.equal(read(line, { cut: "foul" }, { type: "bright", at: "foul" }, { type: "and", at: "foul" }, { type: "clear", at: "foul" }, { change: "and", to: "," }), "So bright, clear and fair");
  assert.equal(read("This is the sergeant", { type: "now" }, { cut: "sergeant" }, { type: "captain", at: "sergeant" }), "This is the captain now");
  assert.equal(read("the king crown", { type: "’s", at: "crown" }, { cut: "king" }, { type: "queen", at: "king" }), "the queen’s crown");
  assert.equal(read("fair a day", { type: "is", at: "a day" }, { cut: "a day" }, { type: "the day", at: "a day" }), "fair is the day");
});

test("a comma or full stop that is typed follows the word before", () => {
  assert.equal(read("So foul and fair", { type: ",", at: "and" }), "So foul, and fair");
  assert.equal(read("So foul and fair", { type: "; but", at: "and" }), "So foul; but and fair");
  assert.equal(read("So foul and fair", { type: "!" }), "So foul and fair!");
  assert.equal(read("So foul and fair", { type: "(", at: "foul" }, { type: ")", at: "and" }), "So (foul) and fair");
  assert.equal(read("So foul, and fair", { cut: "," }, { type: ";", at: "," }), "So foul; and fair");
  assert.equal(read("So foul and fair", { type: "most", at: "foul" }, { type: ",", at: "foul" }), "So most, foul and fair");
  assert.equal(read("So foul and fair", { type: "most", at: "foul" }, { change: "most", to: "," }), "So, foul and fair");
  assert.equal(read("So foul and fair", { type: "A", at: "and" }, { type: "B", at: "and" }, { change: "A", to: "," }), "So foul, B and fair");
  assert.equal(read("So foul and fair", { type: "A", at: "and" }, { type: "B", at: "and" }, { change: "B", to: "," }), "So foul A, and fair");
  assert.equal(read("the king crown", { type: "'s", at: "crown" }), "the king's crown");
  assert.equal(read("and ’tis done", { type: "’tis", at: "’tis" }), "and ’tis ’tis done");
});

test("cuts that come back do not run into the words typed in their place", () => {
  const restored = (line: string, cut: string, type: string) => read(line, { cut }, { type, at: cut }, "restore all");
  for (const cut of ["foul", "foul ", " foul"]) assert.equal(restored("So foul and fair", cut, "bright"), "So foul bright and fair");
  assert.equal(restored("A sailor’s wife", "sailor", "tinker"), "A sailor’s tinker wife");
  assert.equal(restored("The day—he comes", "day", "night"), "The day night—he comes");
  assert.equal(restored("The day—he comes", "day—", "night"), "The day—night he comes");
  assert.equal(restored("fair is I say", "I", "we"), "fair is I we say");
  assert.equal(read("fair is I say", { cut: "I" }, { type: "we", at: "I" }, "restore all", { change: "we", to: "," }), "fair is I, say");
  assert.equal(read("So foul and fair", { type: ",", at: "and" }, { cut: "foul" }, { type: "bright", at: "foul" }, "restore all"), "So foul bright, and fair");
});

test("a cut with the spaces on both sides of its words does not join the words around it", () => {
  assert.equal(read("So foul and fair", { cut: " foul " }), "So and fair");
  assert.equal(read("So foul and fair", { cut: " foul and " }), "So fair");
  assert.equal(read("So foul and fair", { cut: " fou" }, { cut: "l " }), "So and fair");
  assert.equal(read("So foul and fair", { cut: " foul " }, { type: "bright", at: "foul" }), "So bright and fair");
  assert.equal(read("So foul and fair", { cut: "So foul " }), "and fair");
  assert.equal(read("thunder, lightning, or in rain", { cut: ", or " }), "thunder, lightning in rain");
  assert.equal(read("called to Forres?— What are these", { cut: "?— What " }), "called to Forres are these");
  assert.equal(read("thunder, lightning", { cut: ", " }), "thunder lightning");
  // Inside a word, or a space alone, it may be meant to
  assert.equal(read("the unkindest cut", { cut: "kind" }), "the unest cut");
  assert.equal(read("the hand saw", { cut: " " }), "thehand saw");
});

test("the second part of a speech begins with the word that was clicked", () => {
  /** Click on the last place in the line as shown that has `at` */
  const split = (text: string, at: string, ...steps: Step[]) => {
    const speech = makeSpeech("s", "A", text);
    const cut = edit(speech, steps);
    const shown = segmentsOf(speech.lines[0], cut).map((segment) => segment.text).join("");
    assert.ok(shown.includes(at), shown);
    const divided = splitSpeech(cut, speech, "s", 0, shown.lastIndexOf(at) + at.length - 1);
    const joined = mergeSpeech(divided, speech, "s:s2");
    assert.deepEqual(partsOf(speech, joined), partsOf(speech, cut));
    assert.deepEqual(partsOf(speech, restoreUnits(joined, [speech], ["s"])), partsOf(speech, restoreUnits(cut, [speech], ["s"])));
    return partsOf(speech, divided).join(" / ");
  };
  const line = "So foul and fair";
  assert.equal(split(line, "and"), "So foul / and fair");
  assert.equal(split(line, "and", { type: "very", at: "and" }), "So foul very / and fair");
  assert.equal(split(line, "very", { type: "very", at: "and" }), "So foul / very and fair");
  assert.equal(split(line, "B", { type: "A", at: "and" }, { type: "B", at: "and" }), "So foul A / B and fair");
  assert.equal(split(line, "or", { cut: "and" }, { type: "or", at: "and" }), "So foul / or fair");
  assert.equal(split(line, "and", { cut: "and" }, { type: "or", at: "and" }), "So foul / or fair");
  assert.equal(split(line, "or", { type: "very", at: "and" }, { cut: "and" }, { type: "or", at: "and" }), "So foul very / or fair");
  assert.equal(split(line, "fair", { cut: "and" }, { type: "or", at: "and" }), "So foul or / fair");
  assert.equal(split(line, "and", { type: ",", at: "and" }), "So foul, / and fair");
  assert.equal(split(line, ",", { type: ",", at: "and" }), "So / foul, and fair");
  assert.equal(split(line, "bright", { cut: "foul and" }, { type: "bright", at: "foul" }), "So / bright fair");
  assert.equal(split("A sailor’s wife", "’s", { cut: "sailor" }, { type: "tinker", at: "sailor" }), "A / tinker’s wife");
  assert.equal(split("the unkind day", "kind", { cut: "un" }), "the / kind day");
  assert.equal(split("the sergeant", "captain", { cut: "sergeant" }, { type: "captain", at: "sergeant" }), "the / captain");
  assert.equal(split("the king’s crown", "and", { cut: "’s" }, { type: "and", at: "’s" }), "the king / and crown");
  assert.equal(split("The day—we come", "and", { cut: "—" }, { type: "and", at: "—" }), "The / day and we come");
  // Words before a full stop belong to the word that has it
  const now = { type: "just now", at: ". And" };
  for (const at of ["just", "now", "foul"]) assert.equal(split("So foul. And fair", at, now), "So / foul just now. And fair");
  assert.equal(split("So foul. And fair", "And", now), "So foul just now. / And fair");
  // Words that were typed together
  const stars = { type: "bright shining star", at: "and" };
  assert.equal(split(line, "bright", stars), "So foul / bright shining star and fair");
  assert.equal(split(line, "shining", stars), "So foul bright / shining star and fair");
  assert.equal(split(line, "star", { cut: "foul and" }, { ...stars, at: "foul" }), "So bright shining / star fair");
  // Where a part would have no word of the play, nothing happens
  assert.equal(split(line, "So", { type: "Well", at: "So" }), "Well So foul and fair");
  assert.equal(split(line, "now", { type: "now" }), "So foul and fair now");
});

test("a split between words that were typed inside a struck word leaves that word whole", () => {
  const split = (text: string, at = "nquo") => {
    const speech = makeSpeech("s", "A", text);
    const cut = edit(speech, [{ cut: "Banquo" }, { type: "the King", at }]);
    const shown = segmentsOf(speech.lines[0], cut).map((segment) => segment.text).join("");
    const divided = splitSpeech(cut, speech, "s", 0, shown.indexOf("King"));
    const printed = expandScene([speech], divided, []).flatMap((unit) => (unit.type === "speech" ? unit.lines.map((l) => l.text) : []));
    return [partsOf(speech, divided).join(" / "), printed.join(" / ")];
  };
  assert.deepEqual(split("Is Banquo’s then"), ["Is the / King’s then", "Is / Banquo’s then"]);
  assert.deepEqual(split("Banquo has gone"), ["the / King has gone", "Banquo / has gone"]);
  assert.deepEqual(split("Is Banquo. Go", ". Go"), ["Is the / King. Go", "Is / Banquo. Go"], "typed before the full stop");
});

test("a struck word goes to the part of the word that took its place", () => {
  const speech = makeSpeech("s", "A", "So foul and fair");
  const cut = edit(speech, [{ type: "very", at: "and" }, { cut: "foul and" }, { type: "or", at: "and" }]);
  const parts = (shownAt: number) => {
    const divided = splitSpeech(cut, speech, "s", 0, shownAt);
    return partsOf(speech, restoreUnits(divided, expandScene([speech], divided, []), ["s", "s:s2"]));
  };
  assert.equal(segmentsOf(speech.lines[0], cut).map((s) => s.text).join(""), "So foul veryand or fair");
  assert.deepEqual(parts(8), ["So foul", "very and or fair"]);
  assert.deepEqual(parts(12), ["So foul very", "and or fair"]);
  assert.deepEqual(parts(16), ["So foul very", "and or fair"]);
});

test("words of older versions keep a space on each side when they come to the end of a part", () => {
  const speech = makeSpeech("s", "A", "So foul and fair");
  const saved = makeCut({ speechEdits: { s: { unitId: "s", ops: [{ type: "insert", lineId: "s-l1", offset: 8, text: "very " }] } } });
  const divided = splitSpeech(saved, speech, "s", 0, "So foul very ".length);
  assert.deepEqual(partsOf(speech, divided), ["So foul very", "and fair"]);
  assert.deepEqual(partsOf(speech, mergeSpeech(divided, speech, "s:s2")), ["So foul very and fair"]);
  assert.deepEqual(partsOf(speech, splitSpeech(saved, speech, "s", 0, "So foul ".length)), ["So foul", "very and fair"]);
});

test("words typed on a speech or a line that is cut as a whole take its place", () => {
  const speech = makeSpeech("s", "A", "one two|three four|five");
  speech.lines[1].stageNote = "To B";
  speech.lines[1].stageNotePre = "two and a half";
  const other = makeSpeech("t", "B", "six");
  const units = (cut: Cut) => expandScene([speech, other], cut, []);
  const heard = (cut: Cut) => resolveUnits(units(cut), cut).filter(isResolvedSpeech).map((r) => `${r.unit.id}: ${r.keptLines.map((l) => l.text).join(" | ")}`);
  const type = (cut: Cut, unitId: string, lineId: string, text: string) =>
    applyCuts(cut, units(cut), [], [{ unitId, op: { type: "insert", lineId, offset: 4.5, text } }]);

  const whole = applyCuts(setWords(makeCut(), "s", speech.lines[0], 0, "zero"), units(makeCut()), ["s", "s:sn1", "t"]);
  assert.deepEqual(heard(whole), ["s: ", "s:sn1: ", "t: "]);
  assert.deepEqual(heard(type(whole, "s", "s-l1", "ten")), ["s: ten", "s:sn1: ", "t: "]);
  assert.deepEqual(heard(type(whole, "s:sn1", "s-l3", "ten")), ["s: ", "s:sn1: ten", "t: "]);
  assert.deepEqual(heard(type(makeCut({ cutMap: { s: "cut" } }), "s", "s-l2", "ten")), ["s: ten", "s:sn1: ", "t: six"]);

  // Cut line by line in an older version, on both sides of the direction
  const byLine = makeCut({ lineCutMap: { "s-l2": "cut" } });
  assert.deepEqual(heard(byLine), ["s: one two", "s:sn1: five", "t: six"]);
  assert.deepEqual(heard(type(byLine, "s", "s-l2", "ten")), ["s: one two | ten", "s:sn1: five", "t: six"]);
  const restored = restoreUnits(type(whole, "s", "s-l1", "ten"), units(makeCut()), ["s", "s:sn1", "t"]);
  assert.deepEqual(heard(restored), ["s: one two ten | two and a half", "s:sn1: three four | five", "t: six"]);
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

test("random lines can be split at any word, joined and restored, and all of it keeps its order", { skip: skipWithoutTexts }, async () => {
  const lines = ["Mac", "TNK"].map(async (id) => allSpeeches(await loadPlay(id)).flatMap((s) => s.lines).filter((l) => /\S \S/.test(l.text)));
  const letters = (text: string) => text.replace(/\s+/g, "");
  // The space where the parts met comes back, also when it was cut together with a word
  const tidy = (text: string) => text.replace(/\s+/g, " ").replace(/ (?=[,’])|(?<=[(“‘]) /g, "").trim();
  let [splits, withWordAhead] = [0, 0];
  for (let seed = 1; seed <= 4000; seed++) {
    const random = randomFrom(seed);
    const from = await lines[seed % 2];
    const speech = makeSpeech("s", "A", from[random(from.length)].text);
    const [line] = speech.lines;
    const wordStarts = [...line.text.matchAll(/\S+/g)].map((m) => m.index);
    let cut = makeCut();
    let isInWord = false;
    for (let step = 0; step < 6; step++) {
      const at = wordStarts[random(wordStarts.length)];
      const words = [`typed${step}`, `typed${step}`, ",", "’s", "(", `dash${step}—`][random(6)];
      const added = opsOf(cut).filter((op) => op.type === "insert");
      if (random(3) === 0) {
        const end = line.text.indexOf(" ", at + random(12)) + random(2);
        cut = applyCuts(cut, [speech], [], [{ unitId: "s", op: { type: "cut", lineId: line.id, start: Math.max(at - random(2), 0), end: end > at ? end : line.text.length } }]);
      } else if (random(4) === 0 && added.length > 0) cut = setWords(cut, "s", line, added[random(added.length)], words);
      else {
        const place = random(2) ? at : nearestGap(line.text, at + /^\S*/.exec(line.text.slice(at))![0].length - 1);
        isInWord ||= /\S\S/.test(line.text.slice(Math.max(place - 1, 0), place + 1));
        cut = typeAt(cut, line, place, words);
      }
    }

    const segments = segmentsOf(line, cut);
    const reading = segmentsToText(segments);
    const shownAt = random(segments.reduce((sum, s) => sum + s.text.length, 0));
    const divided = splitSpeech(cut, speech, "s", 0, shownAt);
    if (divided === cut) continue;
    splits++;
    const message = `seed ${seed}: ${reading}`;
    const units = expandScene([speech], divided, []) as Speech[];
    const parts = units.map((unit) => segmentsToText(applyEditsToLine(unit.lines[0].id, unit.lines[0].text, divided.speechEdits?.[unit.id]?.ops ?? [])));
    assert.equal(letters(parts.join("")), letters(reading), message);

    // The word that was clicked, unless it was a struck one
    let shown = "";
    const clicked = segments.find((s) => (shown += s.text).length > shownAt)!;
    const before = segments.slice(0, segments.indexOf(clicked));
    if (clicked.type !== "cut" && !/\s/.test(shown[shownAt])) {
      const at = segmentsToText(before).length + shownAt - (shown.length - clicked.text.length);
      const word = /\S*$/.exec(reading.slice(0, at))![0] + /^\S*/.exec(reading.slice(at))![0];
      const begins = parts[1].trimStart().startsWith(word);
      // Words typed before a comma or behind a quote belong to the printed word that has it, and that one stays whole
      const [ahead] = parts[1].split(word);
      const printedAhead = ahead.replace(/(?:typed|dash)\d|’s(?!\p{L})/gu, " ").match(/[\p{L}\p{N}’'-]+/gu) ?? [];
      assert.ok(begins || (isInWord && ahead !== parts[1] && printedAhead.length <= 1), `${message}: ${parts[1]} begins with ${word}`);
      if (!begins) withWordAhead++;
    }

    const joined = mergeSpeech(divided, speech, "s:s2");
    assert.equal(tidy(segmentsToText(segmentsOf(line, joined))), tidy(reading), message);
    const restored = (was: Cut) => tidy(segmentsToText(segmentsOf(line, restoreUnits(was, [speech], ["s"]))));
    assert.equal(restored(joined), restored(cut), message);
  }
  assert.ok(splits > 2000, `${splits} splits`);
  assert.ok(withWordAhead > 20, `${withWordAhead} with words typed inside a printed word`);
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
    // Each edit at its own character, and nothing worked out. "_" is a cut space, "#" a cut letter, and "%" any other cut character.
    const addedAt = (at: number) => ops.map((op) => (op.type === "insert" && op.offset === at ? op.text : "")).join("");
    const isCut = (at: number) => ops.some((op) => op.type === "cut" && op.start <= at && at < op.end);
    const struck = (char: string) => char.replace(/\s/, "_").replace(/[\p{L}\p{N}]/u, "#").replace(/[^_#]/, "%");
    const saved = [...Array(text.length + 1).keys()].map((i) => addedAt(i) + (isCut(i) ? struck(text.charAt(i)) : text.charAt(i))).join("");
    const reading = saved.replace(/(?<=[^\s_#%])(?:%|[_#%]*_[#%])[_#%]*_(?=[^\s_#%])/g, " ").replace(/[_#%]/g, "");
    assert.equal(segmentsToText(applyEditsToLine(id, text, ops)), reading, `seed ${seed}`);
  }
});
