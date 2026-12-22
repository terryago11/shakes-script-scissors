"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { EditTool } from "./EditModeContext";

interface EditNavState {
  tool: EditTool;
  /** Ids of the units the active tool has changed, in reading order */
  edits: string[];
  /**
   * Position in `edits`. A half is a place between two of them: before the first (-0.5) until the
   * user starts, or where an edit was that has just been undone.
   */
  position: number;
  /** Goes up each time the user moves, so that the script knows to scroll */
  moves: number;
}

interface EditNavContextValue {
  editCount: number;
  /** 0-based position of the current edit, or null when between two */
  currentIndex: number | null;
  currentUnitId: string | null;
  moves: number;
  setEdits: (tool: EditTool, edits: string[]) => void;
  /** Go to the next (1) or previous (-1) edit, round to the other end if needed */
  navigateEdit: (dir: 1 | -1) => void;
}

const START = -0.5;

/** Keep the user's place when the list changes under them; start again for another tool. */
export function updateEdits(state: EditNavState, tool: EditTool, edits: string[]): EditNavState {
  if (tool !== state.tool) return { ...state, tool, edits, position: START };
  const currentId = state.edits[state.position];
  if (currentId === undefined) return { ...state, edits, position: Math.min(state.position, edits.length - 0.5) };
  const at = edits.indexOf(currentId);
  return { ...state, edits, position: at !== -1 ? at : Math.min(state.position, edits.length) - 0.5 };
}

export function moveEdit(state: EditNavState, dir: 1 | -1): EditNavState {
  const count = state.edits.length;
  if (count === 0) return state;
  const next = dir === 1 ? Math.floor(state.position) + 1 : Math.ceil(state.position) - 1;
  return { ...state, position: (next + count) % count, moves: state.moves + 1 };
}

const EditNavContext = createContext<EditNavContextValue>({
  editCount: 0, currentIndex: null, currentUnitId: null, moves: 0, setEdits: () => {}, navigateEdit: () => {},
});

export function EditNavProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<EditNavState>({ tool: "none", edits: [], position: START, moves: 0 });
  const setEdits = useCallback((tool: EditTool, edits: string[]) => setState((s) => updateEdits(s, tool, edits)), []);
  const navigateEdit = useCallback((dir: 1 | -1) => setState((s) => moveEdit(s, dir)), []);

  const value = useMemo(() => ({
    editCount: state.edits.length,
    currentIndex: Number.isInteger(state.position) ? state.position : null,
    currentUnitId: state.edits[state.position] ?? null,
    moves: state.moves,
    setEdits,
    navigateEdit,
  }), [state, setEdits, navigateEdit]);

  return <EditNavContext.Provider value={value}>{children}</EditNavContext.Provider>;
}

export function useEditNav() {
  return useContext(EditNavContext);
}
