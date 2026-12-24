import Link from "next/link";
import { whatBecameOf, type CharacterPart } from "@/lib/cuts/characterPart";
import { countOf } from "@/lib/ui/textUtils";

export interface AbsentCharacter {
  id: string;
  name: string;
  part: CharacterPart;
  /** Nothing left to say and no entrance or exit. Otherwise only marked for removal. */
  isGone: boolean;
}

interface Props {
  characters: AbsentCharacter[];
  nameOf: (characterId: string) => string;
  projectId: string;
  onBringBack: (characterId: string) => void;
  onRemove: (characterId: string) => void;
  onUnmark: (characterId: string) => void;
}

const ACTION = "text-xs text-muted underline decoration-dotted hover:text-stone-800 dark:hover:text-stone-200";

/** Characters who need no actor, because the draft has nothing left of them or the director marked them for removal. */
export default function NotInDraft({ characters, nameOf, projectId, onBringBack, onRemove, onUnmark }: Props) {
  if (characters.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="text-sm font-semibold text-muted uppercase tracking-wider mb-1">Not in this draft</h2>
      <p className="text-xs text-muted mb-3">They need no actor. Whoever was cast stays noted, in case they come back.</p>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-lg">
        {characters.map(({ id, name, part, isGone }) => {
          const mentions = part.directions.length + part.namedOnly.length;
          const left = [
            ...(part.speeches > 0 ? [countOf(part.speeches, "speech", "speeches")] : []),
            ...(mentions > 0 ? [countOf(mentions, "stage direction")] : []),
          ].join(" and ");
          return (
            <li key={id} className="px-4 py-2 sm:flex sm:items-baseline gap-x-3">
              <span className="text-sm font-semibold text-muted">{isGone ? <s>{name}</s> : `⚑ ${name}`}</span>
              <span className="ml-3 sm:ml-0 flex-1 text-xs text-muted">
                {isGone ? whatBecameOf(part, nameOf).join(" · ") : "Marked for removal"}
                {left && (
                  <>
                    {isGone ? " · " : ", but "}
                    <Link
                      href={`/projects/${projectId}/dashboard?tab=integrity&character=${encodeURIComponent(id)}`}
                      className="text-amber-700 dark:text-amber-400 underline decoration-dotted hover:text-amber-900 dark:hover:text-amber-200"
                    >
                      still in {left}
                    </Link>
                  </>
                )}
              </span>
              <span className="flex gap-3 mt-1 sm:mt-0 shrink-0">
                <Link href={`/projects/${projectId}?character=${encodeURIComponent(id)}`} className={ACTION}>Show in script</Link>
                {isGone ? (
                  <button onClick={() => onBringBack(id)} className={ACTION} title="Give them back all that the play has for them">Bring back</button>
                ) : (
                  <>
                    <button onClick={() => onRemove(id)} className={ACTION}>Remove…</button>
                    <button onClick={() => onUnmark(id)} className={ACTION}>Unmark</button>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
