import type { Play } from "@/types/play";
import type { Cut, ProjectSettings } from "@/types/project";
import { getEffectiveSceneOrder } from "@/lib/project/projectUtils";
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

  /** "cut" follows the director's edits; "original" follows the uncut text */
  constructor(scene: ResolvedUnit[], private readonly version: Version = "cut") {
    this.voices = offStageVoices(scene, version);
    const { assumed, membersOf } = withoutEntrance(scene, version, this.voices);
    this.onStage = new Set(assumed);
    this.membersOf = membersOf;
  }

  /** Who speaks here though they left or have not come on yet, and no note says that they are heard from off stage */
  unannounced(speech: ResolvedSpeech): string[] {
    return this.voices.has(speech.unit.id) ? [] : speech.speakers.filter((id) => id && !this.onStage.has(id));
  }

  /** Apply the next unit of the script. Returns who came on and who left because of it. */
  step(resolved: ResolvedUnit): { entered: string[]; left: string[] } {
    const move = moveOf(resolved, this.version);
    const characters = move?.characters.flatMap((id) => [id, ...(this.membersOf.get(id) ?? [])]) ?? [];
    if (move?.type === "exit") return { entered: [], left: characters.filter((id) => this.onStage.delete(id)) };
    const entered = [...new Set(characters)].filter((id) => !this.onStage.has(id));
    entered.forEach((id) => this.onStage.add(id));
    return { entered, left: [] };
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
function groupsOf(id: string): string[] {
  const play = id.slice(id.lastIndexOf("_"));
  const names = id.slice(0, id.lastIndexOf("_")).split(".");
  return names.slice(1).map((_, i) => names.slice(0, i + 1).join(".") + play);
}

const OFF_STAGE_NOTE = /\b(within|beneath|under the stage|off ?-?stage)\b/i;

/** The speeches heard from off stage. The rest of a divided speech has no note of its own and goes with its start. */
function offStageVoices(scene: ResolvedUnit[], version: Version): Set<string> {
  const voices = new Set<string>();
  const divided = new Map<string, string>();
  for (const resolved of scene) {
    if (!isResolvedSpeech(resolved)) continue;
    const { id, deliveryNote: printed } = resolved.unit;
    const note = version === "original" ? printed : resolved.deliveryNote;
    const wholeSpeech = id.replace(/(:(s2|sn\d+))+$/, "");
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
 * (Macbeth in 2.2) is off until their entrance.
 */
function withoutEntrance(scene: ResolvedUnit[], version: Version, voices: Set<string>) {
  const entrances = new Set<string>();
  const assumed = new Set<string>();
  const membersOf = new Map<string, string[]>();
  const settled = new Set<string>();
  const enterLater = new Set(scene.flatMap((resolved) => {
    const move = moveOf(resolved, version);
    return move?.type === "entrance" ? move.characters : [];
  }));

  const settle = (id: string) => {
    if (!id || settled.has(id)) return; // a speech that names no speaker has an empty id
    settled.add(id);
    const groups = groupsOf(id);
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
    if (move?.type === "exit") move.characters.forEach(settle);
    if (move?.type === "entrance") move.characters.forEach((id) => { entrances.add(id); settled.add(id); });
  }
  return { assumed, membersOf };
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
