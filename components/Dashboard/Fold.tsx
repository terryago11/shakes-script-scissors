import { useState } from "react";

/** A section that its heading opens and closes, with a line above it unless it is the first. */
export default function Fold({ title, note, startOpen = false, children }: {
  title: string;
  /** Beside the title, also while the section is closed */
  note?: React.ReactNode;
  startOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(startOpen);
  return (
    // The 1602 theme draws its double lines on the class `border-t`, and only `!` can take one away again
    <div className="mt-6 border-t pt-4 first:mt-0 first:border-t-0! first:pt-0 border-stone-200 dark:border-stone-700">
      <button
        onClick={() => setOpen((o) => !o)}
        className="text-left text-sm font-semibold text-muted flex items-center gap-1.5 hover:text-stone-800 dark:hover:text-stone-200 transition-colors"
      >
        <span>{open ? "▼" : "▶"}</span>
        <span>{title}</span>
        {note}
      </button>
      {open && <div className="mt-3">{children}</div>}
    </div>
  );
}

/** Beside the title of a section that has nothing to report */
export const ALL_FINE = <span className="font-normal text-green-700 dark:text-green-400 text-xs ml-1">✓</span>;

/** In a section that has nothing to report */
export function NothingFound({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 py-2 text-sm text-muted">
      <span className="text-green-700 dark:text-green-400">✓</span>
      {children}
    </div>
  );
}
