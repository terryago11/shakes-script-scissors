"use client";

import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import MissingDirections, { countMissing } from "@/components/MissingDirections";
import { characterActivity } from "@/lib/cuts/characterActivity";
import type { MissingDirections as Missing, StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import { countOf } from "@/lib/ui/textUtils";
import Fold, { ALL_FINE, NothingFound } from "./Fold";
import NameDiagnostics from "./NameDiagnostics";
import RemovedCharacters, { type RemovedCharacter } from "./RemovedCharacters";

/** A list of characters the director may want to look at. `count`: what to say of each at the right. */
function CharacterWarnings({ title, description, characters }: {
  title: string;
  description: string;
  characters: Array<{ id: string; name: string; count?: string }>;
}) {
  if (characters.length === 0) return null;
  return (
    <div className="min-w-0">
      <h2 className="text-sm font-semibold text-muted uppercase tracking-wider mb-1">{title}</h2>
      <p className="text-xs text-muted mb-3">{description}</p>
      <div className="space-y-1.5">
        {characters.map(({ id, name, count }) => (
          <div key={id} className="flex items-center gap-2 px-3 py-2 rounded border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900/50 text-xs">
            <span className="text-amber-700 dark:text-amber-400 shrink-0">⚠</span>
            <span className="flex-1 min-w-0 truncate text-stone-600 dark:text-stone-300">{name}</span>
            {count && <span className="text-muted shrink-0 tabular-nums">{count}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

interface Props {
  play: Play;
  activeCut: Cut;
  stageTime: StageTimeResult;
  /** Scene ID → whose entrance or exit is not written there, and who speaks from off stage */
  missingDirections: Map<string, Missing>;
  /** Characters with nothing left to do in the cut */
  fullyCut: Set<string>;
  characterAliases?: Record<string, string>;
  /** Shown open when the page is reached by a link about this character */
  openCharacter?: string;
  onToggleMarkedForRemoval?: (characterId: string) => void;
}

export default function IntegrityChecks({ play, activeCut, stageTime, missingDirections, fullyCut, characterAliases, openCharacter, onToggleMarkedForRemoval }: Props) {
  const nameOf = (id: string) => resolveCharacterName(id, characterAliases, play.castList);

  const missingCount = countMissing(missingDirections);
  const silent = stageTime.warnings.flatMap((w) => (w.type === "entrance-only" ? [{ id: w.characterId, name: nameOf(w.characterId) }] : []));
  const nearlyCut = stageTime.warnings.flatMap((w) => (w.type === "few-lines"
    ? [{ id: w.characterId, name: nameOf(w.characterId), count: countOf(w.lineCount ?? 0, "line") }] : []));
  const issueCount = missingCount + silent.length + nearlyCut.length;

  const activity = characterActivity(play, activeCut);
  const marked = activeCut.markedForRemoval ?? [];
  const removed = (id: string): RemovedCharacter => ({
    id,
    name: nameOf(id),
    isMarked: marked.includes(id),
    isFullyCut: fullyCut.has(id) && Boolean(activity.get(id)?.speaksInOriginal),
    speeches: activity.get(id)?.speeches ?? 0,
    directions: activity.get(id)?.directions ?? [],
  });
  const foundCut = [...activity.keys()].map(removed)
    .filter((c) => c.isFullyCut && !c.isMarked)
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div>
      <Fold
        title="Entrance/Exit Checks"
        note={issueCount > 0 ? <span className="font-normal text-amber-700 dark:text-amber-400">({countOf(issueCount, "issue")})</span> : ALL_FINE}
      >
        {issueCount > 0 ? (
          <div className="space-y-6">
            {missingCount > 0 && (
              <div>
                <h2 className="text-sm font-semibold text-muted uppercase tracking-wider mb-1">Missing Entrances and Exits</h2>
                <MissingDirections play={play} missing={missingDirections} characterAliases={characterAliases} />
              </div>
            )}
            {(silent.length > 0 || nearlyCut.length > 0) && (
              <div className="grid grid-cols-2 gap-8">
                <CharacterWarnings
                  title="Presence-only"
                  description="These characters appear in kept stage directions but have no kept speeches. They appear on stage but never speak."
                  characters={silent}
                />
                <CharacterWarnings
                  title="Nearly cut"
                  description="These characters have fewer than 10 kept lines. Consider cutting completely."
                  characters={nearlyCut}
                />
              </div>
            )}
          </div>
        ) : (
          <NothingFound>No entrance/exit integrity issues found in this draft.</NothingFound>
        )}
      </Fold>
      <RemovedCharacters characters={[...marked.map(removed), ...foundCut]} openCharacter={openCharacter} onToggleMarked={onToggleMarkedForRemoval} />
      <NameDiagnostics play={play} characterAliases={characterAliases} />
    </div>
  );
}
