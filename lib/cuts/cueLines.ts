import type { CueEntry } from "@/types/cut";

/** The lines of an actor's speech in a cue script, each with whether it is sung. */
export function cueLines(entry: CueEntry): { text: string; isSong: boolean }[] {
  return entry.text.split("\n").map((text, i) => ({
    text,
    isSong: entry.songLines ? entry.songLines[i] : entry.isSong ?? false,
  }));
}

/** Every text on the page of a cue script, for Find: the name above an entry, and its words. Only speeches are shown line by line. */
export function cueTexts(entries: CueEntry[]): { id: string; text: string }[] {
  return entries.flatMap((entry, i) => [
    { id: `${i}-name`, text: entry.cueSpeakerName ?? entry.characterName ?? "" },
    ...(entry.type === "lines" ? cueLines(entry) : [entry]).map(({ text }, j) => ({ id: `${i}-${j}`, text })),
  ]);
}

/** Printed before a stage direction for a song or a dance */
export function directionMark(entry: CueEntry): string {
  return entry.isDance ? "⊛ " : entry.isSong ? "♪ " : "";
}
