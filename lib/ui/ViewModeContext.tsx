"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { readSetting, saveSetting } from "./browserSetting";

export type ViewMode = "standard" | "clean" | "diff";

const ViewModeContext = createContext<{
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  showLineNumbers: boolean;
  setShowLineNumbers: (v: boolean) => void;
  /** The only scene shown, or null for all of them. It stays while people look at another page. */
  focusedSceneId: string | null;
  setFocusedSceneId: (id: string | null) => void;
}>({
  viewMode: "standard", setViewMode: () => {},
  showLineNumbers: true, setShowLineNumbers: () => {},
  focusedSceneId: null, setFocusedSceneId: () => {},
});

export function ViewModeProvider({
  children,
  forceValue,
}: {
  children: React.ReactNode;
  /** A column of Side by side: this view, with everything else as on the page around it */
  forceValue?: ViewMode;
}) {
  const outer = useContext(ViewModeContext);
  const [viewMode, setViewMode] = useState<ViewMode>("standard");
  const [focusedSceneId, setFocusedSceneId] = useState<string | null>(null);
  const [showLineNumbers, setShowLineNumbersState] = useState(() => {
    if (typeof window === "undefined") return true;
    return readSetting("showLineNumbers") !== "false";
  });

  const setShowLineNumbers = useCallback((v: boolean) => {
    saveSetting("showLineNumbers", String(v));
    setShowLineNumbersState(v);
  }, []);

  const value = useMemo(
    () => (forceValue
      ? { ...outer, viewMode: forceValue }
      : { viewMode, setViewMode, showLineNumbers, setShowLineNumbers, focusedSceneId, setFocusedSceneId }),
    [outer, forceValue, viewMode, showLineNumbers, setShowLineNumbers, focusedSceneId]
  );

  return (
    <ViewModeContext.Provider value={value}>
      {children}
    </ViewModeContext.Provider>
  );
}

export function useViewMode() {
  return useContext(ViewModeContext);
}
