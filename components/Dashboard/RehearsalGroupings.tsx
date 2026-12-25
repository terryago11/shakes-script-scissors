"use client";

import { useState } from "react";
import type { Act, Play, Scene } from "@/types/play";
import type { Actor, ActorAssignment, Cut } from "@/types/project";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import type { LineCounts } from "@/types/cut";
import type { ActorSceneTotals } from "./SceneDashboard";
import { PART_LABELS, type EffectiveSceneEntry } from "@/lib/cuts/SceneSubdivisionUtils";
import { charactersToCast, fullyCutCharacters } from "@/lib/cuts/CastingUtils";
import { buildRehearsalBlocks, buildSubScenes, peopleNeeded, type RehearsalBlock, type SubScene } from "@/lib/cuts/rehearsalBlocks";
import { actorText } from "@/lib/ui/actorText";
import { formatMinutes } from "@/lib/ui/formatMinutes";
import { countOf } from "@/lib/ui/textUtils";
import { UNCERTAIN_TIME } from "@/components/MissingDirections";
import { toggled } from "./dashboardUtils";

/** The choices above the blocks. The Dashboard keeps them while people look at another tab. */
export interface RehearsalChoices {
  groupBy: "character" | "actor";
  /** With "splits", a scene that the director did not divide stays whole */
  divideAt: "entrances" | "splits";
}

const choiceClass = (isChosen: boolean) =>
  `px-2 py-0.5 rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
    isChosen
      ? "bg-white dark:bg-stone-600 text-stone-700 dark:text-stone-200 shadow-sm font-medium"
      : "text-muted hover:text-stone-800 dark:hover:text-stone-200"
  }`;

interface Props {
  play: Play;
  effectiveSceneOrder: string[];
  sceneById: Map<string, Scene>;
  sceneActMap: Map<string, Act>;
  actors: Actor[];
  assignments: ActorAssignment[];
  /** Actor ID → real scene ID → lines, words and stage time */
  actorSceneMatrix: Map<string, Map<string, ActorSceneTotals>>;
  lineCounts: LineCounts;
  metric: "lines" | "words" | "time";
  wpm: number;
  characterAliases?: Record<string, string>;
  minBlockMinutes: number;
  maxBlockMinutes: number;
  activeCut: Cut;
  actDescriptions?: Record<string, string>;
  sceneDescriptions?: Record<string, string>;
  sceneEntries: EffectiveSceneEntry[];
  choices: RehearsalChoices;
  onChoose: (choices: RehearsalChoices) => void;
}

export default function RehearsalGroupings({
  play,
  effectiveSceneOrder,
  sceneById,
  sceneActMap,
  actors,
  assignments,
  actorSceneMatrix,
  lineCounts,
  metric,
  wpm,
  characterAliases,
  minBlockMinutes,
  maxBlockMinutes,
  activeCut,
  actDescriptions,
  sceneDescriptions,
  sceneEntries,
  choices,
  onChoose,
}: Props) {
  const { groupBy, divideAt } = choices;
  const [showHelp, setShowHelp] = useState(false);
  const [actorSearch, setActorSearch] = useState("");
  const [collapsedActors, setCollapsedActors] = useState(new Set<string>());

  function toggleCollapse(id: string) {
    setCollapsedActors((ids) => toggled(ids, id));
  }

  const charToActor = new Map<string, string>();
  const actorToChars = new Map<string, string[]>();
  const gone = fullyCutCharacters(play, activeCut);
  for (const a of assignments) {
    if (gone.has(a.characterId)) continue;
    charToActor.set(a.characterId, a.actorId);
    if (!actorToChars.has(a.actorId)) actorToChars.set(a.actorId, []);
    actorToChars.get(a.actorId)!.push(a.characterId);
  }

  const toCast = charactersToCast(play, activeCut, lineCounts.byCharacter);
  const nameOf = (charId: string) => resolveCharacterName(charId, characterAliases, play.castList);

  // ── By Actor section ─────────────────────────────────────────────────────────
  interface ActorSceneEntry { sceneId: string; value: number; ifNone: string; isUncertain: boolean }

  const actorScenes = new Map<string, ActorSceneEntry[]>();
  const actorTotals = new Map<string, number>();

  for (const actor of actors) {
    const entries: ActorSceneEntry[] = [];
    for (const sceneId of effectiveSceneOrder) {
      const cell = actorSceneMatrix.get(actor.id)?.get(sceneId);
      if (!cell) continue;
      const isUncertain = metric === "time" && Boolean(cell.isUncertain);
      const ifNone = metric !== "time" ? "no lines" : cell.lines > 0 ? "off stage" : "briefly";
      entries.push({ sceneId, value: cell[metric === "time" ? "minutes" : metric], ifNone, isUncertain });
    }
    actorScenes.set(actor.id, entries);
    actorTotals.set(actor.id, entries.reduce((s, e) => s + e.value, 0));
  }

  // ── Big scenes ────────────────────────────────────────────────────────────────
  // Among the scenes of 10 minutes or more, those with at least 80% of the largest
  // speaking cast are blocks of their own.
  function divideScenes(at: RehearsalChoices["divideAt"] | "none"): SubScene[] {
    return effectiveSceneOrder.flatMap((sceneId) => {
      const scene = sceneById.get(sceneId);
      return scene ? buildSubScenes(scene, activeCut, wpm, play.castList, at) : [];
    });
  }
  function countSpeakers(sceneId: string): number {
    return Object.values(lineCounts.byCharacterByScene).filter((scenes) => scenes[sceneId]?.lines.afterCut > 0).length;
  }
  const longScenes = divideScenes("none").filter((ss) => ss.minutes >= 10);
  const maxSpeakers = Math.max(1, ...longScenes.map((ss) => countSpeakers(ss.sceneId)));
  const bigSceneIds = new Set(longScenes.map((ss) => ss.sceneId).filter((id) => countSpeakers(id) >= maxSpeakers * 0.8));
  const isBig = (ss: SubScene) => bigSceneIds.has(ss.sceneId);

  // ── Build rehearsal blocks ────────────────────────────────────────────────────
  const allSubScenes = divideScenes(divideAt);
  const playingOrder = new Map(allSubScenes.map((ss, i) => [ss.id, i]));
  const others = allSubScenes.filter((ss) => !isBig(ss));
  const blocks: RehearsalBlock[] = [
    ...buildRehearsalBlocks(others, {
      minMinutes: minBlockMinutes,
      maxMinutes: maxBlockMinutes,
      // In actor mode, doubling counts as one presence
      castOf: groupBy === "actor" ? (ss) => peopleNeeded(ss.charSet, charToActor, toCast) : undefined,
    }),
    // Only the director divides a big scene, and each part is a block then
    ...(divideAt === "splits" ? allSubScenes : longScenes).filter(isBig)
      .map((ss) => ({ subScenes: [ss], totalMinutes: ss.minutes })),
  ];
  const inBlocks = new Set(blocks.flatMap((block) => block.subScenes));
  const inNoBlock = others.filter((ss) => !inBlocks.has(ss));

  /** The actors to call, with their characters there, and the characters who still need an actor */
  function whoIsNeeded(subScenes: SubScene[]) {
    const charIds = new Set(subScenes.flatMap((ss) => [...ss.charSet]));
    const called = actors.flatMap((actor) => {
      const characters = (actorToChars.get(actor.id) ?? []).filter((id) => charIds.has(id));
      return characters.length > 0 ? [{ actor, characters }] : [];
    });
    return { called, uncast: [...charIds].filter((id) => toCast.has(id) && !charToActor.has(id)) };
  }
  const company = whoIsNeeded(allSubScenes);
  // While somebody is not cast, an actor without a part may still get one
  const companySize = company.uncast.length > 0 ? actors.length : company.called.length;

  const isDivided = sceneEntries.some((e) => e.partCount > 1);
  const hasActors = actors.length > 0 && assignments.length > 0;

  // Actors with something to do, filtered by search term (actor name or any assigned character name)
  const filteredActors = actors.filter((actor) => {
    if (actorScenes.get(actor.id)!.length === 0) return false;
    if (!actorSearch) return true;
    const term = actorSearch.toLowerCase();
    if (actor.name.toLowerCase().includes(term)) return true;
    return (actorToChars.get(actor.id) ?? []).some((cid) => nameOf(cid).toLowerCase().includes(term));
  });

  const renderSize = (subScenes: SubScene[]) => {
    const sceneCount = new Set(subScenes.map((ss) => ss.sceneId)).size;
    return (
      <div className="text-right shrink-0">
        <div className="text-sm font-semibold text-stone-700 dark:text-stone-200 tabular-nums">
          {formatMinutes(subScenes.reduce((sum, ss) => sum + ss.minutes, 0))}
        </div>
        <div className="text-xs text-muted">
          {countOf(sceneCount, "scene")}
          {subScenes.length > sceneCount && ` · ${subScenes.length} parts`}
        </div>
      </div>
    );
  };

  const renderPeople = ({ called, uncast }: ReturnType<typeof whoIsNeeded>) => (called.length > 0 || uncast.length > 0) && (
    <div className="flex flex-wrap gap-1.5">
      {called.map(({ actor, characters }) => (
        <span
          key={actor.id}
          className="text-actor text-xs px-2 py-1 rounded-lg border font-medium flex flex-col items-center leading-tight"
          style={{
            borderColor: actor.color + "60",
            backgroundColor: actor.color + "18",
            ...actorText(actor.color),
          }}
        >
          <span>{actor.name}</span>
          <span className="font-normal text-[10px]">{characters.map(nameOf).join(" / ")}</span>
        </span>
      ))}
      {uncast.length > 0 && (
        <span className="text-xs px-2 py-1 rounded-lg border border-dashed border-stone-300 dark:border-stone-600 text-muted font-medium flex flex-col items-center text-center leading-tight">
          <span>Not cast</span>
          <span className="font-normal text-[10px]">{uncast.map(nameOf).join(" / ")}</span>
        </span>
      )}
    </div>
  );

  const renderScene = (ss: SubScene) => {
    const act = sceneActMap.get(ss.sceneId)!;
    const scene = sceneById.get(ss.sceneId)!;
    const note = sceneDescriptions?.[ss.sceneId] || actDescriptions?.[act.id];
    return (
      <div className="text-xs text-muted">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-stone-200 dark:bg-stone-700 shrink-0" />
          <span className="shrink-0">{act.title}</span>
          <span className="flex-1 truncate">
            {scene.title}{ss.totalParts > 1 && ` (Part ${PART_LABELS[ss.partIdx] ?? ss.partIdx + 1})`}
          </span>
          <span className="tabular-nums shrink-0">{formatMinutes(ss.minutes)}</span>
        </div>
        {ss.begins && <div className="text-[10px] ml-3.5 truncate" title={ss.begins}>{ss.begins}</div>}
        {note && <div className="text-[10px] italic ml-3.5 truncate">{note}</div>}
      </div>
    );
  };

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col lg:flex-row gap-10 lg:items-start">
      {/* By Actor */}
      <section className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-3">
          <h2 className="text-xs font-semibold text-muted uppercase tracking-wider">
            By Actor
          </h2>
          {actors.length > 0 && (
            <input
              type="search"
              placeholder="Filter actors/characters…"
              value={actorSearch}
              onChange={(e) => setActorSearch(e.target.value)}
              className="ml-auto text-xs px-2 py-1 border border-stone-200 dark:border-stone-700 rounded bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-400 w-32"
            />
          )}
        </div>
        {actors.length === 0 ? (
          <p className="text-sm text-muted">No actors assigned yet.</p>
        ) : filteredActors.length === 0 ? (
          <p className="text-sm text-muted">
            {actorSearch ? <>No actors match &ldquo;{actorSearch}&rdquo;.</>
              : hasActors ? "Nobody has anything to play in this draft."
              : "Nobody has a part yet. Assign actors to characters on the Casting page."}
          </p>
        ) : (
          <div className="space-y-4">
            {filteredActors.map((actor) => {
              const entries = actorScenes.get(actor.id) ?? [];
              const total = actorTotals.get(actor.id) ?? 0;
              const charIds = actorToChars.get(actor.id) ?? [];
              const isCollapsed = collapsedActors.has(actor.id);
              return (
                <div key={actor.id}>
                  <button
                    onClick={() => toggleCollapse(actor.id)}
                    className="flex items-center gap-2 mb-1 w-full text-left group"
                    aria-expanded={!isCollapsed}
                  >
                    <span className="text-muted text-xs w-3 shrink-0 select-none">
                      {isCollapsed ? "▸" : "▾"}
                    </span>
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: actor.color }} />
                    <span className="font-semibold text-stone-700 dark:text-stone-200 text-sm group-hover:text-stone-900 dark:group-hover:text-stone-100">
                      {actor.name}
                    </span>
                    <span className="text-xs text-muted ml-auto tabular-nums">
                      {countOf(entries.length, "scene")} ·{" "}
                      {metric === "time"
                        ? formatMinutes(total)
                        : countOf(total, metric === "words" ? "word" : "line")}
                    </span>
                  </button>
                  {!isCollapsed && (
                    <>
                      <div className="text-xs text-muted mb-2 pl-5">
                        {charIds.map(nameOf).join(" / ")}
                      </div>
                      <div className="pl-5 space-y-1">
                        {entries.map(({ sceneId, value, ifNone, isUncertain }) => {
                          const scene = sceneById.get(sceneId);
                          const act = sceneActMap.get(sceneId);
                          if (!scene || !act) return null;
                          return (
                            <div key={sceneId} className="text-xs text-stone-600 dark:text-stone-300">
                              <div className="flex items-center gap-2">
                                <span className="text-muted shrink-0 w-16 truncate">{act.title}</span>
                                <span className="flex-1 truncate">{scene.title}</span>
                                <span
                                  className="text-actor tabular-nums font-medium px-1.5 py-0.5 rounded text-xs shrink-0"
                                  style={{ backgroundColor: actor.color + "20", ...actorText(actor.color) }}
                                  title={isUncertain ? `${actor.name}: ${UNCERTAIN_TIME}` : undefined}
                                >
                                  {value === 0 ? ifNone : metric === "time" ? formatMinutes(value) : value.toLocaleString()}
                                  {isUncertain && " ⚠"}
                                </span>
                              </div>
                              {(() => {
                                const note = sceneDescriptions?.[sceneId] || actDescriptions?.[act.id];
                                return note ? (
                                  <div className="text-[10px] text-muted italic ml-[72px] truncate">{note}</div>
                                ) : null;
                              })()}
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Suggested Rehearsal Blocks */}
      <section className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-1">
          <h2 className="text-xs font-semibold text-muted uppercase tracking-wider">
            Suggested Rehearsal Blocks
          </h2>
          <button
            onClick={() => setShowHelp((v) => !v)}
            title="How does this work?"
            className={`w-4 h-4 rounded-full border text-[10px] font-bold leading-none flex items-center justify-center transition-colors shrink-0 ${
              showHelp
                ? "bg-stone-600 dark:bg-stone-400 border-stone-600 dark:border-stone-400 text-white dark:text-stone-900"
                : "border-stone-300 dark:border-stone-600 text-muted hover:border-stone-500 dark:hover:border-stone-400 hover:text-stone-800 dark:hover:text-stone-200"
            }`}
          >
            ?
          </button>
          <div className="w-full flex flex-wrap gap-2">
            <div className="flex items-center gap-1 bg-stone-100 dark:bg-stone-800 rounded-md p-0.5 text-xs">
              {(["entrances", "splits"] as const).map((at) => (
                <button key={at} onClick={() => onChoose({ ...choices, divideAt: at })} className={choiceClass(divideAt === at)}>
                  {at === "entrances" ? "Divided at entrances" : isDivided ? "Your parts" : "Whole scenes"}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 bg-stone-100 dark:bg-stone-800 rounded-md p-0.5 text-xs">
              <button onClick={() => onChoose({ ...choices, groupBy: "character" })} className={choiceClass(groupBy === "character")}>
                By character
              </button>
              <button
                onClick={() => onChoose({ ...choices, groupBy: "actor" })}
                disabled={!hasActors}
                title={!hasActors ? "Assign actors in Casting first" : undefined}
                className={choiceClass(groupBy === "actor")}
              >
                By actor
              </button>
            </div>
          </div>
        </div>
        <p className="text-xs text-muted mb-1">
          {groupBy === "actor"
            ? "Scenes grouped by shared actors — reflects doubling."
            : "Scenes grouped by shared characters (including onstage non-speakers)."}
        </p>

        {showHelp && (
          <div className="mb-4 p-3 rounded-lg bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 text-xs text-muted space-y-2">
            <p className="font-semibold text-stone-600 dark:text-stone-300">How rehearsal blocks are suggested</p>
            <p>
              Each scene is first divided into <strong className="text-stone-600 dark:text-stone-300">parts</strong> at major
              entrances (two or more characters entering at once, with at least a minute of the scene before and after).
              This separates scenes that contain distinct dramatic units — for example, the mechanicals&apos;
              rehearsal and the lovers&apos; quarrel within a single act.
              The second choice above keeps each scene whole, unless you have divided it yourself.
            </p>
            <p>
              The parts are then grouped by <strong className="text-stone-600 dark:text-stone-300">cast overlap</strong> using
              complete-linkage hierarchical clustering with Jaccard similarity. Two groups only merge
              if <em>every</em> pair of parts across them shares at least ⅓ of their cast — this
              prevents a large mixed-cast scene from acting as a bridge and pulling unrelated scenes together.
            </p>
            <p>
              In <strong className="text-stone-600 dark:text-stone-300">By character</strong> mode, similarity is computed on
              character IDs directly (including characters onstage but not speaking). In{" "}
              <strong className="text-stone-600 dark:text-stone-300">By actor</strong> mode, character IDs are first mapped
              to actors, so doubling collapses into a single presence — useful once casting is set. A character
              nobody plays yet counts as one more person.
            </p>
            <p>
              Blocks must contain at least two distinct scenes and fall within the min/max duration
              you set in <strong className="text-stone-600 dark:text-stone-300">Settings</strong> (default 5–60 min).
              Among the scenes of 10 minutes or more, those with at least 80% of the largest speaking cast are a
              block of their own, whatever their length. If you divided such a scene and chose Your parts, each part
              is a block. What fits in no block is listed below the blocks. A block
              that needs every actor who has a part, and has no part that is not cast, is labelled{" "}
              <strong className="text-stone-600 dark:text-stone-300">★ Full company</strong>.
            </p>
          </div>
        )}

        {!showHelp && <div className="mb-4" />}

        {blocks.length === 0 ? (
          <p className="text-sm text-muted">
            No blocks found. Try adjusting the min/max duration in Settings.
          </p>
        ) : (
          <div className="space-y-4">
            {(() => {
              let blockNum = 0;
              return blocks.map((block, idx) => {
                const people = whoIsNeeded(block.subScenes);
                // Everybody has to come, and nobody is missing yet
                const isFullCompany = companySize > 0 && people.called.length === companySize && people.uncast.length === 0;
                if (!isFullCompany) blockNum++;

                return (
                  <div
                    key={idx}
                    className={`border rounded-lg p-4 space-y-3 ${
                      isFullCompany
                        ? "border-amber-300 dark:border-amber-700 bg-amber-50/30 dark:bg-amber-950/10"
                        : "border-stone-200 dark:border-stone-700"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="text-sm font-medium text-stone-700 dark:text-stone-200">
                        {isFullCompany ? (
                          <><span className="text-amber-700 dark:text-amber-400">★</span> Full company</>
                        ) : (
                          `Block ${blockNum}`
                        )}
                        {block.totalMinutes > maxBlockMinutes && (
                          <p className="text-xs font-normal text-muted mt-1">
                            Longer than your longest block.
                            {(divideAt === "entrances" || block.subScenes[0].totalParts < 3) &&
                              " You can divide a scene into up to three parts under Scenes & Pauses, and then choose Your parts here."}
                          </p>
                        )}
                      </div>
                      {renderSize(block.subScenes)}
                    </div>
                    {renderPeople(people)}
                    <div className="space-y-0.5">
                      {block.subScenes.map((ss, sIdx) => (
                        <div key={ss.id}>
                          {sIdx > 0 && playingOrder.get(ss.id)! - playingOrder.get(block.subScenes[sIdx - 1].id)! > 1 && (
                            <div className="text-stone-300 dark:text-stone-600 text-xs text-center py-0.5">···</div>
                          )}
                          {renderScene(ss)}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        )}

        {inNoBlock.length > 0 && (
          <div className="mt-4 border border-dashed border-stone-300 dark:border-stone-600 rounded-lg p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-stone-700 dark:text-stone-200">In no block</div>
                <p className="text-xs text-muted mt-1">
                  These share too few people with other scenes, or would make a block that is too short or too long.
                </p>
              </div>
              {renderSize(inNoBlock)}
            </div>
            {inNoBlock.map((ss) => (
              <div key={ss.id}>
                {renderScene(ss)}
                <div className="ml-3.5 mt-1.5">{renderPeople(whoIsNeeded([ss]))}</div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
