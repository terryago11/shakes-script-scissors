"use client";

import { createContext, useContext, useState, useCallback, useRef } from "react";

export interface SceneOption {
  id: string;
  label: string; // e.g. "1:1", "pr:1", "2:ch"
}

interface SceneJumpContextValue {
  scenes: SceneOption[];
  setScenes: (scenes: SceneOption[]) => void;
  activeSceneId: string;
  setActiveSceneId: (id: string) => void;
  jumpToScene: (sceneId: string) => void;
  /** True from a jump until its scroll event. The scene jumped to may be too near the end to reach the top. */
  jumpingRef: React.RefObject<boolean>;
  /** Currently focused scene (show only this scene) */
  focusedSceneId: string | null;
  setFocusedSceneId: (id: string | null) => void;
  /** Scene IDs hidden by an active character/actor filter — shown as disabled in the dropdown */
  hiddenSceneIds: Set<string>;
  setHiddenSceneIds: (ids: Set<string>) => void;
}

const SceneJumpContext = createContext<SceneJumpContextValue>({
  scenes: [],
  setScenes: () => {},
  activeSceneId: "",
  setActiveSceneId: () => {},
  jumpToScene: () => {},
  jumpingRef: { current: false },
  focusedSceneId: null,
  setFocusedSceneId: () => {},
  hiddenSceneIds: new Set(),
  setHiddenSceneIds: () => {},
});

export function SceneJumpProvider({ children }: { children: React.ReactNode }) {
  const [scenes, setScenes] = useState<SceneOption[]>([]);
  const [activeSceneId, setActiveSceneId] = useState("");
  const [focusedSceneId, setFocusedSceneId] = useState<string | null>(null);
  const [hiddenSceneIds, setHiddenSceneIds] = useState<Set<string>>(new Set());
  const jumpingRef = useRef<boolean>(false);

  const jumpToScene = useCallback((sceneId: string) => {
    const from = window.scrollY;
    document.getElementById(`scene-${sceneId}`)?.scrollIntoView({ block: "start" });
    jumpingRef.current = window.scrollY !== from;
  }, []);

  return (
    <SceneJumpContext.Provider value={{
      scenes, setScenes,
      activeSceneId, setActiveSceneId,
      jumpToScene,
      jumpingRef,
      focusedSceneId, setFocusedSceneId,
      hiddenSceneIds, setHiddenSceneIds,
    }}>
      {children}
    </SceneJumpContext.Provider>
  );
}

export function useSceneJump() {
  return useContext(SceneJumpContext);
}
