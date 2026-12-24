/** The look of a page's entry in the bar. */
export const navItem = (isActive: boolean) => `px-2.5 py-1.5 rounded text-sm font-medium transition-colors flex items-center gap-1.5 ${
  isActive
    ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
    : "text-muted hover:text-stone-800 hover:bg-stone-100 dark:hover:text-stone-200 dark:hover:bg-stone-800"
}`;
