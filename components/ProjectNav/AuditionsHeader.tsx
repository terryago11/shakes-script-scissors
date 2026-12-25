import { useEffect, useEffectEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuditionMode } from "@/lib/ui/AuditionModeContext";
import { useAskBeforeUnload } from "@/lib/ui/useAskBeforeUnload";

/** Asks before closing the page, a link, or the browser's Back button drops unsaved changes of an audition. */
export function useAskBeforeLeavingAuditions(projectId: string) {
  const router = useRouter();
  const { draft, dirty, requestLeave } = useAuditionMode();
  const hasUnsavedDraft = draft !== null && dirty;
  useAskBeforeUnload(hasUnsavedDraft);
  const askToLeave = useEffectEvent(requestLeave);
  useEffect(() => {
    if (!hasUnsavedDraft) return;
    function handleClick(e: MouseEvent) {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // opens elsewhere, and this page stays
      const href = (e.target as HTMLElement | null)?.closest("a[href]")?.getAttribute("href") ?? "";
      if (!href.startsWith(`/projects/${projectId}`) && href !== "/") return;
      if (href === `/projects/${projectId}/casting`) return;
      e.preventDefault();
      e.stopPropagation();
      askToLeave(() => router.push(href));
    }
    function handleHistory(e: NavigateEvent) {
      if (e.navigationType !== "traverse" || !e.cancelable) return;
      e.preventDefault();
      askToLeave(() => window.navigation.traverseTo(e.destination.key));
    }
    // Browsers from before 2026 may lack the Navigation API; there, Back leaves without asking
    const navigation = "navigation" in window ? window.navigation : undefined;
    document.addEventListener("click", handleClick, true);
    navigation?.addEventListener("navigate", handleHistory);
    return () => {
      document.removeEventListener("click", handleClick, true);
      navigation?.removeEventListener("navigate", handleHistory);
    };
  }, [hasUnsavedDraft, projectId, router]);
}

const BUTTON = "text-xs px-2.5 py-1 rounded border transition-colors shrink-0 text-white disabled:opacity-40 disabled:cursor-not-allowed";
const BLUE_BUTTON = `${BUTTON} border-blue-300 bg-blue-700 hover:bg-blue-800`;

/** Takes the place of the bar on the Casting page during auditions, and asks there before changes are lost. */
export default function AuditionsHeader() {
  const { draft, dirty, save, leaveQuestion, requestLeave } = useAuditionMode();
  if (!draft) return null;
  // The keys make the button just pressed become Cancel, and no other become "Yes, exit", so that a second press loses nothing.
  // Cancel is as wide as Exit Auditions, or a second tap on its left part would hit "Yes, exit".
  return (
    <div className="absolute inset-0 bg-blue-600 dark:bg-blue-800 border-b border-blue-700 dark:border-blue-900 z-10 flex items-center gap-3 px-4">
      <span className="hidden md:inline font-semibold text-white shrink-0 text-sm">Auditions</span>
      {leaveQuestion ? (
        <>
          <span className="min-w-0 line-clamp-3 text-white text-xs">Lose unsaved changes to &ldquo;{draft.name}&rdquo;?</span>
          <button key="yes" onClick={leaveQuestion.confirm} className={`${BUTTON} border-red-300 bg-red-700 hover:bg-red-800`}>
            Yes, exit
          </button>
          <button key="stay" onClick={leaveQuestion.cancel} className={`${BLUE_BUTTON} min-w-30`}>
            Cancel
          </button>
        </>
      ) : (
        <>
          <span className="flex-1 min-w-0 truncate text-white text-xs">{draft.order} · {draft.name}</span>
          <button key="save" onClick={save} disabled={!dirty} className={BLUE_BUTTON}>
            Update Option
          </button>
          <button key="stay" onClick={() => requestLeave()} className={BLUE_BUTTON}>
            Exit Auditions ×
          </button>
        </>
      )}
    </div>
  );
}
