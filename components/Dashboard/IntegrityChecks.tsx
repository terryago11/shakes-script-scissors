"use client";

import { useState } from "react";
import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import MissingDirections, { countMissing } from "@/components/MissingDirections";
import RemoveCharacterDialog from "@/components/RemoveCharacterDialog";
import { characterParts, NO_PART } from "@/lib/cuts/characterPart";
import { sceneLabel } from "@/lib/cuts/QuickChangeEngine";
import type { MissingDirections as Missing, StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import { countOf } from "@/lib/ui/textUtils";
import type { LineCounts } from "@/types/cut";
import Fold, { ALL_FINE, NothingFound } from "./Fold";
import NameDiagnostics from "./NameDiagnostics";
import RemovedCharacters, { type RemovedCharacter } from "./RemovedCharacters";

/**
 * A list of characters the director may want to look at. `scenes` tells those with the same name apart.
 * `count`: what to say of each at the right.
 */
function CharacterWarnings({ title, description, characters }: {
  title: string;
  description: string;
  characters: Array<{ id: string; name: string; scenes: string; count?: string }>;
}) {
  if (characters.length === 0) return null;
  return (
    <div className="min-w-0">
      <h2 className="text-sm font-semibold text-muted uppercase tracking-wider mb-1">{title}</h2>
      <p className="text-xs text-muted mb-3">{description}</p>
      <div className="space-y-1.5">
        {characters.map(({ id, name, scenes, count }) => (
          <div key={id} className="flex items-baseline gap-2 px-3 py-2 rounded border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900/50 text-xs">
            <span className="text-amber-700 dark:text-amber-400 shrink-0">⚠</span>
            <span className="flex-1 min-w-0 text-stone-600 dark:text-stone-300">{name} <span className="text-muted">· {scenes}</span></span>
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
  lines: LineCounts["byCharacter"];
  /** Characters who are no longer in the draft */
  gone: Set<string>;
  characterAliases?: Record<string, string>;
  projectId: string;
  /** Shown open when the page is reached by a link about this character */
  openCharacter?: string;
  onToggleMarkedForRemoval?: (characterId: string) => void;
}

export default function IntegrityChecks({ play, activeCut, stageTime, missingDirections, lines, gone, characterAliases, projectId, openCharacter, onToggleMarkedForRemoval }: Props) {
  const nameOf = (id: string) => resolveCharacterName(id, characterAliases, play.castList);

  const missingCount = countMissing(missingDirections);
  const sceneLabels = new Map(play.acts.flatMap((act) => act.scenes.map((s) => [s.id, sceneLabel(act, s)])));
  const about = ({ characterId, sceneIds }: StageTimeResult["warnings"][number]) => ({
    id: characterId, name: nameOf(characterId), scenes: sceneIds.map((id) => sceneLabels.get(id)).join("; "),
  });
  const silent = stageTime.warnings.filter((w) => w.type === "entrance-only").map(about);
  const smallParts = stageTime.warnings.filter((w) => w.type === "few-lines").map((w) => {
    const [left, printed] = [w.lineCount ?? 0, lines[w.characterId].original];
    const isCutDown = left < printed;
    return { ...about(w), isCutDown, count: isCutDown ? `${left} of ${countOf(printed, "line")}` : countOf(left, "line") };
  }).sort((a, b) => Number(b.isCutDown) - Number(a.isCutDown));
  const issueCount = missingCount + silent.length + smallParts.length;

  const [removingId, setRemovingId] = useState<string | null>(null);
  const parts = characterParts(play, activeCut);
  const marked = activeCut.markedForRemoval ?? [];
  const removed = (id: string): RemovedCharacter => {
    const { speeches, directions, namedOnly } = parts.get(id) ?? NO_PART;
    const isFullyCut = gone.has(id);
    return {
      id, name: nameOf(id), isMarked: marked.includes(id), isFullyCut, speeches,
      directions: [...directions, ...namedOnly], isListed: directions.length > 0,
    };
  };
  const foundCut = [...gone].map(removed)
    .filter((c) => !c.isMarked)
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
            {(silent.length > 0 || smallParts.length > 0) && (
              <div className="grid sm:grid-cols-2 gap-8">
                <CharacterWarnings
                  title="Presence-only"
                  description="These characters appear in kept stage directions but have no kept speeches. They appear on stage but never speak."
                  characters={silent}
                />
                <CharacterWarnings
                  title="Small parts"
                  description="These characters have fewer than 10 kept lines. Those you have cut down come first. Consider cutting them completely."
                  characters={smallParts}
                />
              </div>
            )}
          </div>
        ) : (
          <NothingFound>No entrance/exit integrity issues found in this draft.</NothingFound>
        )}
      </Fold>
      <RemovedCharacters
        characters={[...marked.map(removed), ...foundCut]}
        projectId={projectId}
        openCharacter={openCharacter}
        onToggleMarked={onToggleMarkedForRemoval}
        onRemove={onToggleMarkedForRemoval && setRemovingId}
      />
      {removingId && (
        <RemoveCharacterDialog play={play} activeCut={activeCut} characterId={removingId} onClose={() => setRemovingId(null)} />
      )}
      <NameDiagnostics play={play} characterAliases={characterAliases} />
    </div>
  );
}
