import { existsSync } from "node:fs";
import { fetchPlayXml, PLAYS } from "@/lib/folger/FolgerClient";
import { parseTei } from "@/lib/folger/TeiParser";
import type { Play, ScriptUnit, Speech } from "@/types/play";
import type { Cut } from "@/types/project";

export { PLAYS };

/** Reason to skip tests that read the play texts, or false when the submodule is checked out. */
export const skipWithoutTexts = existsSync("shakedracor/tei/hamlet.xml")
  ? false
  : "play texts missing: run `git submodule update --init`";

const cache = new Map<string, Promise<Play>>();

/** Parse a real play by its PLAYS id, e.g. "Ham". */
export function loadPlay(id: string): Promise<Play> {
  let play = cache.get(id);
  if (!play) {
    play = fetchPlayXml(id).then((xml) => parseTei(xml, id));
    cache.set(id, play);
  }
  return play;
}

export function makeCut(overrides: Partial<Cut> = {}): Cut {
  return { id: "cut", name: "Test cut", createdAt: "2026-01-01T00:00:00.000Z", cutMap: {}, ...overrides };
}

export function allUnits(play: Play): ScriptUnit[] {
  return play.acts.flatMap((act) => act.scenes.flatMap((scene) => scene.units));
}

export function allSpeeches(play: Play): Speech[] {
  return allUnits(play).filter((unit): unit is Speech => unit.type === "speech");
}
