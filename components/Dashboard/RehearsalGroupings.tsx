"use client";

import { useState } from "react";
import type { Act, Play, Scene } from "@/types/play";
import type { Actor, ActorAssignment, Cut } from "@/types/project";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import type { LineCounts } from "@/types/cut";
import type { ActorSceneTotals } from "./SceneDashboard";
import type { EffectiveSceneEntry } from "@/lib/cuts/SceneSubdivisionUtils";
import { PART_LABELS } from "@/lib/cuts/SceneSubdivisionUtils";
import { charactersToCast, fullyCutCharacters } from "@/lib/cuts/CastingUtils";
import { buildRehearsalBlocks, buildSubScenes, peopleNeeded, type RehearsalBlock, type SubScene } from "@/lib/cuts/rehearsalBlocks";
import { actorText } from "@/lib/ui/actorText";
import { formatMinutes } from "@/lib/ui/formatMinutes";
import { countOf } from "@/lib/ui/textUtils";
import { UNCERTAIN_TIME } from "@/components/MissingDirections";
import { toggled } from "./dashboardUtils";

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
  /** With a divided scene among them, rehearsals can go by scene or by part */
  sceneEntries: EffectiveSceneEntry[];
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
}: Props) {
  const [clusterMode, setClusterMode] = useState<"character" | "actor">("character");
  const [showHelp, setShowHelp] = useState(false);
  const [rehearsalSubMode, setRehearsalSubMode] = useState<"scenes" | "subscenes">("scenes");

  // Show sub-scene toggle only when the active cut has director-defined subdivisions
  const hasSubdivisions = sceneEntries.some((e) => e.partCount > 1);
  const usesDirectorsParts = hasSubdivisions && rehearsalSubMode === "subscenes";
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

  // ── Big scene detection ───────────────────────────────────────────────────────
  // Any scene within 80% of the max speaking-character count AND >10 min is
  // treated as a "full company" scene and isolated in its own block.
  function divideScenes(divideAt: "entrances" | "splits" | "none"): SubScene[] {
    return effectiveSceneOrder.flatMap((sceneId) => {
      const scene = sceneById.get(sceneId);
      return scene ? buildSubScenes(scene, activeCut, wpm, play.castList, divideAt) : [];
    });
  }
  function countSpeakers(sceneId: string): number {
    return Object.values(lineCounts.byCharacterByScene).filter((scenes) => scenes[sceneId]?.lines.afterCut > 0).length;
  }
  const longScenes = divideScenes("none").filter((ss) => ss.minutes >= 10);
  const maxSpeakers = Math.max(1, ...longScenes.map((ss) => countSpeakers(ss.sceneId)));
  const bigScenes = longScenes.filter((ss) => countSpeakers(ss.sceneId) >= maxSpeakers * 0.8);

  // ── Build rehearsal blocks ────────────────────────────────────────────────────
  const allSubScenes = divideScenes(usesDirectorsParts ? "splits" : "entrances");
  const playingOrder = new Map(allSubScenes.map((ss, i) => [ss.id, i]));
  const blocks: RehearsalBlock[] = [
    ...buildRehearsalBlocks(allSubScenes.filter((ss) => !bigScenes.some((big) => big.sceneId === ss.sceneId)), {
      minMinutes: minBlockMinutes,
      maxMinutes: maxBlockMinutes,
      // In actor mode, doubling counts as one presence
      castOf: clusterMode === "actor" ? (ss) => peopleNeeded(ss.charSet, charToActor, toCast) : undefined,
    }),
    // Each big scene is a block of its own, in script order
    ...bigScenes.map((ss) => ({ subScenes: [ss], totalMinutes: ss.minutes })),
  ];

  const hasActors = actors.length > 0 && assignments.length > 0;

  // Filter actors by search term (actor name or any assigned character name)
  const filteredActors = actors.filter((actor) => {
    if (!actorSearch) return true;
    const term = actorSearch.toLowerCase();
    if (actor.name.toLowerCase().includes(term)) return true;
    return (actorToChars.get(actor.id) ?? []).some((cid) =>
      resolveCharacterName(cid, characterAliases, play.castList).toLowerCase().includes(term)
    );
  });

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
          <p className="text-sm text-muted">No actors match &ldquo;{actorSearch}&rdquo;.</p>
        ) : (
          <div className="space-y-4">
            {filteredActors.map((actor) => {
              const entries = actorScenes.get(actor.id) ?? [];
              const total = actorTotals.get(actor.id) ?? 0;
              if (entries.length === 0) return null;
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
                        {charIds.map((cid) => resolveCharacterName(cid, characterAliases, play.castList)).join(" / ")}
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
          {/* Scenes / Sub-scenes granularity toggle — only shown when director splits exist */}
          {hasSubdivisions && (
            <div className="flex items-center gap-1 bg-stone-100 dark:bg-stone-800 rounded-md p-0.5 text-xs">
              <button
                onClick={() => setRehearsalSubMode("scenes")}
                className={`px-2 py-0.5 rounded transition-colors ${
                  rehearsalSubMode === "scenes"
                    ? "bg-white dark:bg-stone-600 text-stone-700 dark:text-stone-200 shadow-sm font-medium"
                    : "text-muted hover:text-stone-800 dark:hover:text-stone-200"
                }`}
              >
                Scenes
              </button>
              <button
                onClick={() => setRehearsalSubMode("subscenes")}
                className={`px-2 py-0.5 rounded transition-colors ${
                  rehearsalSubMode === "subscenes"
                    ? "bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 shadow-sm font-medium"
                    : "text-muted hover:text-stone-800 dark:hover:text-stone-200"
                }`}
              >
                Sub-scenes
              </button>
            </div>
          )}
          {/* Character / Actor toggle */}
          <div className="ml-auto flex items-center gap-1 bg-stone-100 dark:bg-stone-800 rounded-md p-0.5 text-xs">
            <button
              onClick={() => setClusterMode("character")}
              className={`px-2 py-0.5 rounded transition-colors ${
                clusterMode === "character"
                  ? "bg-white dark:bg-stone-600 text-stone-700 dark:text-stone-200 shadow-sm font-medium"
                  : "text-muted hover:text-stone-800 dark:hover:text-stone-200"
              }`}
            >
              By character
            </button>
            <button
              onClick={() => setClusterMode("actor")}
              disabled={!hasActors}
              title={!hasActors ? "Assign actors in Casting first" : undefined}
              className={`px-2 py-0.5 rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                clusterMode === "actor"
                  ? "bg-white dark:bg-stone-600 text-stone-700 dark:text-stone-200 shadow-sm font-medium"
                  : "text-muted hover:text-stone-800 dark:hover:text-stone-200"
              }`}
            >
              By actor
            </button>
          </div>
        </div>
        <p className="text-xs text-muted mb-1">
          {clusterMode === "actor"
            ? "Scenes grouped by shared actors — reflects doubling."
            : "Scenes grouped by shared characters (including onstage non-speakers)."}{" "}
          {usesDirectorsParts ? "Scenes divided into your parts." : "Scenes split at major entrances."}
        </p>

        {showHelp && (
          <div className="mb-4 p-3 rounded-lg bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 text-xs text-muted space-y-2">
            <p className="font-semibold text-stone-600 dark:text-stone-300">How rehearsal blocks are suggested</p>
            <p>
              Each scene is first split into <strong className="text-stone-600 dark:text-stone-300">sub-scenes</strong> at major
              entrances (two or more characters entering at once after dialogue has already begun).
              This separates scenes that contain distinct dramatic units — for example, the mechanicals&apos;
              rehearsal and the lovers&apos; quarrel within a single act.
              Once you have divided a scene yourself, you can choose Sub-scenes above to use your own parts instead.
            </p>
            <p>
              Sub-scenes are then grouped by <strong className="text-stone-600 dark:text-stone-300">cast overlap</strong> using
              complete-linkage hierarchical clustering with Jaccard similarity. Two groups only merge
              if <em>every</em> pair of sub-scenes across them shares at least ⅓ of their cast — this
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
              Scenes whose cast is within 80% of the largest speaking-cast count <em>and</em> run
              over 10 minutes are isolated as their own block. A block that needs all your actors, and
              has no part that is not cast, is labelled{" "}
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
              const blockCharIds = new Set<string>();
              for (const ss of block.subScenes) for (const c of ss.charSet) blockCharIds.add(c);
              const blockActors = actors.filter((a) =>
                (actorToChars.get(a.id) ?? []).some((cid) => blockCharIds.has(cid))
              );
              const distinctScenes = new Set(block.subScenes.map((ss) => ss.sceneId));
              const uncast = [...blockCharIds].filter((charId) => toCast.has(charId) && !charToActor.has(charId))
                .map((charId) => resolveCharacterName(charId, characterAliases, play.castList));
              // Everybody has to come, and nobody is missing yet
              const isFullCompany = actors.length > 0 && blockActors.length === actors.length && uncast.length === 0;
              if (!isFullCompany) blockNum++;
              const displayNum = blockNum;

              return (
                <div
                  key={idx}
                  className={`border rounded-lg p-4 ${
                    isFullCompany
                      ? "border-amber-300 dark:border-amber-700 bg-amber-50/30 dark:bg-amber-950/10"
                      : "border-stone-200 dark:border-stone-700"
                  }`}
                >
                  <div className="flex items-start justify-between mb-2">
                    <div className="min-w-0 mr-3">
                      <div className="text-sm font-medium text-stone-700 dark:text-stone-200 flex items-center gap-1.5">
                        {isFullCompany ? (
                          <><span className="text-amber-700 dark:text-amber-400">★</span> Full company</>
                        ) : (
                          `Block ${displayNum}`
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold text-stone-700 dark:text-stone-200 tabular-nums">
                        {formatMinutes(block.totalMinutes)}
                      </div>
                      <div className="text-xs text-muted">
                        {distinctScenes.size} scene{distinctScenes.size !== 1 ? "s" : ""}
                        {block.subScenes.length > distinctScenes.size &&
                          ` · ${block.subScenes.length} parts`}
                      </div>
                    </div>
                  </div>

                  {/* Actor chips with characters */}
                  {(blockActors.length > 0 || uncast.length > 0) && (
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {blockActors.map((actor) => {
                        const blockCharNames = (actorToChars.get(actor.id) ?? [])
                          .filter((cid) => blockCharIds.has(cid))
                          .map((cid) => resolveCharacterName(cid, characterAliases, play.castList));
                        return (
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
                            {blockCharNames.length > 0 && (
                              <span className="font-normal text-[10px]">
                                {blockCharNames.join(" / ")}
                              </span>
                            )}
                          </span>
                        );
                      })}
                      {uncast.length > 0 && (
                        <span className="text-xs px-2 py-1 rounded-lg border border-dashed border-stone-300 dark:border-stone-600 text-muted font-medium flex flex-col items-center text-center leading-tight">
                          <span>Not cast</span>
                          <span className="font-normal text-[10px]">{uncast.join(" / ")}</span>
                        </span>
                      )}
                    </div>
                  )}

                  {/* Sub-scene list */}
                  <div className="space-y-0.5">
                    {block.subScenes.map((ss, sIdx) => {
                      const scene = sceneById.get(ss.sceneId);
                      const act = sceneActMap.get(ss.sceneId);
                      if (!scene || !act) return null;

                      const hasGap = sIdx > 0 && playingOrder.get(ss.id)! - playingOrder.get(block.subScenes[sIdx - 1].id)! > 1;

                      const label = ss.totalParts > 1
                        ? `${scene.title} (Part ${PART_LABELS[ss.partIdx] ?? ss.partIdx + 1})`
                        : scene.title;

                      return (
                        <div key={ss.id}>
                          {hasGap && (
                            <div className="text-stone-300 dark:text-stone-600 text-xs text-center py-0.5">···</div>
                          )}
                          <div className="text-xs text-muted">
                            <div className="flex items-center gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-stone-200 dark:bg-stone-700 shrink-0" />
                              <span className="text-muted shrink-0">{act.title}</span>
                              <span className="flex-1 truncate">{label}</span>
                              <span className="tabular-nums text-muted shrink-0">
                                {formatMinutes(ss.minutes)}
                              </span>
                            </div>
                            {(() => {
                              const note = sceneDescriptions?.[ss.sceneId] || actDescriptions?.[act.id];
                              return note ? (
                                <div className="text-[10px] text-muted italic ml-4 truncate">{note}</div>
                              ) : null;
                            })()}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
              });
            })()}
          </div>
        )}
      </section>
    </div>
  );
}
