"use client";

import { usePathname } from "next/navigation";
import UnsavedNotice from "@/components/UnsavedNotice";
import { useProject } from "@/lib/project/ProjectStore";
import { useAskBeforeUnload } from "@/lib/ui/useAskBeforeUnload";

/**
 * The foot of the window: messages one above the other, and the notice about unsaved changes below them.
 * An element with `data-below-messages` stands in their place on a small screen, so they move up above it.
 */
export function MessageArea({ children }: { children?: React.ReactNode }) {
  return (
    <div className="no-print fixed inset-x-4 bottom-4 max-lg:[body:has([data-below-messages])_&]:bottom-28 z-50 flex flex-col items-center gap-2 pointer-events-none">
      {children}
      <UnsavedNotice />
    </div>
  );
}

/** For the pages without a project's bar, which has a message area of its own: the home page, the login page */
export function PageMessages() {
  const { project, unsaved } = useProject();
  const pathname = usePathname();
  useAskBeforeUnload(unsaved);
  const hasProjectBar = pathname.startsWith("/projects/") && pathname.split("/")[2] === project?.id;
  return hasProjectBar ? null : <MessageArea />;
}

const COLORS = {
  amber: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/90 dark:text-amber-200",
  green: "border-green-300 bg-green-50 text-green-800 dark:border-green-700 dark:bg-green-950/90 dark:text-green-200",
  red: "border-red-300 bg-red-50 text-red-800 dark:border-red-700 dark:bg-red-950/90 dark:text-red-200",
};

/** A short message in the MessageArea */
export function Message({ tone, onDismiss, children }: { tone: keyof typeof COLORS; onDismiss: () => void; children: React.ReactNode }) {
  return (
    <div
      role={tone === "red" ? "alert" : "status"}
      className={`pointer-events-auto max-w-full flex items-center gap-3 px-4 py-2.5 rounded-lg border shadow-lg text-sm ${COLORS[tone]}`}
    >
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
      <button onClick={onDismiss} className="ml-1 rounded px-1 hover:bg-black/10 dark:hover:bg-white/15 transition-colors text-base leading-none" aria-label="Dismiss">✕</button>
    </div>
  );
}
