import { useMemo, useState, type ReactNode } from "react";
import { suggestMinimumCast, type DoublingLimits, type SuggestResult } from "@/lib/cuts/CastingUtils";
import type { QuickChangeWarning } from "@/lib/cuts/QuickChangeEngine";
import { newActors } from "@/lib/project/castOptions";
import { formatMinutesSeconds } from "@/lib/ui/formatMinutes";
import type { Actor, ActorAssignment } from "@/types/project";

type Mode = "replace" | "extend";

interface Props {
  /** The characters to cast: speaking parts that are not cut */
  chars: Array<{ id: string; name: string }>;
  actors: Actor[];
  assignments: ActorAssignment[];
  limits: DoublingLimits;
  lineCounts: Record<string, number>;
  links: Array<[string, string]>;
  /** How many actors the show should have in all. Null = as few as possible. */
  desiredCount: number | null;
  onDesiredCountChange: (count: number | null) => void;
  /** Where Replace leaves the cast there is now */
  replaceHint: string;
  /** The warnings the page would show for a cast */
  quickChangesOf: (assignments: ActorAssignment[]) => QuickChangeWarning[];
  onApply: (mode: Mode, actors: Actor[], assignments: ActorAssignment[]) => void;
  onClose: () => void;
  nameOf: (charId: string) => string;
  sceneLabels: Map<string, string>;
}

/** What a suggestion asks of the actors */
function Costs({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <div className="mt-2 pt-2 border-t border-amber-200 dark:border-amber-800 rounded bg-amber-50 dark:bg-amber-950/40 px-2 py-1.5 text-xs text-amber-700 dark:text-amber-400">
      <p className="font-medium text-amber-800 dark:text-amber-300 mb-1">{heading}</p>
      <ul className="space-y-0.5">{children}</ul>
    </div>
  );
}

interface Preview {
  mode: Mode;
  /** What the suggestion was worked out for. When any of it changes, the suggestion is out of date. */
  basis: unknown[];
  result: SuggestResult;
  /** Who gets each group of `result`: actors without a part first, then new ones */
  performers: Actor[];
  /** The whole cast with the suggestion in it */
  assignments: ActorAssignment[];
  /** Those the suggestion brings with it */
  quickChanges: QuickChangeWarning[];
}

export default function SuggestPanel({
  chars, actors, assignments, limits, lineCounts, links, desiredCount, onDesiredCountChange,
  replaceHint, quickChangesOf, onApply, onClose, nameOf, sceneLabels,
}: Props) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const basis = [actors, assignments, limits, links];

  const charIds = new Set(chars.map((c) => c.id));
  const alreadyCast = Object.fromEntries(
    assignments.filter((a) => charIds.has(a.characterId)).map((a) => [a.characterId, a.actorId])
  );
  const unassigned = chars.filter((c) => !alreadyCast[c.id]);
  const busyIds = new Set(Object.values(alreadyCast));

  function suggest(mode: Mode, desired: number | null): SuggestResult {
    const toCast = mode === "replace" ? chars : unassigned;
    const ownLinks = links.filter(([a, b]) => charIds.has(a) && charIds.has(b));
    return suggestMinimumCast(toCast, limits, {
      lineCounts,
      links: ownLinks,
      desiredActorCount: desired === null ? undefined : desired - (mode === "extend" ? busyIds.size : 0),
      alreadyCast: mode === "extend" ? alreadyCast : {},
    });
  }

  const minimums = useMemo(
    () => ({
      replace: suggest("replace", null).naturalMinimum,
      extend: busyIds.size + suggest("extend", null).naturalMinimum,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    basis
  );

  function run(mode: Mode) {
    const result = suggest(mode, desiredCount);
    const free = mode === "replace" ? actors : actors.filter((a) => !busyIds.has(a.id));
    const reused = free.slice(0, result.groups.length);
    const performers = [...reused, ...newActors(result.groups.length - reused.length, actors)];
    const suggested = [
      ...result.joins.map(({ charId, actorId }) => ({ characterId: charId, actorId })),
      ...result.groups.flatMap((group, i) => group.map((characterId) => ({ characterId, actorId: performers[i].id }))),
    ];
    const isNew = new Set(suggested.map((a) => a.characterId));
    const nextAssignments = mode === "replace" ? suggested : [...assignments, ...suggested];
    setPreview({
      mode, basis, result, performers,
      assignments: nextAssignments,
      quickChanges: quickChangesOf(nextAssignments)
        .filter((w) => isNew.has(w.exitCharacterId) || isNew.has(w.enterCharacterId)),
    });
  }

  function apply({ mode, performers, assignments }: Preview) {
    const known = new Set(actors.map((a) => a.id));
    onApply(mode, [...actors, ...performers.filter((a) => !known.has(a.id))], assignments);
    onClose();
  }

  if (!preview || preview.basis.some((value, i) => value !== basis[i])) {
    return (
      <div className="mb-4 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-4 py-3 space-y-3">
        {preview && (
          <p className="text-sm text-amber-700 dark:text-amber-400">The cast changed after this suggestion. Suggest again.</p>
        )}
        <div className="flex items-center gap-3 text-sm">
          <label htmlFor="desired-actors" className="text-stone-600 dark:text-stone-300 shrink-0">
            Desired # of actors:
          </label>
          <input
            id="desired-actors"
            type="number"
            min={1}
            value={desiredCount ?? ""}
            placeholder={String(minimums.replace)}
            onChange={(e) => {
              const count = parseInt(e.target.value, 10);
              onDesiredCountChange(count >= 1 ? count : null);
            }}
            className="w-20 border border-stone-300 dark:border-stone-600 rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 bg-white dark:bg-stone-800 dark:text-stone-200"
          />
          <span className="text-xs text-stone-400 dark:text-stone-500">
            algorithm minimum: {minimums.replace}
            {busyIds.size > 0 && unassigned.length > 0 && ` with Replace, ${minimums.extend} with Extend`}
          </span>
        </div>
        {actors.length > 0 && (
          <p className="text-sm text-stone-700 dark:text-stone-200">
            You already have {actors.length} actor{actors.length !== 1 ? "s" : ""}. What would you like to do?
          </p>
        )}
        <div className="flex gap-2">
          {actors.length === 0 ? (
            <button
              onClick={() => run("replace")}
              className="flex-1 text-sm px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 transition-colors"
            >
              Suggest
            </button>
          ) : (
            <>
              <button
                onClick={() => run("replace")}
                className="flex-1 text-sm px-3 py-2 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/60 transition-colors"
              >
                <span className="font-medium">Replace</span>
                <span className="block text-xs opacity-70 font-normal mt-0.5">{replaceHint}</span>
              </button>
              <button
                onClick={() => run("extend")}
                disabled={unassigned.length === 0}
                title={unassigned.length === 0 ? "All characters are already assigned" : undefined}
                className="flex-1 text-sm px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span className="font-medium">Extend</span>
                <span className="block text-xs opacity-70 font-normal mt-0.5">Keep the cast and fill the parts nobody plays yet</span>
              </button>
            </>
          )}
          <button
            onClick={onClose}
            className="px-3 py-2 text-sm border border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  const { mode, result, performers, quickChanges } = preview;
  const castBefore = mode === "extend" ? busyIds.size : 0;
  const total = castBefore + result.groups.length;
  const minimum = castBefore + result.naturalMinimum;
  const rows = [
    ...[...new Set(result.joins.map((j) => j.actorId))].map((actorId) => ({
      actor: actors.find((a) => a.id === actorId),
      verb: " also plays",
      charIds: result.joins.filter((j) => j.actorId === actorId).map((j) => j.charId),
    })),
    ...result.groups.map((group, i) => ({ actor: performers[i], verb: "", charIds: group })),
  ];

  return (
    <div className="mb-4 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-4 py-3">
      <div className="flex items-center gap-3 mb-2">
        <span className="text-sm font-medium text-stone-700 dark:text-stone-200">
          Suggested: {total} actor{total !== 1 ? "s" : ""}
          {mode === "extend" && ` in all, ${castBefore} already cast`}
          {total === minimum
            ? " (minimum)"
            : total < minimum
              ? ` (minimum is ${minimum} — see below what that costs)`
              : ` (minimum is ${minimum})`}
        </span>
        <div className="ml-auto flex gap-2">
          <button
            onClick={() => apply(preview)}
            className="text-xs px-3 py-1.5 bg-amber-500 text-white rounded-lg hover:bg-amber-600"
          >
            Apply
          </button>
          <button
            onClick={onClose}
            className="text-xs px-3 py-1.5 border border-stone-300 dark:border-stone-600 text-stone-600 dark:text-stone-300 rounded-lg hover:bg-white dark:hover:bg-stone-800"
          >
            Dismiss
          </button>
        </div>
      </div>
      {desiredCount !== null && total !== desiredCount && (
        <p className="text-xs text-amber-700 dark:text-amber-400 mb-2">
          You asked for {desiredCount}.{" "}
          {total < desiredCount
            ? `There are only enough parts for ${total}.`
            : `${castBefore} actors already have parts, and Extend keeps them.`}
        </p>
      )}
      <div className="space-y-1 mb-2">
        {rows.map(({ actor, verb, charIds }, i) => (
          <div key={i} className="flex items-start gap-2 text-xs">
            <span className="w-3 h-3 rounded-full mt-0.5 shrink-0" style={{ backgroundColor: actor?.color }} />
            <span className="text-stone-500 dark:text-stone-400 shrink-0">{actor?.name}{verb}:</span>
            <span className="text-stone-700 dark:text-stone-200">{[...new Set(charIds.map(nameOf))].join(", ")}</span>
          </div>
        ))}
      </div>
      {result.conflicts.length > 0 && (
        <Costs heading="🚫 These pairs share an actor although they are, or may be, on stage together:">
          {result.conflicts.map(({ charA, charB, limit }) => (
            <li key={`${charA}|${charB}`}>
              {nameOf(charA)} / {nameOf(charB)} —{" "}
              {limit.reason === "together"
                ? `${formatMinutesSeconds(limit.minutes)} together`
                : `both speak in ${limit.sceneIds.map((id) => sceneLabels.get(id)).join("; ")}, one of them while off stage`}
            </li>
          ))}
        </Costs>
      )}
      {quickChanges.length > 0 && (
        <Costs heading="⚡ There is too little time for these costume changes:">
          {quickChanges.map((w, i) => (
            <li key={i}>
              {nameOf(w.exitCharacterId)} → {nameOf(w.enterCharacterId)} — {formatMinutesSeconds(w.gapMinutes)}, {w.enterLocation}
            </li>
          ))}
        </Costs>
      )}
    </div>
  );
}
