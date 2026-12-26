/**
 * ✓ and ✕ beside a box to type in, for people without a keyboard.
 * `savesOnBlur`: the box saves when it loses the focus. So a click here leaves the focus in it, or ✕ would save too,
 * and Tab goes on to what follows the box: the buttons would be gone before anybody could press them.
 */
export default function SaveOrCancel({ savesOnBlur, onSave, onCancel }: { savesOnBlur?: boolean; onSave: () => void; onCancel: () => void }) {
  const keepFocus = (e: React.MouseEvent) => e.preventDefault();
  const tabIndex = savesOnBlur ? -1 : undefined;
  return (
    <span className="not-italic flex shrink-0 gap-1 text-sm">
      <button tabIndex={tabIndex} onMouseDown={keepFocus} onClick={onSave} aria-label="Save" title="Save (Enter)" className="px-1 text-green-700 dark:text-green-400 font-medium">✓</button>
      <button tabIndex={tabIndex} onMouseDown={keepFocus} onClick={onCancel} aria-label="Cancel" title="Cancel (Esc)" className="px-1 text-muted">✕</button>
    </span>
  );
}
