import { useEffect } from "react";

/**
 * While `active`, the browser asks before the page is closed, reloaded or left. The desktop app
 * puts the question itself: see `will-prevent-unload` in electron/main.ts.
 */
export function useAskBeforeUnload(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [active]);
}
