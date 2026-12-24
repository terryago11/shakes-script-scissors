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

const BUTTON = "text-xs px-2.5 py-1 rounded border transition-colors shrink-0 text-white";
const BLUE_BUTTON = `${BUTTON} border-blue-300 bg-blue-700 hover:bg-blue-800`;

/** Takes the place of the bar on the Casting page during auditions, and asks there before changes are lost. */
export default function AuditionsHeader() {
  const { draft, leaveQuestion, requestLeave } = useAuditionMode();
  if (!draft) return null;
  return (
    <div className="absolute inset-0 bg-blue-600 dark:bg-blue-800 border-b border-blue-700 dark:border-blue-900 z-10 flex items-center gap-3 px-4 overflow-x-auto">
      <span className="font-semibold text-white shrink-0 text-sm">Auditions</span>
      <span className="text-white text-xs shrink-0">
        {draft.order} · {draft.name}
      </span>
      {leaveQuestion ? (
        <>
          <span className="text-white text-xs whitespace-nowrap">
            Lose unsaved changes to &ldquo;{draft.name}&rdquo;?
          </span>
          <button onClick={leaveQuestion.confirm} className={`${BUTTON} border-red-300 bg-red-700 hover:bg-red-800`}>
            Yes, exit
          </button>
          {/* The key makes the button just pressed become Cancel, so that a second press loses nothing */}
          <button key="stay" onClick={leaveQuestion.cancel} className={BLUE_BUTTON}>
            Cancel
          </button>
        </>
      ) : (
        <>
          <span className="text-white text-xs flex-1 whitespace-nowrap">
            Use &ldquo;Update Option&rdquo; to save casting changes to this option.
          </span>
          <button key="stay" onClick={() => requestLeave()} className={BLUE_BUTTON}>
            Exit Auditions ×
          </button>
        </>
      )}
    </div>
  );
}
