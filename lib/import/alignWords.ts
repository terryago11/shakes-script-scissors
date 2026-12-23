/**
 * Pairs the words of two versions of a text: a Word document and the play.
 *
 * It needs no headings, speaker labels or paragraphs to do so, which is why any layout of the
 * document works, and text that was moved is still found.
 */

export interface Word {
  /** Lower case, without accents, for comparing */
  text: string;
  /** Where the word stands in the text it came from */
  start: number;
  end: number;
}

/** Runs of letters. "oppressor's" is two words, so any style of apostrophe or hyphen compares equal. */
export function wordsIn(text: string): Word[] {
  return [...text.matchAll(/[\p{L}\p{M}]+/gu)].map((m) => ({
    text: m[0].normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(),
    start: m.index,
    end: m.index + m[0].length,
  }));
}

export interface Alignment {
  /** For each word of the document, its place in the play, or -1 */
  toPlay: Int32Array;
  /** For each word of the play, its place in the document, or -1 */
  toDocument: Int32Array;
}

/** Words of the document that have no partner in the play. */
export interface Gap {
  start: number;
  end: number;
  /** Words of the play without a partner that stand where this text should be */
  near: number[];
}

/** A phrase of this length that each text has once is taken to be the same phrase. */
const PHRASE = 6;
/** Longer stretches without one shared phrase are not from this play. */
const MAX_GAP = 1500;

export function findGaps({ toPlay, toDocument }: Alignment): Gap[] {
  const gaps: Gap[] = [];
  for (let start = 0; start < toPlay.length; start++) {
    if (toPlay[start] !== -1) continue;
    let end = start + 1;
    while (end < toPlay.length && toPlay[end] === -1) end++;

    const reach = 2 * (end - start) + 200;
    const unpaired = (from: number, step: 1 | -1) => {
      const found: number[] = [];
      for (let j = from; toDocument[j] === -1 && found.length < reach; j += step) found.push(j);
      return found;
    };
    const after = unpaired(start === 0 ? 0 : toPlay[start - 1] + 1, 1);
    const before = unpaired(end === toPlay.length ? toDocument.length - 1 : toPlay[end] - 1, -1).reverse();
    gaps.push({ start, end, near: [...new Set([...after, ...before])] });
    start = end;
  }
  return gaps;
}

function phrasesUsedOnce(words: string[]): Map<string, number> {
  const seen = new Map<string, number>();
  for (let i = 0; i + PHRASE <= words.length; i++) {
    const phrase = words.slice(i, i + PHRASE).join(" ");
    seen.set(phrase, seen.has(phrase) ? -1 : i);
  }
  return new Map([...seen].filter(([, i]) => i !== -1));
}

/**
 * `startsSpeech` tells which words of the play are the first of a speech, speaker's name included, and
 * `startsLine` which words of the document are the first of a paragraph or line.
 */
export function alignWords(document: string[], play: string[], startsSpeech: boolean[], startsLine: boolean[]): Alignment {
  const toPlay = new Int32Array(document.length).fill(-1);
  const toDocument = new Int32Array(play.length).fill(-1);
  const pair = (i: number, j: number) => {
    if (toPlay[i] !== -1 || toDocument[j] !== -1 || document[i] !== play[j]) return;
    toPlay[i] = j;
    toDocument[j] = i;
  };

  // Speeches can be missing from the document. When the next one there starts with the same words
  // as a missing one, those words belong to the speech that is there. So a match does not run on
  // into the next speech until every match has first grown back to the start of its own.
  // And in "My lord. | Lord Chamberlain", where the play has the name "CHAMBERLAIN", the second "Lord"
  // is not the end of the speech before. So what is before a speech must end where a line does.
  const inPlay = phrasesUsedOnce(play);
  for (const [phrase, i] of phrasesUsedOnce(document)) {
    const j = inPlay.get(phrase);
    if (j === undefined) continue;
    let length = 1;
    while (length < PHRASE && !startsSpeech[j + length]) length++;
    if (length < PHRASE && !startsLine[i + length]) continue;
    for (let k = 0; k < length; k++) pair(i + k, j + k);
  }
  const growBack = (acrossSpeeches: boolean) => {
    for (let i = document.length - 1; i > 0; i--) {
      if (toPlay[i] > 0 && (!startsSpeech[toPlay[i]] || (acrossSpeeches && startsLine[i]))) pair(i - 1, toPlay[i] - 1);
    }
  };
  growBack(false);
  for (let i = 0; i < document.length - 1; i++) {
    if (toPlay[i] !== -1 && toPlay[i] < play.length - 1) pair(i + 1, toPlay[i] + 1);
  }
  growBack(true);

  for (const gap of findGaps({ toPlay, toDocument })) {
    if (gap.end - gap.start <= MAX_GAP) pairLongestRuns(gap.start, gap.end, gap.near);
  }
  return { toPlay, toDocument };

  /** Pair the longest run of words the two sides share, then do the same on each side of it. */
  function pairLongestRuns(start: number, end: number, near: number[]) {
    let best = { length: 0, i: 0, n: 0 };
    let previous = new Int32Array(near.length + 1);
    for (let i = start; i < end; i++) {
      const current = new Int32Array(near.length + 1);
      for (let n = 0; n < near.length; n++) {
        if (document[i] !== play[near[n]]) continue;
        const isNewSpeech = startsSpeech[near[n]] && !startsLine[i];
        const length = (current[n + 1] = isNewSpeech ? 1 : previous[n] + 1);
        if (length > best.length) best = { length, i: i - length + 1, n: n - length + 1 };
      }
      previous = current;
    }
    // Two words are the same by chance about once in 50 tries, so a short run says little in a long gap
    if (best.length === 0 || 50 ** best.length < (end - start) * near.length) return;
    for (let k = 0; k < best.length; k++) pair(best.i + k, near[best.n + k]);
    pairLongestRuns(start, best.i, near.slice(0, best.n));
    pairLongestRuns(best.i + best.length, end, near.slice(best.n + best.length));
  }
}
