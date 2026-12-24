import type { Play, StageDirection } from "@/types/play";
import type { Actor, ActorAssignment, Cut } from "@/types/project";
import type { CueScript, CueEntry } from "@/types/cut";
import { getEffectiveSceneOrder, resolveCharacterName } from "@/lib/project/projectUtils";
import { fullyCutCharacters } from "./CastingUtils";
import { wholeSpeechId } from "./expandUtils";
import { StageTracker } from "./onStage";
import { buildSceneView, type ScriptSpeech } from "./scriptView";
import { countWords, resolveScene } from "./sceneUnits";

/**
 * Build a cue script for a single actor from a cut play.
 *
 * Format:
 *   - Cue: last three words of the speech right before the actor speaks, enters or exits
 *   - Lines: the actor's own lines (full text)
 *   - Stage: stage directions that mention the actor's characters, or move them with their group
 *     ("Enter four Country people")
 *
 * Each entry carries scene/act metadata for the line buddy scene-based layout.
 */
export function buildCueScript(
  play: Play,
  cut: Cut,
  actor: Actor,
  assignments: ActorAssignment[]
): CueScript {
  const actorCharIds = new Set(
    assignments.filter((a) => a.actorId === actor.id).map((a) => a.characterId)
  );
  const gone = fullyCutCharacters(play, cut);
  const isActors = (charIds: string[]) => charIds.some((id) => actorCharIds.has(id));

  const sceneById = new Map(play.acts.flatMap((act) => act.scenes.map((scene) => [scene.id, { act, scene }])));
  const entries: CueEntry[] = [];

  for (const sceneId of getEffectiveSceneOrder(play, cut)) {
    const found = sceneById.get(sceneId);
    if (!found) continue;
    const { act, scene } = found;
    const context = { sceneId, sceneTitle: scene.title, actTitle: act.title };

    // The latest speech by someone else that the actor has not been cued by yet. A scene
    // starts without one: the end of the scene before is not a cue.
    let lastOther: ScriptSpeech | null = null;
    // True from the actor's own line or entrance until someone else speaks
    let inActorBlock = false;

    const pushCue = () => {
      if (!lastOther) return;
      const text = extractCue(lastOther.resolved.keptLines.map((l) => l.text).join(" "));
      entries.push({ type: "cue", text, cueSpeakerName: lastOther.speaker, ...context });
      lastOther = null;
    };

    const tracker = new StageTracker(resolveScene(scene, cut, play.castList));
    const view = buildSceneView(scene, cut, play.castList);
    for (const [i, item] of view.entries()) {
      if (item.type === "divider") continue;
      const { entered, left } = tracker.step(item.resolved);
      if (item.resolved.status === "cut") continue;

      if (item.type === "speech") {
        if (!isActors(item.resolved.speakers)) {
          lastOther = item;
          inActorBlock = false;
          continue;
        }
        pushCue();
        const spoken = item.lines.filter((l) => l.text);
        const isSong = spoken.every((l) => l.isSong);
        entries.push({
          type: "lines",
          text: spoken.map((l) => l.text).join("\n"),
          characterName: item.deliveryNote ? `${item.speaker} ${item.deliveryNote}` : item.speaker,
          isSong: isSong || undefined,
          songLines: !isSong && item.hasSong ? spoken.map((l) => l.isSong) : undefined,
          ...context,
        });
        inActorBlock = true;
        continue;
      }

      const { unit, characters } = item.resolved;
      const isMove = unit.stageType === "entrance" || unit.stageType === "exit";
      if (isActors([...characters, ...entered, ...left])) {
        if (isMove) {
          pushCue();
          inActorBlock = unit.stageType === "entrance";
        }
      } else if (isMove) {
        continue;
      } else if (!inActorBlock) {
        // "Song." or "[A noise within:]" right above the actor's own words
        const next = view.slice(i + 1).find((other) => other.type === "speech" && other.resolved.status === "kept");
        if (next?.type !== "speech" || !isActors(next.resolved.speakers) || !standsAbove(unit, wholeSpeechId(next.id))) continue;
        pushCue();
      }
      entries.push({
        type: "stage",
        text: item.text,
        isSong: item.isSong || undefined,
        isDance: item.isDance || undefined,
        ...context,
      });
    }
  }

  return {
    actorId: actor.id,
    actorName: actor.name,
    playTitle: play.title,
    cutName: cut.name,
    characterNames: [...actorCharIds].filter((id) => !gone.has(id)).map((id) => resolveCharacterName(id, cut.characterAliases, play.castList)),
    entries,
  };
}

/** Whether a direction is about the speech below it: its heading, or printed inside it. */
function standsAbove({ id, heads, inlineSpeechId }: StageDirection, speechId: string): boolean {
  if (heads) return heads.includes(speechId);
  if (inlineSpeechId) return wholeSpeechId(inlineSpeechId) === speechId;
  // Between two lines the parser divides the speech: "X-emb-stg-0" is between "X-p0" and "X-p1"
  const [, divided] = /^(.+)-emb-stg-\d+$/.exec(id) ?? [];
  return Boolean(divided) && speechId.startsWith(`${divided}-p`);
}

/** The last three words of a speech, with the punctuation around them but no directions in brackets. */
function extractCue(text: string): string {
  const parts = text.replace(/\[[^\]]*\]/g, "").trim().split(/\s+/).filter(Boolean);
  const words = parts.flatMap((part, i) => (countWords(part) > 0 ? [i] : []));
  return parts.slice(words.at(-3) ?? words[0]).join(" ") || "...";
}
