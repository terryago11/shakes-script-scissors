import { useRef, useState } from "react";
import type { Character } from "@/types/play";
import { groupName, type ScriptSpeech } from "@/lib/cuts/scriptView";
import { useClickOutside } from "@/lib/ui/useClickOutside";

/** A list of characters to pick one from. It closes when the focus leaves it. */
function CharacterSelect({ label, characters, charsWithEntrance, nameOf, onPick, onClose }: {
  label: string;
  characters: Character[];
  charsWithEntrance: Set<string>;
  nameOf: (characterId: string) => string;
  onPick: (characterId: string) => void;
  onClose: () => void;
}) {
  return (
    <select
      autoFocus
      size={1}
      className="text-xs border border-amber-300 rounded px-1 py-0.5 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 focus:outline-none focus:ring-1 focus:ring-amber-400"
      defaultValue=""
      onChange={(e) => { if (e.target.value) onPick(e.target.value); }}
      onBlur={onClose}
    >
      <option value="" disabled>{label}</option>
      {characters.map(({ id }) => (
        <option key={id} value={id}>{charsWithEntrance.has(id) ? "" : "⚠ "}{nameOf(id)}</option>
      ))}
    </select>
  );
}

/**
 * The speakers of a speech, to change, add or remove. A speech for a group such as "ALL" starts as one badge
 * that opens into its speakers. A click outside saves, as ✓ does.
 */
export default function SpeakerChipEditor({ item, isReassigned, castList, charsWithEntrance, onStage, nameOf, onCommit }: {
  item: ScriptSpeech;
  isReassigned: boolean;
  castList: Character[];
  charsWithEntrance: Set<string>;
  onStage: Set<string>;
  nameOf: (characterId: string) => string;
  onCommit: (characterIds: string[]) => void;
}) {
  const { unit, originalSpeakers } = item.resolved;
  const startsAsGroup = item.isGroup && !isReassigned;
  const isForGroup = startsAsGroup || groupName(unit.speakerTag) !== null;

  const [speakers, setSpeakers] = useState(item.resolved.speakers);
  /** The chip or button that has turned into a list: a speaker, or "add" */
  const [openList, setOpenList] = useState<string | null>(null);
  /** False while the group is one badge. The speakers are then those of the play. */
  const [expanded, setExpanded] = useState(!startsAsGroup);
  const containerRef = useRef<HTMLDivElement>(null);
  useClickOutside(containerRef, true, () => onCommit(speakers));

  const others = { characters: castList.filter((c) => !speakers.includes(c.id)), charsWithEntrance, nameOf, onClose: () => setOpenList(null) };
  function change(next: string[]) {
    setSpeakers(next);
    setOpenList(null);
  }

  return (
    <div
      ref={containerRef}
      className="flex items-center gap-1 flex-wrap border border-amber-300 dark:border-amber-600 rounded px-1.5 py-0.5 bg-white dark:bg-stone-900"
      onClick={(e) => e.stopPropagation()}
    >
      {!expanded && (
        <button
          onClick={() => setExpanded(true)}
          className="text-xs px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 border border-violet-200 dark:border-violet-800 font-bold uppercase tracking-wider hover:bg-violet-200 dark:hover:bg-violet-900/50 transition-colors"
          title="Expand ALL to individual speakers"
        >
          ALL ↓
        </button>
      )}

      {expanded && (
        <>
          {speakers.map((id) => (
            <span
              key={id}
              className="inline-flex items-center gap-0.5 text-xs font-bold uppercase tracking-wider px-1 py-0.5 rounded bg-amber-50 dark:bg-stone-800 border border-amber-200 dark:border-stone-600 text-stone-700 dark:text-stone-200"
            >
              {openList === id ? (
                <CharacterSelect {...others} label="Change to…" onPick={(to) => change(speakers.map((s) => (s === id ? to : s)))} />
              ) : (
                <button
                  onClick={() => setOpenList(id)}
                  className="hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
                  title="Click to change this speaker"
                >
                  {nameOf(id)}
                </button>
              )}
              {/* Somebody has to speak it */}
              {speakers.length > 1 && (
                <button
                  onClick={() => setSpeakers(speakers.filter((s) => s !== id))}
                  className="text-muted hover:text-red-600 dark:hover:text-red-400 leading-none ml-0.5 font-normal text-sm"
                  title={`Remove ${nameOf(id)}`}
                >×</button>
              )}
            </span>
          ))}

          {others.characters.length > 0 && (openList === "add" ? (
            <CharacterSelect {...others} label="Add speaker…" onPick={(id) => change([...speakers, id])} />
          ) : (
            <button
              onClick={() => setOpenList("add")}
              className="text-xs text-muted hover:text-amber-700 dark:hover:text-amber-400 font-normal normal-case tracking-normal px-1 py-0.5 rounded border border-dashed border-stone-300 dark:border-stone-600 hover:border-amber-400 transition-colors"
              title="Add a speaker"
            >＋ add</button>
          ))}

          <button
            onClick={() => {
              const everyone = castList.map((c) => c.id);
              const present = [...onStage].filter((id) => everyone.includes(id));
              setSpeakers(present.length > 0 ? present : everyone);
            }}
            className="text-[10px] text-violet-600 dark:text-violet-400 hover:text-violet-800 dark:hover:text-violet-300 px-1 py-0.5 rounded border border-violet-200 dark:border-violet-700 hover:border-violet-400 transition-colors normal-case font-normal tracking-normal"
            title="Fill with all on-stage characters"
          >→ ALL</button>

          {(isForGroup || speakers.join() !== originalSpeakers.join()) && (
            <button
              onClick={() => {
                setSpeakers(originalSpeakers);
                if (isForGroup) setExpanded(false);
              }}
              className="text-[10px] text-muted hover:text-amber-700 dark:hover:text-amber-400 px-1 py-0.5 rounded border border-stone-200 dark:border-stone-700 hover:border-amber-400 transition-colors normal-case font-normal tracking-normal"
              title={isForGroup ? "Collapse back to ALL" : "Restore original speakers"}
            >↺ orig</button>
          )}
        </>
      )}

      <button
        onClick={() => onCommit(speakers)}
        className="text-xs text-green-700 dark:text-green-400 font-medium hover:text-green-900 dark:hover:text-green-300 px-1 py-0.5 rounded hover:bg-green-50 dark:hover:bg-green-950/30 transition-colors normal-case tracking-normal font-normal"
        title="Confirm speaker list"
      >✓</button>
    </div>
  );
}
