import type { AddedWords } from "@/types/edit";
import SaveOrCancel from "./SaveOrCancel";

/** Where words are being typed. `at`: as `setWords` takes it. */
export interface WordPlace {
  lineId: string;
  at: number | AddedWords;
  text: string;
  /** Where the click was */
  x: number;
  y: number;
}

/** The box to type words in, under the click. */
export default function WordBox({ place, onType, onSave, onClose }: {
  place: WordPlace;
  onType: (text: string) => void;
  onSave: () => void;
  onClose: () => void;
}) {
  return (
    <div
      style={{ position: "fixed", left: `min(${place.x}px, 100vw - 15rem)`, top: `min(${place.y + 24}px, 100dvh - 3.5rem)`, zIndex: 9999 }}
      className="flex items-center gap-1 bg-white dark:bg-stone-900 border border-green-400 dark:border-green-600 rounded-lg px-2 py-1.5 shadow-xl whitespace-nowrap"
      onClick={(e) => e.stopPropagation()}
    >
      <input
        type="text"
        autoFocus
        value={place.text}
        onChange={(e) => onType(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") onSave();
          if (e.key === "Escape") onClose();
        }}
        placeholder="Insert text…"
        className="text-sm w-40 outline-none bg-transparent text-stone-800 dark:text-stone-100 placeholder-stone-400"
      />
      <SaveOrCancel onSave={onSave} onCancel={onClose} />
    </div>
  );
}
