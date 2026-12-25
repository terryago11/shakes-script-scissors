import Link from "next/link";
import { useMemo } from "react";
import { BRING_BACK_HINT } from "@/components/RemoveCharacterDialog";
import { characterParts, NO_PART, whatBecameOf, whereStillFound } from "@/lib/cuts/characterPart";
import { onFirstClick } from "@/lib/ui/onFirstClick";
import { countOf } from "@/lib/ui/textUtils";
import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";

interface AbsentCharacter {
  id: string;
  name: string;
  /** Nothing left to say and no entrance or exit. Otherwise only marked for removal. */
  isGone: boolean;
}

interface Props {
  play: Play;
  activeCut: Cut;
  characters: AbsentCharacter[];
  nameOf: (characterId: string) => string;
  projectId: string;
  onBringBack: (characterId: string) => void;
  onRemove: (characterId: string) => void;
  onUnmark: (characterId: string) => void;
}

const ACTION = "text-xs text-muted underline decoration-dotted hover:text-stone-800 dark:hover:text-stone-200";

/** Characters who need no actor, because the draft has nothing left of them or the director marked them for removal. */
export default function NotInDraft({ play, activeCut, characters, nameOf, projectId, onBringBack, onRemove, onUnmark }: Props) {
  const isEmpty = characters.length === 0;
  const parts = useMemo(() => (isEmpty ? null : characterParts(play, activeCut)), [isEmpty, play, activeCut]);
  return (
    <>
      {/* Read out by screen readers when a card goes to the list or comes back, because the pressed button goes with it */}
      <p role="status" className="sr-only">
        {isEmpty ? "Everyone is in this draft." : `Not in this draft: ${characters.map((c) => c.name).join(", ")}.`}
      </p>
      {parts && (
        <section className="mt-8">
          <h2 className="text-sm font-semibold text-muted uppercase tracking-wider mb-1">Not in this draft</h2>
          <p className="text-xs text-muted mb-3">They need no actor. Whoever was cast stays noted, in case they come back.</p>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-lg">
            {characters.map(({ id, name, isGone }) => {
              const part = parts.get(id) ?? NO_PART;
              const mentions = part.directions.length + part.namedOnly.length;
              const left = isGone ? whereStillFound(part).join(", ") : [
                ...(part.speeches > 0 ? [countOf(part.speeches, "speech", "speeches")] : []),
                ...(mentions > 0 ? [countOf(mentions, "stage direction")] : []),
              ].join(" and ");
              const lost = whatBecameOf(part, nameOf).join(" · ");
              return (
                <li key={id} className="px-4 py-2 sm:flex sm:items-baseline gap-x-3">
                  <span className="text-sm font-semibold text-muted">{isGone ? <s>{name}</s> : `⚑ ${name}`}</span>
                  <span className="ml-3 sm:ml-0 flex-1 text-xs text-muted">
                    {isGone ? lost : "Marked for removal"}
                    {left && (
                      <>
                        {!isGone ? ", but " : lost && " · "}
                        <Link
                          href={`/projects/${projectId}/dashboard?tab=integrity&character=${encodeURIComponent(id)}`}
                          className="text-amber-700 dark:text-amber-400 underline decoration-dotted hover:text-amber-900 dark:hover:text-amber-200"
                        >
                          {isGone ? left : `still in ${left}`}
                        </Link>
                      </>
                    )}
                  </span>
                  <span className="flex gap-3 mt-1 sm:mt-0 shrink-0">
                    <Link href={`/projects/${projectId}?character=${encodeURIComponent(id)}`} aria-label={`Show in script: ${name}`} className={ACTION}>Show in script</Link>
                    {(!isGone || part.directions.length > 0) && (
                      <button onClick={onFirstClick(() => onRemove(id))} aria-label={`Remove ${isGone ? "the rest of " : ""}${name}…`} className={ACTION}>
                        {isGone ? "Remove the rest…" : "Remove…"}
                      </button>
                    )}
                    {isGone ? (
                      <button onClick={onFirstClick(() => onBringBack(id))} aria-label={`Bring back ${name}`} className={ACTION} title={BRING_BACK_HINT}>Bring back</button>
                    ) : (
                      <button onClick={onFirstClick(() => onUnmark(id))} aria-label={`Unmark ${name}`} className={ACTION}>Unmark</button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
