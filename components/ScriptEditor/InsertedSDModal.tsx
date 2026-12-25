"use client";

import { useId, useState } from "react";
import Dialog from "@/components/Dialog";
import type { Character, Scene } from "@/types/play";
import type { InsertedSD } from "@/types/insertedsd";
import { charactersInText, stageTypeInText, type CharacterNames } from "@/lib/cuts/directionText";
import { generateId, resolveCharacterName } from "@/lib/project/projectUtils";

interface Props {
  /** The unit it comes right after */
  afterUnitId: string;
  scene: Scene;
  castList: Character[];
  characterNames: CharacterNames;
  characterAliases?: Record<string, string>;
  /** The direction to change. Leave out for a new one. */
  existing?: InsertedSD;
  onSave: (sd: InsertedSD) => void;
  onClose: () => void;
}

const SD_TYPES: Array<{ value: InsertedSD["stageType"]; label: string }> = [
  { value: "business", label: "Business" },
  { value: "entrance", label: "Entrance" },
  { value: "exit", label: "Exit" },
  { value: "delivery", label: "Delivery" },
];

const movesCharacters = (stageType: InsertedSD["stageType"]) => stageType === "entrance" || stageType === "exit";

export default function InsertedSDModal({ afterUnitId, scene, castList, characterNames, characterAliases, existing, onSave, onClose }: Props) {
  const fieldId = useId();
  const [text, setText] = useState(existing?.text ?? "");
  // The type and the characters follow the text until the user chooses them
  const [chosenType, setChosenType] = useState(existing && (existing.stageType ?? "business"));
  const [chosenChars, setChosenChars] = useState(existing && movesCharacters(existing.stageType) ? existing.characters : undefined);

  const stageType = chosenType ?? stageTypeInText(text);
  const showChars = movesCharacters(stageType);
  const selectedChars = chosenChars ?? charactersInText(text, characterNames, scene);

  function toggleChar(charId: string) {
    setChosenChars(selectedChars.includes(charId) ? selectedChars.filter((c) => c !== charId) : [...selectedChars, charId]);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    onSave({
      ...existing,
      id: existing?.id ?? generateId(),
      afterUnitId,
      text: text.trim(),
      characters: showChars ? selectedChars : [],
      stageType,
    });
    onClose();
  }

  return (
    <Dialog label={existing ? "Edit Stage Direction" : "Insert Stage Direction"} onClose={onClose} className="max-w-md border border-stone-200 dark:border-stone-700">
      <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-stone-700">
        <h2 className="font-semibold text-stone-700 dark:text-stone-200 text-sm">
          {existing ? "Edit Stage Direction" : "Insert Stage Direction"}
        </h2>
        <button
          onClick={onClose}
          className="text-muted hover:text-stone-800 dark:hover:text-stone-200 text-lg leading-none"
          aria-label="Close"
        >
          ×
        </button>
      </div>

      <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
        {/* SD text */}
        <div>
          <label htmlFor={`${fieldId}-text`} className="block text-xs font-medium text-muted uppercase tracking-wider mb-1.5">
            Stage Direction Text
          </label>
          <textarea
            id={`${fieldId}-text`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            placeholder="They dance together."
            className="w-full text-sm italic font-serif border border-stone-300 dark:border-stone-600 rounded-lg px-3 py-2 bg-white dark:bg-stone-800 text-muted focus:outline-none focus:ring-2 focus:ring-amber-400 dark:focus:ring-amber-600 resize-y"
            data-autofocus
            required
          />
        </div>

        {/* Type */}
        <div role="group" aria-labelledby={`${fieldId}-type`}>
          <div id={`${fieldId}-type`} className="text-xs font-medium text-muted uppercase tracking-wider mb-1.5">
            Type
          </div>
          <div className="flex gap-2 flex-wrap">
            {SD_TYPES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={stageType === value}
                onClick={() => setChosenType(value)}
                className={`text-xs px-3 py-1 rounded border transition-colors ${
                  stageType === value
                    ? "bg-amber-100 text-amber-700 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700"
                    : "bg-stone-50 text-muted border-stone-200 hover:border-stone-300 dark:bg-stone-800 dark:border-stone-700"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Characters (only for entrance/exit) */}
        {showChars && castList.length > 0 && (
          <div role="group" aria-labelledby={`${fieldId}-characters`}>
            <div id={`${fieldId}-characters`} className="text-xs font-medium text-muted uppercase tracking-wider mb-1.5">
              Characters:{" "}
              <span className="normal-case tracking-normal text-stone-700 dark:text-stone-200">
                {selectedChars.map((id) => resolveCharacterName(id, characterAliases, castList)).join(", ") || "none chosen"}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
              {castList.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={selectedChars.includes(c.id)}
                  onClick={() => toggleChar(c.id)}
                  className={`text-xs px-2 py-0.5 rounded border transition-colors ${
                    selectedChars.includes(c.id)
                      ? "bg-stone-700 text-stone-100 border-stone-600 dark:bg-stone-200 dark:text-stone-900 dark:border-stone-300"
                      : "bg-stone-50 text-muted border-stone-200 hover:border-stone-400 dark:bg-stone-800 dark:border-stone-700"
                  }`}
                >
                  {resolveCharacterName(c.id, characterAliases, castList)}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="text-sm px-4 py-2 rounded-lg border border-stone-300 dark:border-stone-600 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!text.trim()}
            className="text-sm px-4 py-2 rounded-lg bg-green-700 hover:bg-green-800 text-white font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {existing ? "Save" : "Insert"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
