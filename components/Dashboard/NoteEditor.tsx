"use client";

import { useState } from "react";

interface Props {
  note?: string;
  placeholder: string;
  onSave: (note: string | null) => void;
}

const ON_HOVER = "opacity-0 group-hover/note:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100";

/**
 * The note of an act or a scene, changed in place. Its buttons show while people point at the `group/note` around it.
 * Each heading has its own, because an act that a moved scene divides has two headings.
 */
export default function NoteEditor({ note, placeholder, onSave }: Props) {
  const [typed, setTyped] = useState<string | null>(null);

  function save() {
    onSave(typed!.trim() || null);
    setTyped(null);
  }

  /**
   * Saves at once, but the field closes only when the press or key that left it is over: closing moves the page,
   * and the click would miss. It stays open for people who are back in it, or who only went to another window.
   */
  function leave({ target }: React.FocusEvent) {
    onSave(typed!.trim() || null);
    const over = new AbortController();
    const close = () => {
      over.abort();
      setTimeout(() => { if (document.activeElement !== target) setTyped(null); });
    };
    for (const end of ["mouseup", "dragend", "keyup"]) window.addEventListener(end, close, { signal: over.signal });
  }

  if (typed !== null) {
    return (
      <input
        autoFocus
        type="text"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={leave}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") setTyped(null);
        }}
        placeholder={placeholder}
        className="flex-1 w-full text-xs italic px-1.5 py-0.5 rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-400"
      />
    );
  }

  if (!note) {
    return (
      <button
        onClick={() => setTyped("")}
        className={`${ON_HOVER} text-xs text-muted hover:text-amber-700 dark:hover:text-amber-400 italic transition-opacity`}
      >
        + add note
      </button>
    );
  }

  return (
    <div className="flex-1 flex items-start gap-1">
      <p className="text-xs italic text-muted flex-1">{note}</p>
      <button
        onClick={() => setTyped(note)}
        className={`${ON_HOVER} shrink-0 text-muted hover:text-amber-700 dark:hover:text-amber-400 transition-opacity mt-0.5`}
        title="Edit note"
      >
        <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M8 2l2 2-6 6H2V8l6-6z"/>
        </svg>
      </button>
    </div>
  );
}
