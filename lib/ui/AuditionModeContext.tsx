"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { chosenOption, partsOf, sameOption } from "@/lib/project/castOptions";
import { useProject, type CastOptionChanges } from "@/lib/project/ProjectStore";
import { generateId } from "@/lib/project/projectUtils";
import type { CastOption } from "@/types/project";

/** Auditions, the trial mode of the Casting page. `lib/project/castOptions.ts` has the rules. */
interface AuditionModeContextValue {
  /** The option on trial: a saved option with the unsaved changes on top. Null outside Auditions. */
  draft: CastOption | null;
  /** The draft has unsaved changes */
  dirty: boolean;
  /** Start Auditions on the chosen option */
  enter: () => void;
  /** Put another saved option on trial, dropping unsaved changes */
  open: (optionId: string) => void;
  /** Change the draft. Nothing is saved. */
  change: (changes: CastOptionChanges) => void;
  /** Save the draft to its option */
  save: () => void;
  /** Save the draft, make it the cast, and leave */
  choose: () => void;
  /** Leave, dropping unsaved changes */
  leave: () => void;
  /** Leave and then do `after`, but ask first when there are unsaved changes */
  requestLeave: (after?: () => void) => void;
  /** The question asked by `requestLeave`, while it is open */
  leaveQuestion: { confirm: () => void; cancel: () => void } | null;
}

const AuditionModeContext = createContext<AuditionModeContextValue | null>(null);

export function AuditionModeProvider({ children }: { children: React.ReactNode }) {
  const { project, activeCut, dispatch } = useProject();
  const [optionId, setOptionId] = useState<string | null>(null);
  const [changes, setChanges] = useState<CastOptionChanges | null>(null);
  const [asking, setAsking] = useState<{ after?: () => void } | null>(null);

  const saved = project?.castOptions?.find((o) => o.id === optionId);
  const actors = project?.actors;
  const cutLinks = activeCut?.characterLinks;
  const { draft, dirty } = useMemo(() => {
    if (!actors || !saved) return { draft: null, dirty: false };
    const draft = { ...saved, ...changes, assignments: partsOf(actors, changes?.assignments ?? saved.assignments) };
    return { draft, dirty: changes !== null && !sameOption(draft, saved, cutLinks) };
  }, [actors, saved, changes, cutLinks]);

  const open = useCallback((id: string | null) => {
    setOptionId(id);
    setChanges(null);
    setAsking(null);
  }, []);
  const leave = useCallback(() => open(null), [open]);

  function enter() {
    if (!project) return;
    const newOptionId = generateId();
    dispatch({ type: "ENSURE_CHOSEN_OPTION", newOptionId });
    open(chosenOption(project)?.id ?? newOptionId);
  }

  function save() {
    if (!draft || !changes) return;
    dispatch({ type: "UPDATE_CAST_OPTION", optionId: draft.id, changes });
    open(draft.id);
  }

  function choose() {
    if (!draft) return;
    save();
    dispatch({ type: "APPLY_CAST_OPTION", optionId: draft.id });
    leave();
  }

  function requestLeave(after?: () => void) {
    if (dirty) {
      setAsking({ after });
      return;
    }
    leave();
    after?.();
  }

  // Only while something is unsaved: a change can be taken back while the question is open
  const leaveQuestion = draft && dirty && asking ? {
    confirm: () => { leave(); asking.after?.(); },
    cancel: () => setAsking(null),
  } : null;

  function change(next: CastOptionChanges) {
    setChanges((before) => ({ ...before, ...next }));
    setAsking(null);
  }

  return (
    <AuditionModeContext.Provider
      value={{
        draft, dirty, enter, open, change, save, choose, leave, requestLeave, leaveQuestion,
      }}
    >
      {children}
    </AuditionModeContext.Provider>
  );
}

export function useAuditionMode() {
  const ctx = useContext(AuditionModeContext);
  if (!ctx) throw new Error("useAuditionMode must be used within an AuditionModeProvider");
  return ctx;
}
