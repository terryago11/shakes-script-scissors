"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useProject } from "@/lib/project/ProjectStore";
import { useAuditionMode } from "@/lib/ui/AuditionModeContext";
import { usePlay } from "@/lib/ui/usePlay";
import { computeQuickChanges, sceneLabel } from "@/lib/cuts/QuickChangeEngine";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { computeActorTime, computeStageTime } from "@/lib/cuts/StageTimeEngine";
import { computeDoublingLimits, fullyCutCharacters, type DoublingLimit } from "@/lib/cuts/CastingUtils";
import { speakersOffStage } from "@/lib/cuts/onStage";
import { isResolvedSpeech, resolveScene } from "@/lib/cuts/sceneUnits";
import { chosenOption, sameAssignments } from "@/lib/project/castOptions";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import { formatMinutes, formatMinutesSeconds } from "@/lib/ui/formatMinutes";
import type { Actor, ActorAssignment } from "@/types/project";
import AuditionBar from "./AuditionBar";
import CharacterCard, { type CompatEntry } from "./CharacterCard";
import SuggestPanel from "./SuggestPanel";

interface Props {
  playId: string;
}

type ActorSort = "az" | "lines" | "words" | "time" | "first";

const NO_LINKS: Array<[string, string]> = [];

export default function CastingManager({ playId }: Props) {
  const { project, activeCut, dispatch } = useProject();
  const audition = useAuditionMode();
  const params = useParams<{ projectId: string }>();
  const projectId = params?.projectId ?? "";
  const { play, error: playLoadError } = usePlay(playId);
  const [newActorName, setNewActorName] = useState("");
  const [editingActorId, setEditingActorId] = useState<string | null>(null);
  const [editingActorName, setEditingActorName] = useState("");
  const [confirmDeleteActorId, setConfirmDeleteActorId] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [actorSort, setActorSort] = useState<ActorSort>("az");
  const [fullCastBannerDismissed, setFullCastBannerDismissed] = useState(false);
  const [showUnassignConfirm, setShowUnassignConfirm] = useState(false);
  const [localDesiredCount, setLocalDesiredCount] = useState<number | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);

  // Auditions end when leaving the casting page
  const { leave: leaveAuditions } = audition;
  useEffect(() => leaveAuditions, [leaveAuditions]);

  const threshold = project?.settings?.quickChangeThresholdMinutes ?? 2.0;
  const minActorStageTime = project?.settings?.minActorStageTimeMinutes ?? 10;

  // Before any early returns (Rules of Hooks)
  const settings = project?.settings;
  const limits = useMemo(
    () => (activeCut && play ? computeDoublingLimits(play, activeCut, settings) : null),
    [activeCut, play, settings]
  );

  if (playLoadError) {
    return <div className="text-red-500 dark:text-red-400 text-sm p-6">{playLoadError}</div>;
  }

  if (!project || !play || !activeCut || !limits) {
    return <div className="text-stone-400 dark:text-stone-400 text-sm p-6">Loading…</div>;
  }

  // In Auditions everything below shows and changes the draft; otherwise the cast
  const { draft } = audition;
  const actors = project.actors;
  const assignments = draft ? draft.assignments : project.assignments;
  const castOptions = project.castOptions ?? [];
  const chosen = chosenOption(project);
  const characterLinks = draft?.characterLinks ?? activeCut.characterLinks ?? NO_LINKS;

  function applyToggleLink(charIdA: string, charIdB: string) {
    if (!draft) {
      dispatch({ type: "TOGGLE_CHARACTER_LINK", charIdA, charIdB });
      return;
    }
    const [a, b] = charIdA < charIdB ? [charIdA, charIdB] : [charIdB, charIdA];
    const others = characterLinks.filter(([x, y]) => !(x === a && y === b));
    audition.change({ characterLinks: others.length < characterLinks.length ? others : [...others, [a, b]] });
  }

  function applyDeleteActor(actorId: string) {
    dispatch({ type: "DELETE_ACTOR", actorId });
    if (draft && audition.dirty) audition.change({ assignments: assignments.filter((a) => a.actorId !== actorId) });
  }

  /** Everywhere an actor has parts, since removing them removes those too */
  function placesWithParts(actorId: string): string[] {
    const hasParts = (list: ActorAssignment[]) => list.some((a) => a.actorId === actorId);
    return [
      ...(hasParts(project!.assignments) ? ["the current cast"] : []),
      ...castOptions.filter((o) => hasParts(o.assignments)).map((o) => `${o.order} · ${o.name}`),
      ...(audition.dirty && hasParts(assignments) ? ["this draft"] : []),
    ];
  }

  function applyAssignCharacter(characterId: string, actorId: string | null) {
    if (!draft) {
      dispatch({ type: "ASSIGN_CHARACTER", characterId, actorId });
      return;
    }
    const others = assignments.filter((a) => a.characterId !== characterId);
    audition.change({ assignments: actorId ? [...others, { characterId, actorId }] : others });
  }

  function applySuggestion(mode: "replace" | "extend", nextActors: Actor[], nextAssignments: ActorAssignment[]) {
    if (draft) {
      // Actors are shared by all options, so new ones are added at once
      dispatch({ type: "BULK_SET_CAST", actors: nextActors, assignments: project!.assignments });
      audition.change({ assignments: nextAssignments });
    } else if (mode === "extend") {
      dispatch({ type: "BULK_SET_CAST", actors: nextActors, assignments: nextAssignments });
    } else {
      const count = new Set(nextAssignments.map((a) => a.actorId)).size;
      dispatch({ type: "REPLACE_CAST", actors: nextActors, assignments: nextAssignments, name: `Suggested, ${count} actors` });
    }
  }

  function handleAddActor() {
    const name = newActorName.trim();
    if (!name) return;
    dispatch({ type: "ADD_ACTOR", name });
    setNewActorName("");
  }

  const nameOf = (charId: string) => resolveCharacterName(charId, activeCut.characterAliases, play.castList);
  const sceneLabels = new Map(play.acts.flatMap((act) => act.scenes.map((s) => [s.id, sceneLabel(act, s)])));

  const { lineCounts } = computeCuts(play, activeCut, assignments, actors);
  const stageTime = computeStageTime(play, activeCut, settings);

  // Everyone with something to say, in the text or in this cut
  const speakingChars = play.castList.filter((c) => {
    const lines = lineCounts.byCharacter[c.id];
    return lines.original > 0 || lines.afterCut > 0;
  });
  const fullyCutCharIds = fullyCutCharacters(play, activeCut, lineCounts.byCharacter);
  const markedSet = new Set(activeCut.markedForRemoval ?? []);
  const effectivelyExcludedIds = new Set([...fullyCutCharIds, ...markedSet]);
  const activeChars = speakingChars
    .filter((c) => !effectivelyExcludedIds.has(c.id))
    .map((c) => ({ id: c.id, name: nameOf(c.id) }));

  // A removed character needs no actor, so whoever is down for the part has no clash with it
  const withoutExcluded = (list: ActorAssignment[]) => list.filter((a) => !effectivelyExcludedIds.has(a.characterId));
  const activeAssignments = withoutExcluded(assignments);
  const charToActor: Record<string, string> = Object.fromEntries(activeAssignments.map((a) => [a.characterId, a.actorId]));
  const quickChangesOf = (list: ActorAssignment[]) => computeQuickChanges(play, activeCut, withoutExcluded(list), settings).warnings;
  const quickChanges = quickChangesOf(assignments);

  // How many kept directions name each character, and in what order the actors first speak
  const directionCounts = new Map<string, number>();
  const actorsByFirstLine: string[] = [];
  for (const scene of play.acts.flatMap((act) => act.scenes)) {
    for (const resolved of resolveScene(scene, activeCut, play.castList)) {
      if (resolved.status === "cut") continue;
      if (isResolvedSpeech(resolved)) {
        for (const charId of resolved.speakers) {
          const actorId = charToActor[charId];
          if (actorId && !actorsByFirstLine.includes(actorId)) actorsByFirstLine.push(actorId);
        }
      } else {
        for (const charId of resolved.characters) directionCounts.set(charId, (directionCounts.get(charId) ?? 0) + 1);
      }
    }
  }

  // Characters who speak in a scene where no entrance brings them on, so clashes there are unknown
  const offStageSpeakers = [...speakersOffStage(play, activeCut)]
    .map(([sceneId, ids]) => ({ sceneId, charIds: [...ids].filter((id) => id && !effectivelyExcludedIds.has(id)) }))
    .filter(({ charIds }) => charIds.length > 0);

  // Characters on one actor who meet on stage, or may
  const conflictsPerChar = new Map<string, number>();
  const conflictsList: Array<{ actorId: string; charA: string; charB: string; limit: DoublingLimit }> = [];
  for (const [charA, others] of limits) {
    for (const [charB, limit] of others) {
      if (limit.reason === "quickChange" || !charToActor[charA] || charToActor[charA] !== charToActor[charB]) continue;
      conflictsPerChar.set(charA, (conflictsPerChar.get(charA) ?? 0) + 1);
      if (charA < charB) conflictsList.push({ actorId: charToActor[charA], charA, charB, limit });
    }
  }

  // For each character: the set of actor IDs that would cause a doubling conflict
  function getConflictingActorIds(charId: string): Set<string> {
    const conflicting = new Set<string>();
    for (const [otherId, limit] of limits!.get(charId) ?? []) {
      if (limit.reason !== "quickChange" && charToActor[otherId]) conflicting.add(charToActor[otherId]);
    }
    return conflicting;
  }

  // Compatibility lists: for each assigned character, which other characters can/can't share the actor
  const compatibilityMap = new Map<string, CompatEntry[]>();
  for (const char of activeChars) {
    const actorId = charToActor[char.id];
    if (!actorId) continue;
    const actorCharIds = activeAssignments.filter((a) => a.actorId === actorId).map((a) => a.characterId);
    compatibilityMap.set(char.id, activeChars.filter((other) => other.id !== char.id).map((other) => {
      const entry = { charId: other.id, charName: other.name };
      if (charToActor[other.id] === actorId) return { ...entry, status: "ok", assigned: true };
      for (const actorCharId of actorCharIds) {
        const limit = limits.get(actorCharId)?.get(other.id);
        if (!limit) continue;
        const name = nameOf(actorCharId);
        const reason = limit.reason === "together" ? `On stage with ${name}`
          : limit.reason === "unplaced" ? `Speaks in a scene with ${name}, where an entrance is missing`
          : `Quick change < ${threshold}m from ${name}`;
        return { ...entry, status: "conflict", reason, assigned: false };
      }
      return { ...entry, status: "ok", assigned: false };
    }));
  }

  // Build a Map<charId, Set<charId>> from the cut's character links
  const linkedCharIdsMap = new Map<string, Set<string>>();
  for (const [a, b] of characterLinks) {
    if (!linkedCharIdsMap.has(a)) linkedCharIdsMap.set(a, new Set());
    if (!linkedCharIdsMap.has(b)) linkedCharIdsMap.set(b, new Set());
    linkedCharIdsMap.get(a)!.add(b);
    linkedCharIdsMap.get(b)!.add(a);
  }

  // Link violation: any "must double" linked character is assigned to a different actor
  const hasLinkViolationMap = new Map<string, boolean>();
  for (const char of speakingChars) {
    const myActor = charToActor[char.id];
    const linkedIds = linkedCharIdsMap.get(char.id);
    if (!myActor || !linkedIds) continue;
    const hasViolation = [...linkedIds].some((linkedId) => {
      const linkedActor = charToActor[linkedId];
      return linkedActor && linkedActor !== myActor;
    });
    if (hasViolation) hasLinkViolationMap.set(char.id, true);
  }

  // #17 Per-actor stats (from effective casting)
  const actorStatsMap = new Map<string, { lines: number; words: number; time: number }>();
  const actorTime = computeActorTime(stageTime, assignments);
  for (const actor of actors) {
    actorStatsMap.set(actor.id, {
      lines: lineCounts.byActor[actor.id].afterCut,
      words: lineCounts.words.byActor[actor.id].afterCut,
      time: actorTime[actor.id]?.minutes ?? 0,
    });
  }

  // #18 Sort actors
  const firstLine = (actorId: string) => {
    const index = actorsByFirstLine.indexOf(actorId);
    return index === -1 ? Infinity : index;
  };
  const sortedActors = [...actors].sort((a, b) => {
    const sa = actorStatsMap.get(a.id) ?? { lines: 0, words: 0, time: 0 };
    const sb = actorStatsMap.get(b.id) ?? { lines: 0, words: 0, time: 0 };
    switch (actorSort) {
      case "lines": return sb.lines - sa.lines || a.name.localeCompare(b.name);
      case "words": return sb.words - sa.words || a.name.localeCompare(b.name);
      case "time":  return sb.time - sa.time || a.name.localeCompare(b.name);
      case "first": return Math.sign(firstLine(a.id) - firstLine(b.id)) || a.name.localeCompare(b.name);
      default:      return a.name.localeCompare(b.name);
    }
  });

  // #21 Full cast banner
  const isFullyCast = activeChars.length > 0 && activeChars.every((c) => charToActor[c.id]);

  const compareHint = "Toggle Auditions to compare casting options";

  return (
    <div>
    <div className="max-w-4xl mx-auto px-6 py-8">
      {/* Casting header */}
      <div className="flex items-center gap-3 mb-2">
        <h1 className="text-2xl font-bold text-stone-800 dark:text-stone-100">Casting</h1>
        <span className="text-xs text-stone-400 dark:text-stone-500 mt-1">
          {chosen
            ? chosen.aheadOfCast
              ? `${chosen.order} · ${chosen.name} was changed in Auditions. Choose it there to use the changes.`
              : `${chosen.order} · ${chosen.name} | ${compareHint}`
            : castOptions.length > 0
              ? compareHint
              : <span className="italic">Toggle Auditions to manage cast options</span>
          }
        </span>
      </div>
      <p className="text-stone-500 dark:text-stone-400 text-sm mb-6">
        Assign actors to characters. One actor can play multiple characters (double-casting).
      </p>

      {/* ── Auditions option chip bar ──────────────────────────────────────── */}
      {draft && (
        <AuditionBar
          project={project}
          play={play}
          activeCut={activeCut}
          draft={draft}
          characterLinks={characterLinks}
          lineCounts={lineCounts}
          stageTime={stageTime}
        />
      )}

      {/* Actor management */}
      <div className="mb-8">
        {/* Section header with sort */}
        <div className="flex items-center gap-3 mb-3">
          <h2 className="text-sm font-semibold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
            Actors
          </h2>
          {actors.length > 1 && (
            <div className="ml-auto flex items-center gap-1.5 text-xs text-stone-400 dark:text-stone-500">
              <label htmlFor="actor-sort">Sort:</label>
              <select
                id="actor-sort"
                value={actorSort}
                onChange={(e) => setActorSort(e.target.value as ActorSort)}
                className="border border-stone-200 dark:border-stone-700 rounded px-1.5 py-0.5 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 text-xs focus:outline-none focus:ring-1 focus:ring-amber-400"
              >
                <option value="az">A–Z</option>
                <option value="lines">Lines</option>
                <option value="words">Words</option>
                <option value="time">Stage Time</option>
                <option value="first">First Appearance</option>
              </select>
            </div>
          )}
        </div>

        <div className="flex gap-2 mb-3">
          <input
            type="text"
            placeholder="Actor name…"
            aria-label="Actor name"
            value={newActorName}
            onChange={(e) => setNewActorName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAddActor()}
            className="flex-1 border border-stone-300 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
          <button
            onClick={handleAddActor}
            disabled={!newActorName.trim()}
            title={!newActorName.trim() ? "Enter an actor name to add" : undefined}
            className="px-4 py-2 text-sm bg-amber-500 text-white rounded-lg hover:bg-amber-600 disabled:opacity-50"
          >
            Add Actor
          </button>
          <button
            onClick={() => setSuggestOpen(true)}
            className="px-4 py-2 text-sm border border-stone-300 dark:border-stone-600 text-stone-600 dark:text-stone-300 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
            title="Suggest the minimum number of actors needed (greedy doubling algorithm)"
          >
            Suggest
          </button>
          <button
            onClick={() => setShowUnassignConfirm(true)}
            disabled={assignments.length === 0}
            className="px-4 py-2 text-sm border border-stone-300 dark:border-stone-600 text-stone-500 dark:text-stone-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 hover:border-red-300 dark:hover:border-red-800 hover:text-red-600 dark:hover:text-red-400 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:border-stone-300 disabled:hover:text-stone-500"
            title="Remove all character-to-actor assignments"
          >
            Unassign all
          </button>
          <button
            onClick={() => setShowHelp((v) => !v)}
            className={`px-2 py-2 text-sm rounded-lg border transition-colors ${
              showHelp
                ? "border-stone-400 dark:border-stone-500 bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200"
                : "border-stone-200 dark:border-stone-700 text-stone-400 dark:text-stone-400 hover:text-stone-600 dark:hover:text-stone-300 hover:border-stone-300 dark:hover:border-stone-600"
            }`}
            title="How does Suggest work?"
            aria-pressed={showHelp}
          >
            ?
          </button>
        </div>

        {/* Unassign all inline confirmation */}
        {showUnassignConfirm && (
          <div className="mb-4 flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-sm text-red-800 dark:text-red-200">
            <span className="flex-1">
              {draft
                ? `Remove all character assignments from this draft of "${draft.name}"?`
                : "Remove all character assignments? This cannot be undone."}
            </span>
            <button
              onClick={() => {
                if (draft) audition.change({ assignments: [] });
                else dispatch({ type: "BULK_SET_CAST", actors, assignments: [] });
                setShowUnassignConfirm(false);
              }}
              className="px-3 py-1 rounded border border-red-400 bg-red-500 text-white text-xs hover:bg-red-600 shrink-0"
            >
              Unassign all
            </button>
            <button
              onClick={() => setShowUnassignConfirm(false)}
              className="px-3 py-1 rounded border border-stone-300 dark:border-stone-600 text-stone-600 dark:text-stone-300 text-xs hover:bg-stone-100 dark:hover:bg-stone-800 shrink-0"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Algorithm help text */}
        {showHelp && (
          <div className="mb-4 rounded-lg border border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 px-4 py-3 text-xs text-stone-500 dark:text-stone-400 space-y-2 leading-relaxed">
            <p>
              <strong className="text-stone-600 dark:text-stone-300">How the suggestion works:</strong>{" "}
              Characters are treated as nodes in a graph. Two characters share an edge — and
              therefore <em>cannot</em> be doubled — if they are ever on stage simultaneously,
              if both speak in a scene where the script gives one of them no entrance, or if the gap
              between one&apos;s exit and the other&apos;s entrance is below the quick-change threshold (currently <strong className="text-stone-700 dark:text-stone-200">{threshold} min</strong>).
              The algorithm fills the largest parts first, then clusters smaller parts onto
              actors with the fewest accumulated lines, minimising the total actor count.
            </p>
            <p>
              <strong className="text-stone-600 dark:text-stone-300">Must-double links</strong> (the{" "}
              <span className="font-mono text-stone-600 dark:text-stone-300">+ must double</span> button on each
              character card) let you pin two characters to always share the same actor,
              regardless of quick-change constraints. Use them to encode dramaturgical
              choices — e.g. Theseus/Oberon or Hippolyta/Titania — <em>before</em> running
              Suggest. Links are stored per cut and carried over when you clone a cut.
            </p>

            {/* About doubling */}
            <div className="pt-2 border-t border-stone-200 dark:border-stone-700 space-y-2">
              <p>
                <strong className="text-stone-600 dark:text-stone-300">About doubling.</strong>{" "}
                Scholars distinguish three kinds: <em>deficiency</em> doubling (economic necessity — not
                enough actors), <em>emergency</em> doubling (last-minute substitution), and{" "}
                <em>virtuoso</em> doubling (an artistic choice made to generate theatrical or thematic
                resonance). The Suggest algorithm handles deficiency; you shape the rest.
              </p>
              <p>
                <strong className="text-stone-600 dark:text-stone-300">Thematic pairs.</strong>{" "}
                When one actor plays two characters, audiences carry associations from the first role
                into the second — creating an implicit comparison, contrast, or commentary. Classic
                Shakespeare pairings: Ghost/Claudius (<em>Hamlet</em>), Theseus–Oberon / Hippolyta–Titania
                (<em>A Midsummer Night&apos;s Dream</em>), Cordelia/Fool (<em>King Lear</em>),
                Angelo/Claudio (<em>Measure for Measure</em>). Use Character Links to encode these
                choices before running Suggest.
              </p>
              <p>
                <strong className="text-stone-600 dark:text-stone-300">Practical constraints.</strong>{" "}
                Characters who are ever on stage simultaneously cannot share an actor
                (the Matrix tab shows overlap). Quick-change time — the gap between an exit and a
                re-entrance — is the other hard limit; the tool flags gaps below your threshold.
                Shakespeare designed his plays for 9–12 actors; doubling was built into the
                dramaturgy, not bolted on after the fact.
              </p>
              <p className="text-stone-400 dark:text-stone-500 italic">
                — adapted from Brett Gamboa, <em>Shakespeare&apos;s Double Plays</em> (Cambridge UP, 2018)
              </p>
            </div>
          </div>
        )}

        {suggestOpen && (
          <SuggestPanel
            chars={activeChars}
            actors={actors}
            assignments={assignments}
            limits={limits}
            lineCounts={Object.fromEntries(activeChars.map((c) => [c.id, lineCounts.byCharacter[c.id].afterCut]))}
            links={characterLinks}
            desiredCount={draft ? draft.desiredActorCount ?? null : localDesiredCount}
            onDesiredCountChange={(count) =>
              draft ? audition.change({ desiredActorCount: count ?? undefined }) : setLocalDesiredCount(count)
            }
            replaceHint={draft
              ? "Cast every part again in this draft"
              : "Cast every part again. The cast you have now stays available in Auditions."}
            onApply={applySuggestion}
            onClose={() => setSuggestOpen(false)}
            nameOf={nameOf}
            sceneLabels={sceneLabels}
          />
        )}

        {/* Actor chips */}
        {sortedActors.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {sortedActors.map((actor) => {
              const isEditing = editingActorId === actor.id;
              const isConfirmingDelete = confirmDeleteActorId === actor.id;
              const assignedCharIds = assignments
                .filter((a) => a.actorId === actor.id)
                .map((a) => a.characterId);
              const assignedCount = assignedCharIds.length;
              const stats = actorStatsMap.get(actor.id) ?? { lines: 0, words: 0, time: 0 };
              const isLowTime = stats.time > 0 && stats.time < minActorStageTime;
              const actorConflictCount = conflictsList.filter((c) => c.actorId === actor.id).length;
              const actorQuickChangeCount = quickChanges.filter((w) => w.actorId === actor.id).length;

              // Resolve display names for assigned characters (deduplicated)
              const assignedCharNames = [...new Set(assignedCharIds.map(nameOf))];

              if (isConfirmingDelete) {
                return (
                  <div
                    key={actor.id}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-sm"
                  >
                    <span className="text-red-700 dark:text-red-300 text-xs">
                      Remove {actor.name}, and their parts in {placesWithParts(actor.id).join(", ")}?
                    </span>
                    <button
                      onClick={() => {
                        applyDeleteActor(actor.id);
                        setConfirmDeleteActorId(null);
                      }}
                      className="text-xs text-red-600 dark:text-red-400 font-medium hover:text-red-800 dark:hover:text-red-300"
                    >
                      Yes
                    </button>
                    <button
                      onClick={() => setConfirmDeleteActorId(null)}
                      className="text-xs text-stone-400 dark:text-stone-400 hover:text-stone-600 dark:hover:text-stone-400"
                    >
                      Cancel
                    </button>
                  </div>
                );
              }

              return (
                <div
                  key={actor.id}
                  className={`group/chip flex items-start gap-2 px-3 py-2 rounded-lg border bg-white dark:bg-stone-900 text-sm ${
                    isLowTime
                      ? "border-amber-300 dark:border-amber-700 border-l-2"
                      : "border-stone-200 dark:border-stone-700"
                  }`}
                >
                  <label
                    className="w-3 h-3 rounded-full cursor-pointer shrink-0 mt-0.5 transition-shadow hover:ring-2 hover:ring-offset-1 hover:ring-stone-400"
                    style={{ backgroundColor: actor.color }}
                    title="Click to change color"
                  >
                    <input
                      type="color"
                      aria-label={`Color for ${actor.name}`}
                      value={actor.color}
                      onChange={(e) => dispatch({ type: "UPDATE_ACTOR", actorId: actor.id, name: actor.name, color: e.target.value })}
                      className="sr-only"
                    />
                  </label>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1">
                      {isEditing ? (
                        <input
                          autoFocus
                          type="text"
                          aria-label={`New name for ${actor.name}`}
                          value={editingActorName}
                          onChange={(e) => setEditingActorName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && editingActorName.trim()) {
                              dispatch({ type: "UPDATE_ACTOR", actorId: actor.id, name: editingActorName.trim(), color: actor.color });
                              setEditingActorId(null);
                            } else if (e.key === "Escape") {
                              setEditingActorId(null);
                            }
                          }}
                          onBlur={() => {
                            if (editingActorName.trim()) {
                              dispatch({ type: "UPDATE_ACTOR", actorId: actor.id, name: editingActorName.trim(), color: actor.color });
                            }
                            setEditingActorId(null);
                          }}
                          className="text-stone-700 dark:text-stone-200 bg-transparent border-b border-stone-400 dark:border-stone-500 focus:outline-none focus:border-amber-500 w-24 text-sm"
                        />
                      ) : (
                        <span
                          className="group/name flex items-center gap-1 cursor-text"
                          title="Click to rename"
                          onClick={() => {
                            setEditingActorId(actor.id);
                            setEditingActorName(actor.name);
                          }}
                        >
                          <span className="text-stone-700 dark:text-stone-200 hover:text-stone-900 dark:hover:text-stone-100">{actor.name}</span>
                          <span className="text-stone-300 dark:text-stone-600 opacity-0 group-hover/name:opacity-100 transition-opacity text-xs select-none" aria-hidden>✎</span>
                        </span>
                      )}
                      {isLowTime && (
                        <span className="text-amber-500 text-xs ml-0.5" title={`Stage time below ${minActorStageTime} min threshold`}>⚠</span>
                      )}
                      {actorConflictCount > 0 && (
                        <span className="text-red-500 text-xs ml-0.5" title={`${actorConflictCount} doubling conflict${actorConflictCount > 1 ? "s" : ""}`}>🚫 {actorConflictCount}</span>
                      )}
                      {actorQuickChangeCount > 0 && (
                        <span className="text-amber-500 text-xs ml-0.5" title={`${actorQuickChangeCount} quick change${actorQuickChangeCount > 1 ? "s" : ""}`}>⚡ {actorQuickChangeCount}</span>
                      )}
                      <button
                        onClick={() => {
                          if (placesWithParts(actor.id).length > 0) {
                            setConfirmDeleteActorId(actor.id);
                          } else {
                            applyDeleteActor(actor.id);
                          }
                        }}
                        className="ml-1 text-xs text-stone-300 dark:text-stone-600 hover:text-red-400 dark:hover:text-red-500"
                        title="Remove actor"
                        aria-label={`Remove ${actor.name}`}
                      >
                        ✕
                      </button>
                    </div>
                    {assignedCharNames.length > 0 && (
                      <div className="text-xs text-stone-400 dark:text-stone-400 mt-0.5 leading-snug">
                        {assignedCharNames.join(", ")}
                      </div>
                    )}
                    {/* #17 Actor stats */}
                    {assignedCount > 0 && (stats.lines > 0 || stats.words > 0 || stats.time > 0) && (
                      <div className={`text-xs mt-0.5 tabular-nums ${isLowTime ? "text-amber-600 dark:text-amber-400" : "text-stone-400 dark:text-stone-500"}`}>
                        {stats.lines > 0 && `${stats.lines.toLocaleString()} lines`}
                        {stats.lines > 0 && stats.words > 0 && " · "}
                        {stats.words > 0 && `${stats.words.toLocaleString()} words`}
                        {(stats.lines > 0 || stats.words > 0) && stats.time > 0 && " · "}
                        {stats.time > 0 && formatMinutes(stats.time)}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Doubling Conflicts */}
      <div className="mb-8">
        <div className="flex items-center gap-4 mb-3">
          <h2 className="text-sm font-semibold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
            Doubling Conflicts
          </h2>
        </div>
        {conflictsList.length === 0 ? (
          <p className="text-sm text-stone-400 dark:text-stone-400">
            {offStageSpeakers.length === 0
              ? "No doubling conflicts detected."
              : "No doubling conflicts found among the entrances in the script. See below for what may be missing."}
          </p>
        ) : (
          <div className="space-y-2">
            {conflictsList.map((c, i) => {
              const actor = actors.find((a) => a.id === c.actorId);
              return (
                <div
                  key={i}
                  className="px-4 py-3 rounded border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-red-500 shrink-0">🚫</span>
                    <div className="flex items-center gap-1.5 min-w-0">
                      {actor && (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: actor.color }}
                        />
                      )}
                      <span className="font-medium text-stone-700 dark:text-stone-200 shrink-0">
                        {actor?.name ?? c.actorId}
                      </span>
                    </div>
                    <span className="text-stone-500 dark:text-stone-400 min-w-0">
                      {nameOf(c.charA)} + {nameOf(c.charB)} —{" "}
                      {c.limit.reason === "together"
                        ? "simultaneously on stage"
                        : `both speak in ${c.limit.sceneIds.map((id) => sceneLabels.get(id)).join("; ")}, where one has no entrance`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {offStageSpeakers.length > 0 && (
          <div className="mt-3 px-4 py-3 rounded border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-sm text-stone-600 dark:text-stone-300">
            <p className="font-medium text-amber-800 dark:text-amber-300">
              These characters speak in scenes where no entrance brings them on
            </p>
            <p className="mt-1 text-xs">
              So the page cannot tell who they meet there, and Suggest does not double them with anyone else who
              speaks in the scene unless you ask for fewer actors than the minimum. To settle it, open the scene
              in <Link href={`/projects/${projectId}`} className="underline decoration-dotted">Script</Link> and
              add them to an entrance with Edit SDs.
            </p>
            <ul className="mt-2 space-y-0.5 text-xs">
              {offStageSpeakers.map(({ sceneId, charIds }) => (
                <li key={sceneId}>
                  <span className="text-stone-400 dark:text-stone-500">{sceneLabels.get(sceneId)}:</span>{" "}
                  {charIds.map(nameOf).join(", ")}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Quick-change warnings */}
      <div className="mb-8">
        <div className="flex items-center gap-4 mb-3">
          <h2 className="text-sm font-semibold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
            Quick-change Warnings
          </h2>
          <div className="text-xs text-stone-400 dark:text-stone-500 ml-auto">
            Threshold: {threshold} min <span className="text-stone-300 dark:text-stone-600">(change in Settings ⚙)</span>
          </div>
        </div>

        {quickChanges.length === 0 ? (
          <p className="text-sm text-stone-400 dark:text-stone-400">
            No quick changes detected below {threshold} min.
          </p>
        ) : (
          <div className="space-y-2">
            {quickChanges.map((w, i) => {
              const actor = actors.find((a) => a.id === w.actorId);
              return (
                <div
                  key={i}
                  className="px-4 py-3 rounded border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-sm"
                >
                  {/* Row 1: actor · characters · gap */}
                  <div className="flex items-center gap-3">
                    <span className="text-amber-500 shrink-0">⚡</span>
                    <div className="flex items-center gap-1.5 min-w-0">
                      {actor && (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: actor.color }}
                        />
                      )}
                      <span className="font-medium text-stone-700 dark:text-stone-200 shrink-0">
                        {actor?.name ?? w.actorId}
                      </span>
                    </div>
                    <span className="text-stone-500 dark:text-stone-400 truncate min-w-0">
                      {nameOf(w.exitCharacterId)} → {nameOf(w.enterCharacterId)}
                    </span>
                    <span className="ml-auto shrink-0 font-medium text-amber-700 dark:text-amber-300 tabular-nums">
                      {formatMinutesSeconds(w.gapMinutes)} gap
                    </span>
                  </div>
                  {/* Row 2: act / scene / original line location */}
                  <div className="mt-1 ml-6 text-xs text-stone-400 dark:text-stone-400 tabular-nums">
                    {w.exitLocation} → {w.enterLocation}
                    <span className="ml-1.5 text-stone-300 dark:text-stone-600">(original lines)</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* #21 Full cast banner */}
      {isFullyCast && !draft && !fullCastBannerDismissed && (
        <div className="mb-4 flex items-center gap-3 px-4 py-3 rounded-lg border border-green-300 dark:border-green-800 bg-green-50 dark:bg-green-950/40 text-sm">
          <span className="text-green-600 dark:text-green-400 shrink-0">✓</span>
          <span className="text-green-800 dark:text-green-300 flex-1">
            All characters cast.{" "}
            <Link
              href={`/projects/${projectId}/dashboard?tab=rehearsal`}
              className="underline decoration-dotted hover:text-green-900 dark:hover:text-green-200"
            >
              Check the Rehearsal tab →
            </Link>{" "}
            for suggested rehearsal blocks.
          </span>
          <button
            onClick={() => setFullCastBannerDismissed(true)}
            className="text-green-500 dark:text-green-500 hover:text-green-700 dark:hover:text-green-300 text-lg leading-none shrink-0"
            aria-label="Dismiss"
          >
            ×
          </button>
        </div>
      )}

      {/* Character assignments */}
      <h2 className="text-sm font-semibold text-stone-500 dark:text-stone-400 uppercase tracking-wider mb-3">
        Characters
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {(() => {
          const quickChangeCharIds = new Set<string>(
            quickChanges.flatMap((w) => [w.exitCharacterId, w.enterCharacterId])
          );
          return speakingChars.map((char) => (
            <CharacterCard
              key={char.id}
              character={char}
              assignedActorId={assignments.find((a) => a.characterId === char.id)?.actorId ?? null}
              actors={actors}
              onAssign={(actorId) => applyAssignCharacter(char.id, actorId)}
              conflictCount={conflictsPerChar.get(char.id) ?? 0}
              conflictingActorIds={getConflictingActorIds(char.id)}
              isFullyCut={fullyCutCharIds.has(char.id)}
              isMarkedForRemoval={markedSet.has(char.id)}
              onToggleMarkedForRemoval={() =>
                dispatch({ type: "TOGGLE_MARK_FOR_REMOVAL", characterId: char.id })
              }
              lineCounts={lineCounts.byCharacter[char.id]}
              wordCounts={lineCounts.words.byCharacter[char.id]}
              stageMinutes={stageTime.byCharacter[char.id]?.minutes}
              alias={activeCut.characterAliases?.[char.id]}
              onSetAlias={(alias) =>
                dispatch({ type: "SET_CHARACTER_ALIAS", characterId: char.id, alias })
              }
              linkedCharIds={linkedCharIdsMap.get(char.id)}
              allActiveChars={activeChars}
              onToggleLink={(otherId) => applyToggleLink(char.id, otherId)}
              compatibilityList={compatibilityMap.get(char.id)}
              hasLinkViolation={hasLinkViolationMap.get(char.id) ?? false}
              sdRemnantCount={directionCounts.get(char.id)}
              projectId={projectId}
              hasQuickChange={quickChangeCharIds.has(char.id)}
            />
          ));
        })()}
      </div>

    </div>
    </div>
  );
}
