import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { DirectionPlace } from "@/lib/cuts/characterPart";
import { countOf } from "@/lib/ui/textUtils";
import Fold, { ALL_FINE, NothingFound } from "./Fold";

export interface RemovedCharacter {
  id: string;
  name: string;
  /** The director marked them for removal */
  isMarked: boolean;
  /** Nothing to say, no entrance and no exit: the same rule as on the character's card */
  isFullyCut: boolean;
  /** What is left of them in the draft */
  speeches: number;
  /** Those that list them, and those that only name them in their words */
  directions: DirectionPlace[];
  /** Whether one of them still lists them, which "Remove…" changes */
  isListed: boolean;
}

const AMBER = "text-amber-700 dark:text-amber-400";
const GREEN = "text-green-700 dark:text-green-400";
const DIVIDER = "border-t border-amber-200 dark:border-amber-800 px-3 py-2";

function Remaining({ count, one, many }: { count: number; one: string; many?: string }) {
  return (
    <div className={`flex items-center gap-1.5 ${count === 0 ? GREEN : AMBER}`}>
      <span>{count === 0 ? "✓" : "○"}</span>
      <span>{countOf(count, one, many)} remaining</span>
    </div>
  );
}

function CharacterCard({ character, projectId, isOpen, onToggle, onUnmark, onRemove, ref }: {
  character: RemovedCharacter;
  projectId: string;
  isOpen: boolean;
  onToggle: () => void;
  onUnmark?: () => void;
  onRemove?: () => void;
  ref?: React.Ref<HTMLDivElement>;
}) {
  const { id, name, isMarked, isFullyCut, speeches, directions, isListed } = character;
  const hasMentions = directions.length > 0;
  const arrow = isOpen ? "▲" : "▼";
  const showInScript = (
    <Link
      href={`/projects/${projectId}?character=${encodeURIComponent(id)}`}
      // So that Back opens this card again
      onClick={() => window.history.replaceState(null, "", `?tab=integrity&character=${encodeURIComponent(id)}`)}
      className="shrink-0 text-amber-800 dark:text-amber-200 underline decoration-dotted hover:text-amber-900 dark:hover:text-amber-100"
    >
      Show in script
    </Link>
  );

  const remove = onRemove && (!isFullyCut || isListed) && (
    <button onClick={onRemove} className="shrink-0 text-red-700 dark:text-red-400 hover:underline" title="Take them out of the script in one step">
      {isFullyCut ? "Remove the rest…" : "Remove…"}
    </button>
  );

  if (!isMarked && !hasMentions) {
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded border border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/50 text-xs">
        <span className={`${GREEN} shrink-0`}>✓</span>
        <span className="text-stone-600 dark:text-stone-300">{name}</span>
        <span className="text-muted ml-1">Auto-detected · Cleanly removed</span>
      </div>
    );
  }

  return (
    <div ref={ref} className="scroll-mt-20 rounded border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-xs overflow-hidden">
      {isMarked ? (
        <div className="flex items-center gap-2 px-3 py-2 text-amber-800 dark:text-amber-200 font-medium">
          <span className={`${AMBER} shrink-0`}>⚑</span>
          <span className="flex-1 min-w-0">{name}</span>
          <span className={`text-[10px] px-1.5 py-0.5 rounded font-normal shrink-0 ${isFullyCut ? `bg-green-100 dark:bg-green-900/40 ${GREEN}` : `bg-amber-100 dark:bg-amber-900/40 ${AMBER}`}`}>
            {isFullyCut ? "⚑ Marked · ✓ Fully cut" : "⚑ Marked"}
          </span>
          {remove && <span className="text-[10px] shrink-0 ml-1">{remove}</span>}
          {onUnmark && (
            <button onClick={onUnmark} className="text-muted hover:text-stone-800 dark:hover:text-stone-200 text-[10px] shrink-0 ml-1" title="Unmark for removal">
              × Unmark
            </button>
          )}
          {hasMentions && <button onClick={onToggle} className={`${AMBER} shrink-0 ml-1`}>{arrow}</button>}
        </div>
      ) : (
        <button
          onClick={onToggle}
          className="w-full flex items-center gap-2 px-3 py-2 text-left text-amber-800 dark:text-amber-200 font-medium hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
        >
          <span className={`${AMBER} shrink-0`}>⚠</span>
          <span className="flex-1 min-w-0">{name}</span>
          <span className="text-muted font-normal text-[10px]">Auto-detected</span>
          <span className={`${AMBER} shrink-0 font-normal`}>{countOf(directions.length, "SD")}</span>
          <span className={`${AMBER} shrink-0 ml-1`}>{arrow}</span>
        </button>
      )}

      {isMarked && (!isFullyCut || speeches > 0 || hasMentions) && (
        <div className={`${DIVIDER} flex items-end justify-between gap-2`}>
          <div className="space-y-1">
            <Remaining count={speeches} one="speech" many="speeches" />
            <Remaining count={directions.length} one="stage direction" />
          </div>
          {showInScript}
        </div>
      )}

      {isOpen && hasMentions && (
        <div className={`${DIVIDER} space-y-1.5`}>
          <div className="flex justify-between gap-2 mb-1">
            <span className={`${AMBER} font-medium`}>Still mentioned in stage directions</span>
            {!isMarked && <span className="flex gap-3">{remove}{showInScript}</span>}
          </div>
          {directions.map(({ text, actTitle, sceneTitle }, i) => (
            <div key={i} className="space-y-0.5">
              <div className="flex gap-1.5 text-amber-700 dark:text-amber-300">
                <span className={`${AMBER} shrink-0`}>{actTitle}</span>
                <span className={AMBER}>›</span>
                <span>{sceneTitle}</span>
              </div>
              <div className={`${AMBER} italic pl-2`}>&ldquo;{text}&rdquo;</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Characters marked for removal or fully cut, and what is still left of them. */
export default function RemovedCharacters({ characters, projectId, openCharacter, onToggleMarked, onRemove }: {
  /** The marked ones first */
  characters: RemovedCharacter[];
  projectId: string;
  /** Shown open when the page is reached by a link about this character */
  openCharacter?: string;
  onToggleMarked?: (characterId: string) => void;
  onRemove?: (characterId: string) => void;
}) {
  const [openIds, setOpenIds] = useState(new Set(openCharacter === undefined ? [] : [openCharacter]));
  const openedCard = useRef<HTMLDivElement>(null);
  // In braces, so that nothing is returned: scrollIntoView() gives a promise in newer browsers, and React would call it
  useEffect(() => { openedCard.current?.scrollIntoView(); }, []);

  function toggle(id: string) {
    setOpenIds((before) => {
      const after = new Set(before);
      if (!after.delete(id)) after.add(id);
      return after;
    });
  }

  const count = countOf(characters.length, "character");
  const note = characters.length === 0 ? ALL_FINE
    : characters.some((c) => c.directions.length > 0) ? <span className={`font-normal ${AMBER}`}>({count}, some with SD remnants)</span>
    : <span className="font-normal text-muted">({count})</span>;

  return (
    <Fold title="Removed / Flagged Characters" note={note} startOpen={openCharacter !== undefined}>
      {characters.length === 0 ? (
        <NothingFound>No removed or flagged characters in this draft.</NothingFound>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted mb-3">
            Characters marked for removal or fully cut, and the stage directions that still list them or have their name in the text.
          </p>
          {characters.map((character) => (
            <CharacterCard
              key={character.id}
              ref={character.id === openCharacter ? openedCard : undefined}
              character={character}
              projectId={projectId}
              isOpen={openIds.has(character.id)}
              onToggle={() => toggle(character.id)}
              onUnmark={onToggleMarked && (() => onToggleMarked(character.id))}
              onRemove={onRemove && (() => onRemove(character.id))}
            />
          ))}
        </div>
      )}
    </Fold>
  );
}
