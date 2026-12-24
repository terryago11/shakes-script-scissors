import { existsSync } from "node:fs";
import { countWords } from "@/lib/cuts/sceneUnits";
import type { ScriptItem } from "@/lib/cuts/scriptView";
import { fetchPlayXml, PLAYS } from "@/lib/folger/FolgerClient";
import { parseTei } from "@/lib/folger/TeiParser";
import type { CountPair } from "@/types/cut";
import type { Play, ScriptUnit, Speech, StageDirection } from "@/types/play";
import type { Actor, ActorAssignment, Cut } from "@/types/project";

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

/** Repeatable pseudo-random numbers, so a failure can be reproduced from its seed. */
export function randomFrom(seed: number) {
  let state = seed;
  return (max: number) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor((state / 2147483648) * max);
  };
}

export function makeCut(overrides: Partial<Cut> = {}): Cut {
  return { id: "cut", name: "Test cut", createdAt: "2026-01-01T00:00:00.000Z", cutMap: {}, ...overrides };
}

/** Everyone is cast, with three actors, so that an actor can have two speakers of one speech. For `computeCuts`. */
export function castOfThree(play: Play): [ActorAssignment[], Actor[]] {
  const actors = ["Ann", "Bo", "Cy"].map((name) => ({ id: name, name, color: "" }));
  return [play.castList.map(({ id }, i) => ({ characterId: id, actorId: actors[i % 3].id })), actors];
}

/** The lines and words of a scene, counted on its page and not by CutEngine */
export function countOnPage(view: ScriptItem[]): { lines: CountPair; wordsLeft: number } {
  // The parts of a line around a direction or a split are one line, unless their speakers differ
  const linesLeft = new Set<string>();
  let [printed, wordsLeft] = [0, 0];
  for (const item of view) {
    if (item.type !== "speech") continue;
    for (const { line, text, originalNumber } of item.lines) {
      printed = Math.max(printed, originalNumber ?? 0);
      if (text) linesLeft.add(`${line.id.split(":")[0]} ${[...item.resolved.speakers].sort()}`);
      wordsLeft += countWords(text);
    }
  }
  return { lines: { original: printed, afterCut: linesLeft.size }, wordsLeft };
}

export function allUnits(play: Play): ScriptUnit[] {
  return play.acts.flatMap((act) => act.scenes.flatMap((scene) => scene.units));
}

export function allSpeeches(play: Play): Speech[] {
  return allUnits(play).filter((unit): unit is Speech => unit.type === "speech");
}

/** A speech of `words` words by one or more characters, for plays small enough to check by hand. */
export function makeSpeech(id: string, characterIds: string | string[], words: string | number): Speech {
  const ids = [characterIds].flat();
  const texts = typeof words === "number" ? [Array(words).fill("word").join(" ")] : words.split("|");
  return {
    type: "speech", id, characterId: ids[0], characterIds: ids.length > 1 ? ids : undefined,
    characterName: ids[0], speakerTag: ids.join(" and "), lineCount: texts.length,
    lines: texts.map((text, i) => ({ id: `${id}-l${i + 1}`, ftln: i + 1, text })),
  };
}

export function makeDirection(id: string, stageType: StageDirection["stageType"], characters: string[] = []): StageDirection {
  return { type: "stage", id, text: `${id} ${stageType}`, characters, stageType };
}

/** Each act is a list of scenes, and each scene a list of units. Scenes are called "1.1", "1.2" and so on. */
export function makePlay(acts: ScriptUnit[][][]): Play {
  const units = acts.flat(2);
  const characterIds = new Set(units.flatMap((u) => (u.type === "speech" ? u.characterIds ?? [u.characterId] : u.characters)));
  return {
    id: "test", title: "Test Play",
    castList: [...characterIds].map((id) => ({ id, name: id })),
    acts: acts.map((scenes, a) => ({
      id: `${a + 1}`, number: a + 1, title: `Act ${a + 1}`,
      scenes: scenes.map((sceneUnits, s) => ({ id: `${a + 1}.${s + 1}`, number: s + 1, title: `Scene ${s + 1}`, units: sceneUnits })),
    })),
  };
}
