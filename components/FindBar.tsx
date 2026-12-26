"use client";

import { useEffect, useRef } from "react";

/** While a dialog is open, the keys are for the dialog. */
const isDialogOpen = () => document.querySelector("dialog[open]") !== null;
const isFindKey = (e: KeyboardEvent) => e.key === "f" && (e.metaKey || e.ctrlKey) && !isDialogOpen();

/** Cmd/Ctrl+F opens Find and Esc closes it. */
export function useFindKeys(setOpen: (open: boolean) => void) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (isFindKey(e)) {
        e.preventDefault();
        setOpen(true);
      }
      if (e.key === "Escape" && !isDialogOpen()) setOpen(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [setOpen]);
}

interface Props {
  placeholder: string;
  query: string;
  onQueryChange: (query: string) => void;
  /** How many matches there are, and which one is shown, from 0 */
  count: number;
  current: number;
  onMove: (direction: 1 | -1) => void;
  onClose: () => void;
  /** Where the bar stands on the page */
  className: string;
  /** Goes at the end of the bar */
  children?: React.ReactNode;
}

/** The bar for finding words in a script: what to find, "3 / 12", and arrows to the other matches. */
export default function FindBar({ placeholder, query, onQueryChange, count, current, onMove, onClose, className, children }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  // The cursor goes to the box when the bar opens, and again with Cmd/Ctrl+F
  useEffect(() => {
    function goToBox() {
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.select();
    }
    const handleKeyDown = (e: KeyboardEvent) => isFindKey(e) && goToBox();
    goToBox();
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const button = "p-1 rounded hover:bg-stone-100 dark:hover:bg-stone-800";
  return (
    <div className={`no-print bg-white/95 dark:bg-stone-900/95 backdrop-blur-sm border-b border-stone-200 dark:border-stone-800 px-4 py-2 flex items-center gap-2 shadow-sm ${className}`}>
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && count > 0) onMove(e.shiftKey ? -1 : 1);
        }}
        placeholder={placeholder}
        className="flex-1 min-w-0 text-sm bg-transparent border border-stone-300 dark:border-stone-600 rounded px-2.5 py-1 outline-none focus:border-amber-400 dark:focus:border-amber-500 dark:text-stone-100"
      />
      <span className="text-xs text-muted shrink-0 tabular-nums sm:min-w-[4rem] text-center">
        {query.trim() ? (count > 0 ? `${current + 1} / ${count}` : "0 results") : ""}
      </span>
      <button onClick={() => onMove(-1)} disabled={count === 0} className={`${button} disabled:opacity-30`} title="Previous match (Shift+Enter)">
        <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 9l4-4 4 4"/></svg>
      </button>
      <button onClick={() => onMove(1)} disabled={count === 0} className={`${button} disabled:opacity-30`} title="Next match (Enter)">
        <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7l4 4 4-4"/></svg>
      </button>
      <button onClick={onClose} className={`${button} text-muted hover:text-stone-800 dark:hover:text-stone-200`} title="Close (Esc)">
        <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4l8 8M12 4l-8 8"/></svg>
      </button>
      {children}
    </div>
  );
}
