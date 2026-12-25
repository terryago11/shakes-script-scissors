import type { Play } from "@/types/play";
import type { Cut, ProjectSettings } from "@/types/project";
import { getEffectiveSceneOrder } from "@/lib/project/projectUtils";
import { wholeSpeechId } from "./expandUtils";
import { buildSceneEntries } from "./SceneSubdivisionUtils";
import { isResolvedSpeech, LineCounter, resolveScene, type ResolvedSpeech, type ResolvedUnit } from "./sceneUnits";

export const DEFAULT_WPM = 135;

type Version = "cut" | "original";

/**
 * Who is on stage during one scene, in one version of the script. The rules, which
 * "Stage Time Engine" in docs/architecture.md explains:
 *   - entrance and exit directions bring people on and take them off;
 *   - whoever is in the scene with no entrance has been on since it started;
 *   - whoever has no exit stays until it ends.
 */
export class StageTracker {
  readonly onStage: Set<string>;
  private readonly voices: Set<string>;
  private readonly membersOf: Map<string, string[]>;
  private readonly takenOut: Set<string>;
  /** By exit direction: who stays when it names their group */
  private readonly staying: Map<string, (id: string, group: string) => boolean>;
  private speeches = 0;
  /** How many speeches had been spoken when a direction last named somebody */
  private readonly lastNamed = new Map<string, number>();

  /** "cut" follows the director's edits; "original" follows the uncut text */
  constructor(scene: readonly ResolvedUnit[], private readonly version: Version = "cut") {
    this.voices = offStageVoices(scene, version);
    const { assumed, membersOf, takenOut } = withoutEntrance(scene, version, this.voices);
    this.onStage = new Set(assumed);
    this.membersOf = membersOf;
    this.takenOut = takenOut;
    this.staying = whoStays(scene, version, this.voices);
  }

  /** Who speaks here though they left or have not come on yet, and no note says that they are heard from off stage */
  unannounced(speech: ResolvedSpeech): string[] {
    return this.voices.has(speech.unit.id) ? [] : speech.speakers.filter((id) => id && !this.onStage.has(id));
  }

  /**
   * Apply the next unit of the script. Returns who came on and who left because of it, and whom it
   * names although they are on already (an entrance) or gone already (an exit): the direction in
   * between is not written.
   */
  step(resolved: ResolvedUnit): { entered: string[]; left: string[]; unexpected: string[] } {
    if (isResolvedSpeech(resolved)) {
      if (isIn(resolved, this.version)) this.speeches++;
      return { entered: [], left: [], unexpected: [] };
    }
    const move = moveOf(resolved, this.version);
    const more = /\bmore\b/i.test(resolved.unit.text); // "Enter more Mariners"
    const isOn = (id: string) => this.onStage.has(id) || (move?.type === "exit" && [...this.onStage].some((other) => groupsOf(other).includes(id)));
    const unexpected = !move || more ? [] : move.characters.filter((id) =>
      isOn(id) === (move.type === "entrance") && !isSomeOf(id) && this.lastNamed.get(id) !== this.speeches);
    if (isIn(resolved, this.version)) resolved.characters.forEach((id) => this.lastNamed.set(id, this.speeches));

    if (move?.type === "exit") {
      // Whoever the director took out of an exit does not leave with their group in it
      const left = [...this.onStage].filter((id) => move.characters.includes(id) || (!resolved.unit.characters.includes(id)
        && !this.takenOut.has(id) && move.characters.some((group) => groupsOf(id).includes(group) && !this.staying.get(resolved.unit.id)!(id, group))));
      left.forEach((id) => this.onStage.delete(id));
      return { entered: [], left, unexpected };
    }
    const named = move?.characters.flatMap((id) => [id, ...(this.membersOf.get(id) ?? [])]) ?? [];
    const entered = [...new Set(named)].filter((id) => !this.onStage.has(id));
    entered.forEach((id) => this.onStage.add(id));
    return { entered, left: [], unexpected };
  }
}

function isIn(resolved: ResolvedUnit, version: Version): boolean {
  return version === "original" ? !resolved.isInsertion : resolved.status === "kept";
}

function moveOf(resolved: ResolvedUnit, version: Version) {
  if (isResolvedSpeech(resolved) || !isIn(resolved, version)) return null;
  const { stageType: type, characters } = resolved.unit;
  if (type !== "entrance" && type !== "exit") return null;
  return { type, characters: version === "original" ? characters : resolved.characters };
}

/** The groups the texts put a character in: "#PLEBEIANS.0.1_JC" is one of "#PLEBEIANS.0_JC" and of "#PLEBEIANS_JC" */
export function groupsOf(id: string): string[] {
  const play = id.slice(id.lastIndexOf("_"));
  const names = id.slice(0, id.lastIndexOf("_")).split(".");
  return names.slice(1).map((_, i) => names.slice(0, i + 1).join(".") + play);
}

/** "#PLEBEIANS.0_JC" stands for some of the Plebeians, without saying which */
export function isSomeOf(id: string): boolean {
  return id.slice(0, id.lastIndexOf("_")).endsWith(".0");
}

/**
 * An exit that names a group takes its members off, but not all of them always. When only some
 * leave ("Cassius exits with some of the Plebeians"), those stay who had come on by name, and those
 * who still speak or leave before they come on again, also as "Plebeians". When the group leaves ("The Players exit"),
 * somebody stays only if both are true, like the First Player in Hamlet 2.2.
 */
function whoStays(scene: readonly ResolvedUnit[], version: Version, voices: Set<string>) {
  const named = new Set<string>();
  const namedBefore = new Map<string, Set<string>>();
  for (const resolved of scene) {
    const move = moveOf(resolved, version);
    if (move?.type === "exit") namedBefore.set(resolved.unit.id, new Set(named));
    if (move?.type === "entrance") move.characters.forEach((id) => named.add(id));
  }

  const staying = new Map<string, (id: string, group: string) => boolean>();
  const needed = new Set<string>();
  for (const resolved of [...scene].reverse()) {
    const move = moveOf(resolved, version);
    if (isResolvedSpeech(resolved)) {
      if (!isIn(resolved, version) || voices.has(resolved.unit.id)) continue;
      (version === "original" ? resolved.originalSpeakers : resolved.speakers).forEach((id) => needed.add(id));
    } else if (move?.type === "exit") {
      const cameOn = namedBefore.get(resolved.unit.id)!;
      const neededNow = new Set(needed);
      staying.set(resolved.unit.id, (id, group) =>
        isSomeOf(group)
          ? cameOn.has(id) || [id, ...groupsOf(id)].some((x) => neededNow.has(x))
          : cameOn.has(id) && neededNow.has(id));
      move.characters.forEach((id) => needed.add(id));
    } else if (move?.type === "entrance") {
      needed.forEach((id) => { if ([id, ...groupsOf(id)].some((x) => move.characters.includes(x))) needed.delete(id); });
    }
  }
  return staying;
}

const OFF_STAGE_NOTE = /\b(within|beneath|under the stage|off ?-?stage)\b/i;

/** The speeches heard from off stage. The rest of a divided speech has no note of its own and goes with its start. */
function offStageVoices(scene: readonly ResolvedUnit[], version: Version): Set<string> {
  const voices = new Set<string>();
  const divided = new Map<string, string>();
  let lastSpeech = "";
  let opening: string | undefined; // a speech can begin with its note: "[A noise within:] Let her come in!"
  for (const resolved of scene) {
    if (!isResolvedSpeech(resolved)) {
      const { inlineSpeechId, text } = resolved.unit;
      if (inlineSpeechId) opening = isIn(resolved, version) && wholeSpeechId(inlineSpeechId) !== lastSpeech ? text : undefined;
      continue;
    }
    const { id, deliveryNote: printed } = resolved.unit;
    const wholeSpeech = wholeSpeechId(id);
    const note = (version === "original" ? printed : resolved.deliveryNote) ?? opening;
    lastSpeech = wholeSpeech;
    opening = undefined;
    const speakers = resolved.speakers.join();
    if (note ? !OFF_STAGE_NOTE.test(note) : divided.get(wholeSpeech) !== speakers) continue;
    voices.add(id);
    divided.set(wholeSpeech, speakers);
  }
  return voices;
}

/**
 * The people in a scene whom no direction brings on by name: they speak and never move, or
 * their first move is an exit. If their group came on before that ("Enter Watch", and then the
 * First Watchman speaks), they move with the group. The others are assumed to be on stage when
 * the scene starts. A voice from off stage puts nobody on, and whoever calls out before coming on
 * (Macbeth in 2.2) is off until their entrance. Whoever the director took out of their entrance, and has no
 * other, is `takenOut`: they do not move with their group in this scene, neither on nor off.
 */
function withoutEntrance(scene: readonly ResolvedUnit[], version: Version, voices: Set<string>) {
  const entrances = new Set<string>();
  const assumed = new Set<string>();
  const membersOf = new Map<string, string[]>();
  const settled = new Set<string>();
  const takenOut = new Set<string>();
  const enterLater = new Set(scene.flatMap((resolved) => {
    const move = moveOf(resolved, version);
    return move?.type === "entrance" ? move.characters : [];
  }));

  const settle = (id: string) => {
    if (!id || settled.has(id)) return; // a speech that names no speaker has an empty id
    settled.add(id);
    const groups = takenOut.has(id) ? [] : groupsOf(id);
    if (!groups.some((group) => entrances.has(group))) assumed.add(id);
    for (const group of groups) membersOf.set(group, [...(membersOf.get(group) ?? []), id]);
  };

  for (const resolved of scene) {
    if (isResolvedSpeech(resolved)) {
      if (!isIn(resolved, version) || voices.has(resolved.unit.id)) continue;
      const speakers = version === "original" ? resolved.originalSpeakers : resolved.speakers;
      speakers.filter((id) => !enterLater.has(id)).forEach(settle);
      continue;
    }
    const move = moveOf(resolved, version);
    // "Enter some Watchmen", and then "The Watch exits": that is they
    const hasMemberOn = (id: string) => [...entrances].some((other) => groupsOf(other).includes(id));
    if (move?.type === "exit") move.characters.filter((id) => !hasMemberOn(id)).forEach(settle);
    if (move?.type !== "entrance") continue;
    move.characters.forEach((id) => { entrances.add(id); settled.add(id); });
    const cameWithGroup = (id: string) => settled.has(id) && !assumed.has(id);
    resolved.unit.characters.filter((id) => !move.characters.includes(id) && !cameWithGroup(id)).forEach((id) => takenOut.add(id));
  }
  enterLater.forEach((id) => takenOut.delete(id));
  return { assumed, membersOf, takenOut };
}

/** Minutes a unit adds to the cut's running time: its words, plus any time added for song or dance. */
export function cutMinutes(resolved: ResolvedUnit, cut: Cut, wpm: number): number {
  if (resolved.status === "cut") return 0;
  let minutes = Math.max(0, cut.stageDurations?.[resolved.unit.id] ?? 0);
  if (isResolvedSpeech(resolved)) {
    minutes += resolved.keptWords / wpm;
    for (const { songMinutes } of resolved.keptLines) minutes += songMinutes;
  }
  return minutes;
}

export interface StageMovement {
  type: "enter" | "exit";
  charId: string;
  sceneId: string;
  /** Minutes into the show, in the cut's scene order, pauses included */
  at: number;
  /** Lines of the uncut scene spoken before this point, numbered as in the script */
  approxLine: number;
}

/**
 * Every entrance and exit of the cut show, in playing order. Anyone still on stage when a
 * scene ends exits there. Quick changes and doubling limits are both read from this.
 */
export function stageMovements(play: Play, cut: Cut, settings?: ProjectSettings): StageMovement[] {
  const wpm = settings?.wordsPerMinute ?? DEFAULT_WPM;
  const sceneById = new Map(play.acts.flatMap((act) => act.scenes.map((scene) => [scene.id, scene])));
  const movements: StageMovement[] = [];
  let at = 0;

  for (const sceneId of getEffectiveSceneOrder(play, cut)) {
    const scene = sceneById.get(sceneId);
    if (!scene) continue;
    const units = resolveScene(scene, cut, play.castList);
    const tracker = new StageTracker(units);
    const lines = new LineCounter();
    const record = (type: StageMovement["type"], charIds: Iterable<string>) => {
      for (const charId of charIds) movements.push({ type, charId, sceneId, at, approxLine: lines.number });
    };

    record("enter", tracker.onStage);
    const resolvedById = new Map(units.map((r) => [r.unit.id, r]));
    for (const part of buildSceneEntries(scene, cut, play)) {
      for (const { id } of part.units) {
        const resolved = resolvedById.get(id)!;
        const { entered, left } = tracker.step(resolved);
        record("enter", entered);
        record("exit", left);
        if (isResolvedSpeech(resolved) && !resolved.isInsertion) resolved.unit.lines.forEach((line) => lines.count(line));
        at += cutMinutes(resolved, cut, wpm);
      }
      at += part.pause?.minutes ?? 0;
    }

    record("exit", tracker.onStage);
    at += cut.pauses?.[`after:${sceneId}`]?.minutes ?? 0;
  }
  return movements;
}

/** Scenes in which somebody speaks from off stage, by scene id: nobody can tell from the text whom they meet. */
export function speakersOffStage(play: Play, cut: Cut): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    const units = resolveScene(scene, cut, play.castList);
    const tracker = new StageTracker(units);
    const offStage = new Set<string>();
    for (const resolved of units) {
      tracker.step(resolved);
      if (!isResolvedSpeech(resolved) || resolved.status === "cut") continue;
      resolved.speakers.filter((id) => id && !tracker.onStage.has(id)).forEach((id) => offStage.add(id));
    }
    if (offStage.size > 0) result.set(scene.id, offStage);
  }
  return result;
}
