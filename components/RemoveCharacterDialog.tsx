"use client";

import { useId, useMemo, useState } from "react";
import Dialog from "@/components/Dialog";
import { needNoActor } from "@/lib/cuts/CastingUtils";
import { characterParts, NO_PART } from "@/lib/cuts/characterPart";
import { namesakeScenes } from "@/lib/cuts/namesakes";
import { removeCharacter } from "@/lib/cuts/removeCharacter";
import { useProject } from "@/lib/project/ProjectStore";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import { countOf } from "@/lib/ui/textUtils";
import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";

interface Props {
  play: Play;
  activeCut: Cut;
  characterId: string;
  onClose: () => void;
}

/** For every "Bring back" button */
export const BRING_BACK_HINT = "Takes the removal back and leaves your other edits as they are. If you cut them by hand, they get everything the play has for them.";

/** Takes a character out of the draft in one step, and says beforehand what that does. */
export default function RemoveCharacterDialog({ play, activeCut, characterId, onClose }: Props) {
  const { dispatch } = useProject();
  const fieldId = useId();
  const nameOf = (id: string) => resolveCharacterName(id, activeCut.characterAliases, play.castList);
  const name = nameOf(characterId);
  const part = useMemo(() => characterParts(play, activeCut).get(characterId) ?? NO_PART, [play, activeCut, characterId]);
  const alone = part.speeches - part.shared;
  // Whoever has most of their speeches already takes their place on stage too
  const mainHeir = [...part.given.values()].sort((a, b) => b.count - a.count).find(({ to }) => to.length === 1)?.to[0];
  const [isGiving, setIsGiving] = useState(alone === 0 && mainHeir !== undefined);
  const [chosenId, setChosenId] = useState(mainHeir ?? "");
  const heirId = isGiving && chosenId ? chosenId : null;
  const heirs = useMemo(() => {
    const others = play.castList.filter((c) => c.id !== characterId)
      .map((c) => ({ id: c.id, name: resolveCharacterName(c.id, activeCut.characterAliases, play.castList) }));
    const scenes = namesakeScenes(play, activeCut, others);
    const absent = needNoActor(play, activeCut);
    const labelled = others.map(({ id, name }) => ({ id, name: scenes.has(id) ? `${name} (${scenes.get(id)})` : name }));
    return { present: labelled.filter((c) => !absent.has(c.id)), absent: labelled.filter((c) => absent.has(c.id)) };
  }, [play, activeCut, characterId]);
  const stillNamed = useMemo(
    () => characterParts(play, removeCharacter(play, activeCut, characterId, heirId)).get(characterId)?.namedOnly ?? [],
    [play, activeCut, characterId, heirId]
  );

  const them = alone === 1 ? "it" : "them";
  const choice = alone > 0
    ? { question: alone === 1 ? "The speech that only they say:" : `The ${alone} speeches that only they say:`, no: `Cut ${them}`, yes: `Give ${them} to`, who: "Who gets the speeches" }
    : { question: "Their place in the stage directions:", no: "Nobody takes it", yes: "Give it to", who: "Who takes their place" };
  const effects = [
    ...(part.shared > 0 ? [`${countOf(part.shared, "speech", "speeches")} shared with others: ${heirId
      ? `${nameOf(heirId)} says ${part.shared === 1 ? "it" : "them"} with the others` : "left to the others"}.`] : []),
    ...(part.added > 0 && !isGiving ? [`${countOf(part.added, "speech", "speeches")} you added: deleted, not only cut.`] : []),
    ...(part.directions.length > 0 ? [
      `${countOf(part.directions.length, "stage direction")}: ${name} is taken out, and what is then about nobody is cut.`
        + (heirId ? ` ${nameOf(heirId)} is on stage whenever one of the two would have been.` : ""),
    ] : []),
    "Casting: no actor is needed for this part any more.",
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    dispatch({ type: "REMOVE_CHARACTER", play, characterId, heirId });
    onClose();
  }

  return (
    <Dialog label={`Remove ${name} from this draft`} onClose={onClose} className="max-w-md border border-stone-200 dark:border-stone-700">
      <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-700">
        <h2 className="font-semibold text-stone-700 dark:text-stone-200 text-sm">Remove {name} from this draft</h2>
      </div>
      <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4 text-sm text-stone-700 dark:text-stone-200">
        {(alone > 0 || mainHeir) && (
          <fieldset className="min-w-0 space-y-2">
            <legend className="mb-2">{choice.question}</legend>
            <label className="flex items-center gap-2">
              <input type="radio" name={fieldId} checked={!isGiving} onChange={() => setIsGiving(false)} className="accent-amber-600" data-autofocus={!isGiving || undefined} />
              {choice.no}
            </label>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 shrink-0">
                <input type="radio" name={fieldId} checked={isGiving} onChange={() => setIsGiving(true)} className="accent-amber-600" data-autofocus={isGiving || undefined} />
                {choice.yes}
              </label>
              <select
                aria-label={choice.who}
                value={chosenId}
                onChange={(e) => { setChosenId(e.target.value); setIsGiving(e.target.value !== ""); }}
                className="min-w-0 flex-1 border border-stone-300 dark:border-stone-600 rounded px-2 py-1 bg-white dark:bg-stone-800 focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                <option value="">Choose…</option>
                {heirs.present.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                {heirs.absent.length > 0 && (
                  <optgroup label="Not in this draft">
                    {heirs.absent.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                  </optgroup>
                )}
              </select>
            </div>
          </fieldset>
        )}

        <ul className="list-disc pl-5 space-y-1 text-muted">
          {effects.map((effect) => <li key={effect}>{effect}</li>)}
        </ul>

        {stillNamed.length > 0 && (
          <div className="rounded border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            <p>
              {countOf(stillNamed.length, "stage direction")} will still have the name in {stillNamed.length === 1 ? "its" : "their"} words.
              The app does not reword {stillNamed.length === 1 ? "it" : "them"}. The Script page has a ✎ Reword button at {stillNamed.length === 1 ? "it" : "each"} while it shows only {name}:
            </p>
            <ul className="mt-1.5 max-h-28 overflow-y-auto space-y-0.5 italic">
              {stillNamed.map(({ id, text }) => <li key={id}>{text}</li>)}
            </ul>
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <span className="flex-1 text-xs text-muted">Undo on the Script page takes it back.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-stone-300 dark:border-stone-600 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isGiving && !chosenId}
            className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Remove
          </button>
        </div>
      </form>
    </Dialog>
  );
}
