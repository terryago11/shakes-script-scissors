import type { CueEntry } from "@/types/cut";

/** The lines of an actor's speech in a cue script, each with whether it is sung. */
export function cueLines(entry: CueEntry): { text: string; isSong: boolean }[] {
  return entry.text.split("\n").map((text, i) => ({
    text,
    isSong: entry.songLines ? entry.songLines[i] : entry.isSong ?? false,
  }));
}

/** Printed before a stage direction for a song or a dance */
export function directionMark(entry: CueEntry): string {
  return entry.isDance ? "⊛ " : entry.isSong ? "♪ " : "";
}
