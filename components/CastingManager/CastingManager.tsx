"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useProject } from "@/lib/project/ProjectStore";
import { useAuditionMode } from "@/lib/ui/AuditionModeContext";
import { usePlay } from "@/lib/ui/usePlay";
import { computeQuickChanges, labelScenes } from "@/lib/cuts/QuickChangeEngine";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { computeActorTime, computeStageTime, findMissingDirections } from "@/lib/cuts/StageTimeEngine";
import { charactersToCast, computeDoublingLimits, fullyCutCharacters, hasLines, needNoActor, type DoublingLimit } from "@/lib/cuts/CastingUtils";
import { firstScenes, namesakeScenes } from "@/lib/cuts/namesakes";
import { chosenOption, followingOption, toggleLink } from "@/lib/project/castOptions";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import { formatMinutes, formatMinutesSeconds } from "@/lib/ui/formatMinutes";
import { onFirstClick } from "@/lib/ui/onFirstClick";
import { countOf } from "@/lib/ui/textUtils";
import type { Actor, ActorAssignment } from "@/types/project";
import { MissingDirectionsNotice } from "@/components/MissingDirections";
import RemoveCharacterDialog from "@/components/RemoveCharacterDialog";
import AuditionBar from "./AuditionBar";
import CharacterCard, { type CompatEntry } from "./CharacterCard";
import NotInDraft from "./NotInDraft";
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
  /** The number typed in Suggest, for the option on trial or for the cast. An option gets it with Apply. */
  const [typedCount, setTypedCount] = useState<{ optionId?: string; count: number | null } | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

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
    return <div className="text-red-600 dark:text-red-400 text-sm p-6">{playLoadError}</div>;
  }

  if (!project || !play || !activeCut || !limits) {
    return <div className="text-muted text-sm p-6">Loading…</div>;
  }

  // In Auditions everything below shows and changes the draft; otherwise the cast
  const { draft } = audition;
  const actors = project.actors;
  const assignments = draft ? draft.assignments : project.assignments;
  const castOptions = project.castOptions ?? [];
  const chosen = chosenOption(project);
  const following = followingOption(project);
  const characterLinks = draft?.characterLinks ?? activeCut.characterLinks ?? NO_LINKS;
  const desiredCount = typedCount && typedCount.optionId === draft?.id ? typedCount.count : draft?.desiredActorCount ?? null;

  function applyToggleLink(charIdA: string, charIdB: string) {
    if (draft) audition.change({ characterLinks: toggleLink(characterLinks, charIdA, charIdB) });
    else dispatch({ type: "TOGGLE_CHARACTER_LINK", charIdA, charIdB });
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
      audition.change({ assignments: nextAssignments, desiredActorCount: desiredCount ?? undefined });
      setTypedCount(null); // it is in the draft now, and is saved or dropped with it
    } else if (mode === "extend") {
      dispatch({ type: "BULK_SET_CAST", actors: nextActors, assignments: nextAssignments });
    } else {
      const count = new Set(nextAssignments.filter((a) => toCast.has(a.characterId)).map((a) => a.actorId)).size;
      dispatch({ type: "REPLACE_CAST", actors: nextActors, assignments: nextAssignments, name: `Suggested, ${countOf(count, "actor")}` });
    }
  }

  function handleAddActor() {
    const name = newActorName.trim();
    if (!name) return;
    dispatch({ type: "ADD_ACTOR", name });
    setNewActorName("");
  }

  const nameOf = (charId: string) => resolveCharacterName(charId, activeCut.characterAliases, play.castList);
  const sceneLabels = labelScenes(play);

  const stageTime = computeStageTime(play, activeCut, settings);

  const fullyCutCharIds = fullyCutCharacters(play, activeCut);
  const effectivelyExcludedIds = needNoActor(play, activeCut);
  // A removed character needs no actor, so whoever is down for the part has no clash with it
  const withoutExcluded = (list: ActorAssignment[]) => list.filter((a) => !effectivelyExcludedIds.has(a.characterId));
  const activeAssignments = withoutExcluded(assignments);
  const { lineCounts } = computeCuts(play, activeCut, activeAssignments, actors);
  const toCast = charactersToCast(play, activeCut, lineCounts.byCharacter);
  const shownChars = play.castList.filter((c) => toCast.has(c.id));
  const activeChars = shownChars.map((c) => ({ id: c.id, name: nameOf(c.id) }));
  const absent = play.castList.filter((c) => effectivelyExcludedIds.has(c.id) && hasLines(lineCounts.byCharacter[c.id]))
    .map((c) => ({ id: c.id, name: nameOf(c.id) }));
  // Characters of one name are told apart by where they first speak
  const sceneOf = namesakeScenes(play, activeCut, [...activeChars, ...absent]);
  const labelled = ({ id, name }: { id: string; name: string }) => ({ id, name: sceneOf.has(id) ? `${name} (${sceneOf.get(id)})` : name });
  const labelledChars = activeChars.map(labelled);

  const charToActor: Record<string, string> = Object.fromEntries(activeAssignments.map((a) => [a.characterId, a.actorId]));
  const quickChangesOf = (list: ActorAssignment[]) => computeQuickChanges(play, activeCut, withoutExcluded(list), settings).warnings;
  const quickChanges = quickChangesOf(assignments);

  const missingDirections = findMissingDirections(play, activeCut);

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
    compatibilityMap.set(char.id, labelledChars.filter((other) => other.id !== char.id).map((other) => {
      const entry = { charId: other.id, charName: other.name };
      if (charToActor[other.id] === actorId) return { ...entry, status: "ok", assigned: true };
      for (const actorCharId of actorCharIds) {
        const limit = limits.get(actorCharId)?.get(other.id);
        if (!limit) continue;
        const name = nameOf(actorCharId);
        const reason = limit.reason === "together" ? `On stage with ${name}`
          : limit.reason === "unplaced" ? `Speaks in a scene with ${name}, one of them while off stage`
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
  for (const char of shownChars) {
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
  const actorTime = computeActorTime(stageTime, activeAssignments);
  for (const actor of actors) {
    actorStatsMap.set(actor.id, {
      lines: lineCounts.byActor[actor.id].afterCut,
      words: lineCounts.words.byActor[actor.id].afterCut,
      time: actorTime[actor.id]?.minutes ?? 0,
    });
  }

  // #18 Sort actors
  const actorsBySpeech = [...firstScenes(play, activeCut).keys()].map((charId) => charToActor[charId]);
  const firstLine = (actorId: string) => {
    const index = actorsBySpeech.indexOf(actorId);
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
        {!draft && (
          <span className="text-xs text-muted mt-1">
            {chosen
              ? chosen.aheadOfCast
                ? `${chosen.order} · ${chosen.name} was changed in Auditions. Choose it there to use the changes.`
                : `${chosen.order} · ${chosen.name} | ${compareHint}`
              : castOptions.length > 0
                ? compareHint
                : <span className="italic">Toggle Auditions to manage cast options</span>
            }
          </span>
        )}
      </div>
      <p className="text-muted text-sm mb-6">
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
          stageTime={stageTime}
        />
      )}

      {/* Actor management */}
      <div className="mb-8">
        {/* Section header with sort */}
        <div className="flex items-center gap-3 mb-3">
          <h2 className="text-sm font-semibold text-muted uppercase tracking-wider">
            Actors
          </h2>
          {actors.length > 1 && (
            <div className="ml-auto flex items-center gap-1.5 text-xs text-muted">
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

        <div className="flex flex-wrap gap-2 mb-3">
          <input
            type="text"
            placeholder="Actor name…"
            aria-label="Actor name"
            value={newActorName}
            onChange={(e) => setNewActorName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAddActor()}
            className="flex-1 min-w-48 border border-stone-300 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
          <button
            onClick={handleAddActor}
            disabled={!newActorName.trim()}
            title={!newActorName.trim() ? "Enter an actor name to add" : undefined}
            className="px-4 py-2 text-sm bg-amber-500 text-stone-950 rounded-lg hover:bg-amber-400 disabled:opacity-50"
          >
            Add Actor
          </button>
          <button
            onClick={() => setSuggestOpen(true)}
            className="px-4 py-2 text-sm border border-stone-300 dark:border-stone-600 text-stone-600 dark:text-stone-300 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
            title="Suggest who plays what, with few actors"
          >
            Suggest
          </button>
          <button
            onClick={() => setShowUnassignConfirm(true)}
            disabled={assignments.length === 0}
            className="px-4 py-2 text-sm border border-stone-300 dark:border-stone-600 text-muted rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 hover:border-red-300 dark:hover:border-red-800 hover:text-red-700 dark:hover:text-red-400 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:border-stone-300 disabled:hover:text-stone-500"
            title="Remove all character-to-actor assignments"
          >
            Unassign all
          </button>
          <button
            onClick={() => setShowHelp((v) => !v)}
            className={`px-2 py-2 text-sm rounded-lg border transition-colors ${
              showHelp
                ? "border-stone-400 dark:border-stone-500 bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200"
                : "border-stone-200 dark:border-stone-700 text-muted hover:text-stone-800 dark:hover:text-stone-200 hover:border-stone-300 dark:hover:border-stone-600"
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
                : `Remove all character assignments${following ? `, also from the saved option "${following.order} · ${following.name}"` : ""}? This cannot be undone.`}
            </span>
            <button
              onClick={() => {
                if (draft) audition.change({ assignments: [] });
                else dispatch({ type: "BULK_SET_CAST", actors, assignments: [] });
                setShowUnassignConfirm(false);
              }}
              className="px-3 py-1 rounded border border-red-400 bg-red-600 text-white text-xs hover:bg-red-700 shrink-0"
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
          <div className="mb-4 rounded-lg border border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 px-4 py-3 text-xs text-muted space-y-2 leading-relaxed">
            <p>
              <strong className="text-stone-600 dark:text-stone-300">How the suggestion works:</strong>{" "}
              Characters are treated as nodes in a graph. Two characters share an edge — and
              therefore <em>cannot</em> be doubled — if they are ever on stage simultaneously,
              if both speak in a scene and one of them does so while off stage, or if the gap
              between one&apos;s exit and the other&apos;s entrance is below the quick-change threshold (currently <strong className="text-stone-700 dark:text-stone-200">{threshold} min</strong>).
              The parts that are hardest to place are cast first, each with the actor
              who has the fewest lines among them, or with a new actor if there is none. Then the
              app looks for a way with one actor fewer, until it finds none. Very rarely a smaller
              cast exists that it does not find.
              Characters with the same name share an actor where they can.
            </p>
            <p>
              <strong className="text-stone-600 dark:text-stone-300">Must-double links</strong> (the{" "}
              <span className="font-mono text-stone-600 dark:text-stone-300">+ must double</span> button on each
              character card) let you pin two characters to always share the same actor,
              even when they are on stage together or have too little time to change. The preview then
              tells you. Use them to encode dramaturgical choices — e.g. Theseus/Oberon or
              Hippolyta/Titania — <em>before</em> running Suggest. The pairs belong to the cast, so they are the same in every draft.
            </p>

            {/* About doubling */}
            <div className="pt-2 border-t border-stone-200 dark:border-stone-700 space-y-2">
              <p>
                <strong className="text-stone-600 dark:text-stone-300">About doubling.</strong>{" "}
                Arthur Colby Sprague distinguished three kinds: <em>deficiency</em> doubling (economic necessity — not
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
                Angelo/Claudio (<em>Measure for Measure</em>, with a stand-in for Claudio, who is silent
                in the last scene). Use <strong>+ must double</strong> to encode these choices before
                running Suggest.
              </p>
              <p>
                <strong className="text-stone-600 dark:text-stone-300">Practical constraints.</strong>{" "}
                Characters who are ever on stage simultaneously cannot share an actor
                (once a part has an actor, <strong>can also play</strong> on its card shows with whom it
                clashes). Quick-change time — the gap between an exit and a re-entrance — is the other
                hard limit; the tool flags gaps below your threshold.
                Gamboa argues that Shakespeare&apos;s plays were designed to work better with ten or twelve
                actors than with twenty, so that doubling is part of the dramaturgy.
              </p>
              <p className="text-muted italic">
                Brett Gamboa, <em>Shakespeare&apos;s Double Plays</em> (Cambridge UP, 2018); A. C. Sprague,{" "}
                <em>The Doubling of Parts in Shakespeare&apos;s Plays</em> (Society for Theatre Research, 1966)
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
            desiredCount={desiredCount}
            onDesiredCountChange={(count) => setTypedCount({ optionId: draft?.id, count })}
            quickChangesOf={quickChangesOf}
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
              const assignedCharIds = activeAssignments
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
                        dispatch({ type: "DELETE_ACTOR", actorId: actor.id });
                        setConfirmDeleteActorId(null);
                      }}
                      className="text-xs text-red-600 dark:text-red-400 font-medium hover:text-red-800 dark:hover:text-red-300"
                    >
                      Yes
                    </button>
                    <button
                      onClick={() => setConfirmDeleteActorId(null)}
                      className="text-xs text-muted hover:text-stone-800 dark:hover:text-stone-200"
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
                          {/* For the keyboard. A click goes on to the name around it. */}
                          <button aria-label={`Rename ${actor.name}`} className="text-muted opacity-0 group-hover/name:opacity-100 focus-visible:opacity-100 transition-opacity text-xs">✎</button>
                        </span>
                      )}
                      {isLowTime && (
                        <span className="text-amber-700 dark:text-amber-400 text-xs ml-0.5" title={`Stage time below ${minActorStageTime} min threshold`}>⚠</span>
                      )}
                      {actorConflictCount > 0 && (
                        <span className="text-red-600 dark:text-red-400 text-xs ml-0.5" title={`${actorConflictCount} doubling conflict${actorConflictCount > 1 ? "s" : ""}`}>🚫 {actorConflictCount}</span>
                      )}
                      {actorQuickChangeCount > 0 && (
                        <span className="text-amber-700 dark:text-amber-400 text-xs ml-0.5" title={`${actorQuickChangeCount} quick change${actorQuickChangeCount > 1 ? "s" : ""}`}>⚡ {actorQuickChangeCount}</span>
                      )}
                      <button
                        onClick={onFirstClick(() => {
                          if (placesWithParts(actor.id).length > 0) {
                            setConfirmDeleteActorId(actor.id);
                          } else {
                            dispatch({ type: "DELETE_ACTOR", actorId: actor.id });
                          }
                        })}
                        className="ml-1 text-xs text-muted hover:text-red-600 dark:hover:text-red-400"
                        title="Remove actor"
                        aria-label={`Remove ${actor.name}`}
                      >
                        ✕
                      </button>
                    </div>
                    {assignedCharNames.length > 0 && (
                      <div className="text-xs text-muted mt-0.5 leading-snug">
                        {assignedCharNames.join(", ")}
                      </div>
                    )}
                    {/* #17 Actor stats */}
                    {assignedCount > 0 && (stats.lines > 0 || stats.words > 0 || stats.time > 0) && (
                      <div className={`text-xs mt-0.5 tabular-nums ${isLowTime ? "text-amber-700 dark:text-amber-400" : "text-muted"}`}>
                        {stats.lines > 0 && countOf(stats.lines, "line")}
                        {stats.lines > 0 && stats.words > 0 && " · "}
                        {stats.words > 0 && countOf(stats.words, "word")}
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
          <h2 className="text-sm font-semibold text-muted uppercase tracking-wider">
            Doubling Conflicts
          </h2>
        </div>
        {conflictsList.length === 0 ? (
          <p className="text-sm text-muted">
            {missingDirections.size === 0
              ? "No doubling conflicts detected."
              : "No doubling conflicts found. Some entrances or exits are missing in the script, see below."}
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
                    <span className="text-red-600 dark:text-red-400 shrink-0">🚫</span>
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
                    <span className="text-muted min-w-0">
                      {nameOf(c.charA)} + {nameOf(c.charB)} —{" "}
                      {c.limit.reason === "together"
                        ? "simultaneously on stage"
                        : `both speak in ${c.limit.sceneIds.map((id) => sceneLabels.get(id)).join("; ")}, one of them while off stage`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-3">
          <MissingDirectionsNotice
            play={play}
            missing={missingDirections}
            characterAliases={activeCut.characterAliases}
            uncertain="who meets whom there"
          />
        </div>
      </div>

      {/* Quick-change warnings */}
      <div className="mb-8">
        <div className="flex items-center gap-4 mb-3">
          <h2 className="text-sm font-semibold text-muted uppercase tracking-wider">
            Quick-change Warnings
          </h2>
          <div className="text-xs text-muted ml-auto">
            Threshold: {threshold} min <span className="text-muted">({draft ? "to change it, exit Auditions and open Settings ⚙" : "change in Settings ⚙"})</span>
          </div>
        </div>

        {quickChanges.length === 0 ? (
          <p className="text-sm text-muted">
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
                    <span className="text-amber-700 dark:text-amber-400 shrink-0">⚡</span>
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
                    <span className="text-muted truncate min-w-0">
                      {nameOf(w.exitCharacterId)} → {nameOf(w.enterCharacterId)}
                    </span>
                    <span className="ml-auto shrink-0 font-medium text-amber-700 dark:text-amber-300 tabular-nums">
                      {formatMinutesSeconds(w.gapMinutes)} gap
                    </span>
                  </div>
                  {/* Row 2: act / scene / original line location */}
                  <div className="mt-1 ml-6 text-xs text-muted tabular-nums">
                    {w.exitLocation} → {w.enterLocation}
                    <span className="ml-1.5 text-muted">(original lines)</span>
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
          <span className="text-green-700 dark:text-green-400 shrink-0">✓</span>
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
            className="text-green-700 dark:text-green-400 hover:text-green-900 dark:hover:text-green-300 text-lg leading-none shrink-0"
            aria-label="Dismiss"
          >
            ×
          </button>
        </div>
      )}

      {/* Character assignments */}
      <h2 className="text-sm font-semibold text-muted uppercase tracking-wider mb-3">
        Characters
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {(() => {
          const quickChangeCharIds = new Set<string>(
            quickChanges.flatMap((w) => [w.exitCharacterId, w.enterCharacterId])
          );
          return shownChars.map((char) => (
            <CharacterCard
              key={char.id}
              character={char}
              assignedActorId={assignments.find((a) => a.characterId === char.id)?.actorId ?? null}
              actors={actors}
              onAssign={(actorId) => applyAssignCharacter(char.id, actorId)}
              conflictCount={conflictsPerChar.get(char.id) ?? 0}
              conflictingActorIds={getConflictingActorIds(char.id)}
              onMarkForRemoval={() => dispatch({ type: "TOGGLE_MARK_FOR_REMOVAL", characterId: char.id })}
              onRemove={() => setRemovingId(char.id)}
              lineCounts={lineCounts.byCharacter[char.id]}
              wordCounts={lineCounts.words.byCharacter[char.id]}
              stageMinutes={stageTime.byCharacter[char.id]?.minutes}
              firstScene={sceneOf.get(char.id)}
              alias={activeCut.characterAliases?.[char.id]}
              onSetAlias={(alias) =>
                dispatch({ type: "SET_CHARACTER_ALIAS", characterId: char.id, alias })
              }
              linkedChars={labelledChars.filter(({ id }) => linkedCharIdsMap.get(char.id)?.has(id))}
              allActiveChars={labelledChars}
              onToggleLink={(otherId) => applyToggleLink(char.id, otherId)}
              compatibilityList={compatibilityMap.get(char.id)}
              hasLinkViolation={hasLinkViolationMap.get(char.id) ?? false}
              hasQuickChange={quickChangeCharIds.has(char.id)}
            />
          ));
        })()}
      </div>
      <NotInDraft
        play={play}
        activeCut={activeCut}
        characters={absent.map((c) => ({ ...labelled(c), isGone: fullyCutCharIds.has(c.id) }))}
        nameOf={nameOf}
        projectId={projectId}
        onBringBack={(characterId) => dispatch({ type: "BRING_BACK_CHARACTER", play, characterId })}
        onRemove={setRemovingId}
        onUnmark={(characterId) => dispatch({ type: "TOGGLE_MARK_FOR_REMOVAL", characterId })}
      />
      {removingId && (
        <RemoveCharacterDialog play={play} activeCut={activeCut} characterId={removingId} onClose={() => setRemovingId(null)} />
      )}

    </div>
    </div>
  );
}
