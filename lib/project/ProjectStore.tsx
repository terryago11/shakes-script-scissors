"use client";

import React, { createContext, useContext, useReducer, useEffect, useCallback, useState } from "react";
import type { Project, Actor, ActorAssignment, CastOption, Cut, ProjectSettings } from "@/types/project";
import type { Line, Play, ScriptUnit, Speech, StageDirection } from "@/types/play";
import type { AddedWords, EditOp, SpeechEdit } from "@/types/edit";
import type { Insertion, InsertedLine } from "@/types/insertion";
import type { InsertedSD } from "@/types/insertedsd";
import {
  applyCuts, insertItem, mergeSpeech, patch, reassignSpeech, removeInserted, removeWords, restoreSpeech, restoreUnits,
  setDirectionCharacters, setDirectionFlags, setLineSong, setOverride, setWords, splitSpeech, updateInsertedSD, updateInsertion,
} from "@/lib/cuts/editCut";
import { bringBackCharacter, removeCharacter } from "@/lib/cuts/removeCharacter";
import { addSceneSplit, removeSceneSplit } from "@/lib/cuts/SceneSubdivisionUtils";
import { addCastAsOption, addCastOption, checkAhead, chosenOption, dropPartsOfGone, isLinked, markChosen, newActors, replaceCast, sameLinks, setCast, toggleLink, updateCastOption } from "./castOptions";
import { exportProject } from "./projectIO";
import { StoredCopy, deleteStoredProject } from "./projectStorage";
import { generateId, withSettings } from "./projectUtils";
import { PROJECT_VERSION } from "./upgradeProject";

const MAX_HISTORY = 20;

// --- State and actions ---

interface ProjectState {
  project: Project | null;
  activeCutId: string | null;
  /** In-memory undo stack — NOT persisted to localStorage. Clears on cut switch / page reload. */
  undoStack: Cut[];
  /** In-memory redo stack — NOT persisted to localStorage. */
  redoStack: Cut[];
}

const initialState: ProjectState = {
  project: null,
  activeCutId: null,
  undoStack: [],
  redoStack: [],
};

/** What a draft in Auditions can change */
export type CastOptionChanges = Partial<Pick<CastOption, "assignments" | "desiredActorCount" | "characterLinks">>;

type ProjectAction =
  | { type: "LOAD"; project: Project }
  /** Another tab saved the open project: take its version over, staying on this tab's draft */
  | { type: "SYNC"; project: Project }
  | { type: "UNLOAD" }
  | { type: "SET_ACTIVE_CUT"; cutId: string }
  /** Cut whole units and parts of lines. `sceneUnits`: the expanded units of the scenes involved. */
  | { type: "APPLY_CUTS"; sceneUnits: ScriptUnit[]; unitIds: string[]; ops: Array<{ unitId: string; op: EditOp }> }
  /** Undo every cut in these units */
  | { type: "RESTORE_UNITS"; sceneUnits: ScriptUnit[]; unitIds: string[] }
  /** Undo everything the director changed in one speech: cuts, added words, speaker and delivery note */
  | { type: "RESTORE_SPEECH"; sceneUnits: ScriptUnit[]; unitId: string }
  /** Add words to a line at a character, or change words added before */
  | { type: "SET_WORDS"; unitId: string; line: Line; at: number | AddedWords; typed: string }
  | { type: "REMOVE_WORDS"; unitId: string; words: AddedWords }
  | { type: "ADD_CUT"; name: string; cloneFromId?: string }
  | { type: "RENAME_CUT"; cutId: string; name: string }
  | { type: "DELETE_CUT"; cutId: string }
  | { type: "ADD_ACTOR"; name: string }
  | { type: "UPDATE_ACTOR"; actorId: string; name: string; color: string }
  | { type: "DELETE_ACTOR"; actorId: string }
  | { type: "ASSIGN_CHARACTER"; characterId: string; actorId: string | null }
  | { type: "SET_SCENE_ORDER"; sceneOrder: string[] }
  | { type: "SET_SD_CHARACTERS"; stage: StageDirection; characters: string[] }
  | { type: "SET_PAUSE"; afterSceneId: string; name: string; minutes: number }
  | { type: "REMOVE_PAUSE"; afterSceneId: string }
  | { type: "UPDATE_SETTINGS"; name: string; settings: ProjectSettings }
  | { type: "REASSIGN_SPEECH"; sceneUnits: ScriptUnit[]; unitId: string; characterIds: string[] }
  | { type: "SET_CHARACTER_ALIAS"; characterId: string; alias: string | null }
  | { type: "TOGGLE_CHARACTER_LINK"; charIdA: string; charIdB: string }
  | { type: "TOGGLE_MARK_FOR_REMOVAL"; characterId: string }
  /** `heirId`: who gets what only this character says and does. Null cuts it. */
  | { type: "REMOVE_CHARACTER"; play: Play; characterId: string; heirId: string | null }
  | { type: "BRING_BACK_CHARACTER"; play: Play; characterId: string }
  /** The full list of actors, and who plays whom */
  | { type: "BULK_SET_CAST"; actors: Actor[]; assignments: ActorAssignment[] }
  /** The same, but the cast so far stays available as an option */
  | { type: "REPLACE_CAST"; actors: Actor[]; assignments: ActorAssignment[]; name: string }
  /** Make sure the cast is saved as the chosen option. A new option gets `newOptionId`. */
  | { type: "ENSURE_CHOSEN_OPTION"; newOptionId: string }
  | { type: "SAVE_CAST_OPTION"; option: Omit<CastOption, "order" | "createdAt"> }
  | { type: "APPLY_CAST_OPTION"; optionId: string }
  | { type: "RENAME_CAST_OPTION"; optionId: string; name: string }
  | { type: "DELETE_CAST_OPTION"; optionId: string }
  | { type: "UPDATE_CAST_OPTION"; optionId: string; changes: CastOptionChanges }
  /** `speech` is the whole speech as the play has it; `unitId` and the position are as shown */
  | { type: "SPLIT_SPEECH"; speech: Speech; unitId: string; lineIndex: number; wordOffset?: number }
  | { type: "MERGE_SPEECH"; speech: Speech; unitId: string }
  | { type: "ADD_INSERTION"; sceneUnits: ScriptUnit[]; insertion: Insertion }
  | { type: "REMOVE_INSERTED"; sceneUnits: ScriptUnit[]; itemId: string }
  | { type: "UPDATE_INSERTION"; insertionId: string; characterId: string; lines: InsertedLine[] }
  | { type: "SET_STAGE_DURATION"; stageId: string; minutes: number }
  | { type: "CLEAR_STAGE_DURATION"; stageId: string }
  | { type: "UNDO" }
  | { type: "REDO" }
  | { type: "SET_PART_INDENT_OVERRIDE"; lineId: string; value: boolean | null }
  | { type: "INSERT_SD"; sceneUnits: ScriptUnit[]; sd: InsertedSD }
  | { type: "UPDATE_INSERTED_SD"; sd: InsertedSD }
  | { type: "SET_SD_FLAGS"; stage: StageDirection; isSong: boolean; isDance: boolean }
  | { type: "SET_SD_TEXT"; stageId: string; text: string | null }
  | { type: "SET_DELIVERY_NOTE"; speechId: string; text: string | null }
  | { type: "SET_LINE_SONG"; unitId: string; line: Line; isSong: boolean }
  | { type: "SET_ACT_DESCRIPTION"; actId: string; description: string | null }
  | { type: "SET_SCENE_DESCRIPTION"; sceneId: string; description: string | null }
  /** `sceneUnits`: the expanded units of the scene */
  | { type: "ADD_SCENE_SPLIT"; realSceneId: string; sceneUnits: ScriptUnit[]; afterUnitId: string }
  | { type: "REMOVE_SCENE_SPLIT"; realSceneId: string; sceneUnits: ScriptUnit[]; splitId: string }
  | {
      type: "ADD_IMPORTED_CUT";
      name: string;
      cutData: {
        cutMap: Record<string, "cut" | "kept">;
        speechEdits?: Record<string, SpeechEdit>;
      };
    };

export function reducer(state: ProjectState, action: ProjectAction): ProjectState {
  if (action.type === "LOAD") return load(action.project);
  const { project } = state;
  if (!project) return state;
  const activeCut = activeCutOf(state);

  switch (action.type) {
    case "SYNC": {
      const after = action.project.cuts.find((c) => c.id === state.activeCutId);
      if (!after) return load(action.project);
      // The undo steps hold whole drafts, so on a changed draft they would undo the other tab's edits
      const undoable = (cut?: Cut) => JSON.stringify({ ...cut, ...notUndone({} as Cut) });
      const sameDraft = undoable(activeCut) === undoable(after);
      return { ...state, project: action.project, ...(sameDraft ? {} : { undoStack: [], redoStack: [] }) };
    }

    case "UNLOAD":
      return initialState;

    case "SET_ACTIVE_CUT":
      return openCut(state, project.cuts, action.cutId);

    case "UNDO":
      return takeStep(state, "undoStack", "redoStack");

    case "REDO":
      return takeStep(state, "redoStack", "undoStack");

    case "APPLY_CUTS":
      return withUndo(state, (c) => applyCuts(c, action.sceneUnits, action.unitIds, action.ops));

    case "RESTORE_UNITS":
      return withUndo(state, (c) => restoreUnits(c, action.sceneUnits, action.unitIds));

    case "RESTORE_SPEECH":
      return withUndo(state, (c) => restoreSpeech(c, action.sceneUnits, action.unitId));

    case "SET_WORDS":
      return withUndo(state, (c) => setWords(c, action.unitId, action.line, action.at, action.typed));

    case "REMOVE_WORDS":
      return withUndo(state, (c) => removeWords(c, action.unitId, action.words));

    case "SET_SCENE_ORDER":
      return withUndo(state, (c) => ({ ...c, sceneOrder: action.sceneOrder }));

    case "SET_SD_CHARACTERS":
      return withUndo(state, (c) => setDirectionCharacters(c, action.stage, action.characters));

    case "ADD_CUT": {
      const source = project.cuts.find((c) => c.id === action.cloneFromId);
      return addCut(state, action.name, source ?? { cutMap: {}, characterLinks: activeCut?.characterLinks });
    }

    case "ADD_IMPORTED_CUT": {
      const { cutMap, speechEdits = {} } = action.cutData;
      return addCut(state, action.name, { cutMap, speechEdits, characterLinks: activeCut?.characterLinks });
    }

    case "RENAME_CUT":
      return updateProject(state, {
        cuts: project.cuts.map((c) => (c.id === action.cutId ? { ...c, name: action.name } : c)),
      });

    case "DELETE_CUT": {
      if (project.cuts.length <= 1) return state; // can't delete the last cut
      const remaining = project.cuts.filter((c) => c.id !== action.cutId);
      return openCut(state, remaining, state.activeCutId === action.cutId ? remaining[0].id : state.activeCutId);
    }

    case "ADD_ACTOR": {
      const [actor] = newActors(1, project.actors);
      return updateProject(state, { actors: [...project.actors, { ...actor, name: action.name }] });
    }

    case "UPDATE_ACTOR": {
      const { actorId, name, color } = action;
      return updateProject(state, { actors: project.actors.map((a) => (a.id === actorId ? { ...a, name, color } : a)) });
    }

    case "DELETE_ACTOR": {
      const actors = project.actors.filter((a) => a.id !== action.actorId);
      return updateProject(state, checkAhead(dropPartsOfGone({ ...project, actors }), activeCut?.characterLinks));
    }

    case "ASSIGN_CHARACTER": {
      const { characterId, actorId } = action;
      const others = project.assignments.filter((a) => a.characterId !== characterId);
      return updateProject(state, setCast(project, actorId ? [...others, { characterId, actorId }] : others));
    }

    case "SET_PAUSE":
      return withUndo(state, (c) => {
        const { afterSceneId, name, minutes } = action;
        const before = c.pauses?.[`after:${afterSceneId}`];
        if (before?.name === name && before.minutes === minutes) return c;
        return setOverride(c, "pauses", `after:${afterSceneId}`, { name, minutes });
      });

    case "REMOVE_PAUSE":
      return withUndo(state, (c) => setOverride(c, "pauses", `after:${action.afterSceneId}`, undefined));

    case "UPDATE_SETTINGS":
      return updateProject(state, withSettings(project, action.name, action.settings));

    case "REASSIGN_SPEECH":
      return withUndo(state, (c) => reassignSpeech(c, action.sceneUnits, action.unitId, action.characterIds));

    case "SET_CHARACTER_ALIAS":
      // An empty name takes the alias away
      return withUndo(state, (c) => setOverride(c, "characterAliases", action.characterId, action.alias || undefined));

    case "TOGGLE_CHARACTER_LINK": {
      const isPairIn = (c?: Cut) => isLinked(c?.characterLinks, action.charIdA, action.charIdB);
      const before = isPairIn(activeCut);
      // In older projects the pairs of the cuts can differ, so only this pair changes in each
      const next = updateProject(state, {
        cuts: project.cuts.map((c) => (isPairIn(c) === before
          ? { ...c, characterLinks: toggleLink(c.characterLinks, action.charIdA, action.charIdB) }
          : c)),
      });
      return { ...next, project: checkAhead(next.project!, activeCutOf(next)?.characterLinks) };
    }

    case "TOGGLE_MARK_FOR_REMOVAL":
      return updateCut(state, (c) => toggleMark(c, action.characterId));

    case "REMOVE_CHARACTER":
      return withUndo(state, (c) => removeCharacter(action.play, c, action.characterId, action.heirId));

    case "BRING_BACK_CHARACTER": {
      const unmarked = updateCut(state, (c) => (c.markedForRemoval?.includes(action.characterId) ? toggleMark(c, action.characterId) : c));
      return withUndo(unmarked, (c) => bringBackCharacter(action.play, c, action.characterId));
    }

    case "BULK_SET_CAST":
      return updateProject(state, setCast(project, action.assignments, action.actors));

    case "REPLACE_CAST":
      return updateProject(state, replaceCast(project, action.assignments, action.actors, action.name));

    case "ENSURE_CHOSEN_OPTION": {
      const chosen = chosenOption(project);
      if (chosen && chosen.id === project.activeCastOptionId) return state;
      return updateProject(state, chosen ? markChosen(project, chosen.id) : addCastAsOption(project, action.newOptionId));
    }

    case "SAVE_CAST_OPTION":
      return updateProject(state, dropPartsOfGone(addCastOption(project, action.option)));

    case "APPLY_CAST_OPTION": {
      const option = project.castOptions?.find((o) => o.id === action.optionId);
      if (!option) return state;
      const cutLinks = activeCut?.characterLinks ?? [];
      const { assignments, characterLinks } = option;
      const marked = markChosen(project, option.id);
      return updateProject(state, {
        ...marked,
        assignments,
        cuts: characterLinks ? project.cuts.map((c) => ({ ...c, characterLinks })) : project.cuts,
        castOptions: marked.castOptions!.map((o) => {
          // The cuts hold the chosen option's pairs now. Options that relied on the pairs they
          // held before get their own copy.
          if (o.id === option.id) return { ...o, characterLinks: undefined };
          const reliedOnCut = characterLinks && !o.characterLinks && !sameLinks(characterLinks, cutLinks);
          return reliedOnCut ? { ...o, characterLinks: cutLinks } : o;
        }),
      });
    }

    case "RENAME_CAST_OPTION":
      return updateProject(state, {
        castOptions: (project.castOptions ?? []).map((o) => (o.id === action.optionId ? { ...o, name: action.name } : o)),
      });

    case "DELETE_CAST_OPTION": {
      const wasActive = project.activeCastOptionId === action.optionId;
      return updateProject(state, {
        castOptions: (project.castOptions ?? []).filter((o) => o.id !== action.optionId),
        ...(wasActive ? { activeCastOptionId: undefined } : {}),
      });
    }

    case "UPDATE_CAST_OPTION":
      return updateProject(state, updateCastOption(project, action.optionId, action.changes, activeCut?.characterLinks));

    case "SPLIT_SPEECH":
      return withUndo(state, (c) => splitSpeech(c, action.speech, action.unitId, action.lineIndex, action.wordOffset));

    case "MERGE_SPEECH":
      return withUndo(state, (c) => mergeSpeech(c, action.speech, action.unitId));

    case "ADD_INSERTION":
      return withUndo(state, (c) => insertItem(c, action.sceneUnits, { speech: action.insertion }));

    case "REMOVE_INSERTED":
      return withUndo(state, (c) => removeInserted(c, action.sceneUnits, action.itemId));

    case "UPDATE_INSERTION":
      return withUndo(state, (c) => updateInsertion(c, action.insertionId, action.characterId, action.lines));

    case "SET_STAGE_DURATION":
      return withUndo(state, (c) => setOverride(c, "stageDurations", action.stageId, action.minutes));

    case "CLEAR_STAGE_DURATION":
      return withUndo(state, (c) => setOverride(c, "stageDurations", action.stageId, undefined));

    case "SET_PART_INDENT_OVERRIDE":
      return withUndo(state, (c) => setOverride(c, "partIndentOverrides", action.lineId, action.value ?? undefined));

    case "INSERT_SD":
      return withUndo(state, (c) => insertItem(c, action.sceneUnits, { direction: action.sd }));

    case "UPDATE_INSERTED_SD":
      return withUndo(state, (c) => updateInsertedSD(c, action.sd));

    case "SET_SD_FLAGS":
      return withUndo(state, (c) => setDirectionFlags(c, action.stage, action.isSong, action.isDance));

    case "SET_SD_TEXT":
      return withUndo(state, (c) => setOverride(c, "sdTextEdits", action.stageId, action.text?.trim() ? action.text : undefined));

    case "SET_DELIVERY_NOTE":
      return withUndo(state, (c) => setOverride(c, "deliveryNoteEdits", action.speechId, action.text ?? undefined));

    case "SET_LINE_SONG":
      return withUndo(state, (c) => setLineSong(c, action.unitId, action.line, action.isSong));

    case "SET_ACT_DESCRIPTION": {
      const { actId, description } = action;
      return updateProject(state, { actDescriptions: patch(project.actDescriptions, { [actId]: description ?? undefined }) });
    }

    case "SET_SCENE_DESCRIPTION": {
      const { sceneId, description } = action;
      return updateProject(state, { sceneDescriptions: patch(project.sceneDescriptions, { [sceneId]: description ?? undefined }) });
    }

    case "ADD_SCENE_SPLIT": {
      const split = { id: generateId(), afterUnitId: action.afterUnitId };
      return withUndo(state, (c) => addSceneSplit(c, action.realSceneId, action.sceneUnits, split));
    }

    case "REMOVE_SCENE_SPLIT":
      return withUndo(state, (c) => removeSceneSplit(c, action.realSceneId, action.sceneUnits, action.splitId));
  }
}

function load(project: Project): ProjectState {
  const activeCut = project.cuts.find((c) => c.id === project.activeCutId) ?? project.cuts[0];
  return { ...initialState, project, activeCutId: activeCut.id };
}

function activeCutOf(state: ProjectState): Cut | undefined {
  return state.project?.cuts.find((c) => c.id === state.activeCutId);
}

/** Change the project. `changes`: the fields that change, or all of them. */
function updateProject(state: ProjectState, changes: Partial<Project>): ProjectState {
  return { ...state, project: { ...state.project!, ...changes, updatedAt: now() } };
}

/** Open a draft. The undo steps belong to the one that was open, so they go. */
function openCut(state: ProjectState, cuts: Cut[], cutId: string | null): ProjectState {
  return { ...updateProject(state, { cuts, activeCutId: cutId }), activeCutId: cutId, undoStack: [], redoStack: [] };
}

/** Add a draft and open it. */
function addCut(state: ProjectState, name: string, content: Omit<Cut, "id" | "name" | "createdAt">): ProjectState {
  const cut = { ...content, id: generateId(), name, createdAt: now() };
  return openCut(state, [...state.project!.cuts, cut], cut.id);
}

function toggleMark(cut: Cut, characterId: string): Cut {
  const before = cut.markedForRemoval ?? [];
  const after = before.includes(characterId) ? before.filter((id) => id !== characterId) : [...before, characterId];
  return { ...cut, markedForRemoval: after.length > 0 ? after : undefined };
}

/** Change the active cut without an undo step: for `notUndone` only. */
function updateCut(state: ProjectState, updater: (cut: Cut) => Cut): ProjectState {
  const before = activeCutOf(state);
  if (!before) return state;
  const after = updater(before);
  if (after === before) return state;
  return updateProject(state, { cuts: state.project!.cuts.map((c) => (c === before ? after : c)) });
}

/**
 * What Undo and Redo leave as it is. They are on the Script page, which shows neither the
 * must-double pairs nor the removal flags, so nobody would see them change.
 */
function notUndone({ name, characterLinks, markedForRemoval }: Cut): Partial<Cut> {
  return { name, characterLinks, markedForRemoval };
}

/**
 * Change the active cut and keep the old one on the undo stack. Use this for every edit to
 * the script. An `updater` that returns the cut it was given changed nothing, so it adds no
 * undo step and leaves Redo alone.
 */
function withUndo(state: ProjectState, updater: (cut: Cut) => Cut): ProjectState {
  const next = updateCut(state, updater);
  if (next === state) return state;
  return {
    ...next,
    undoStack: [...state.undoStack, activeCutOf(state)!].slice(-MAX_HISTORY),
    redoStack: [],
  };
}

type Stack = "undoStack" | "redoStack";

/** Undo or Redo: bring back the last draft of one stack, and keep the one there was on the other. */
function takeStep(state: ProjectState, from: Stack, to: Stack): ProjectState {
  const step = state[from].at(-1);
  if (!step) return state;
  return {
    ...updateCut(state, (c) => ({ ...step, ...notUndone(c) })),
    [from]: state[from].slice(0, -1),
    [to]: [...state[to], activeCutOf(state)!],
  };
}

function now(): string {
  return new Date().toISOString();
}

// --- Context ---

interface ProjectContextValue {
  project: Project | null;
  activeCutId: string | null;
  activeCut: Cut | null;
  dispatch: React.Dispatch<ProjectAction>;
  createProject: (playId: string, playTitle: string, name?: string) => Project;
  /** Open a project and store it, over any version already stored under its id */
  loadProject: (project: Project) => void;
  /** Delete stored projects, and close the open one if it is among them */
  deleteProjects: (projectIds: string[]) => void;
  /** The last edits could not be saved */
  unsaved: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

const storedCopy = new StoredCopy();

export function ProjectProvider({ children }: { children: React.ReactNode }) {
  const [state, rawDispatch] = useReducer(reducer, initialState);
  const [unsaved, setUnsaved] = useState(false);

  // Save on every project change
  useEffect(() => {
    if (state.project) storedCopy.save(state.project);
    setUnsaved(storedCopy.unsaved !== null);
  }, [state.project]);

  /** Bring this tab up to date with what other tabs saved, or save what did not fit before */
  const refresh = useCallback(() => {
    const newer = storedCopy.takeChanges();
    if (newer) rawDispatch({ type: "SYNC", project: newer });
    if (storedCopy.unsaved) storedCopy.save(storedCopy.unsaved);
    setUnsaved(storedCopy.unsaved !== null);
  }, []);

  useEffect(() => {
    window.addEventListener("storage", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh]);

  // Look at the stored copy before every edit too, so that an edit never lands on an old version
  const dispatch = useCallback((action: ProjectAction) => {
    refresh();
    rawDispatch(action);
  }, [refresh]);

  const loadProject = useCallback((project: Project) => {
    // Opening another project drops edits that could not be saved: hand them over as a file
    if (storedCopy.unsaved) exportProject(storedCopy.unsaved);
    storedCopy.open(project.id);
    rawDispatch({ type: "LOAD", project });
  }, []);

  const createProject = useCallback((playId: string, playTitle: string, name?: string): Project => {
    const id = generateId();
    const firstCutId = generateId();
    const project: Project = {
      version: PROJECT_VERSION,
      id,
      playId,
      playTitle,
      ...(name && name !== playTitle ? { name } : {}),
      actors: [],
      assignments: [],
      cuts: [
        {
          id: firstCutId,
          name: "Draft 1",
          createdAt: now(),
          cutMap: {},
        },
      ],
      activeCutId: firstCutId,
      createdAt: now(),
      updatedAt: now(),
    };
    loadProject(project);
    return project;
  }, [loadProject]);

  const deleteProjects = useCallback((projectIds: string[]) => {
    if (storedCopy.id && projectIds.includes(storedCopy.id)) {
      storedCopy.open(null);
      rawDispatch({ type: "UNLOAD" });
    }
    projectIds.forEach(deleteStoredProject);
    refresh();
  }, [refresh]);

  const activeCut = state.project && state.activeCutId
    ? state.project.cuts.find((c) => c.id === state.activeCutId) ?? null
    : null;

  return (
    <ProjectContext.Provider
      value={{
        project: state.project,
        activeCutId: state.activeCutId,
        activeCut,
        dispatch,
        createProject,
        loadProject,
        deleteProjects,
        unsaved,
        canUndo: state.undoStack.length > 0,
        canRedo: state.redoStack.length > 0,
      }}
    >
      {children}
    </ProjectContext.Provider>
  );
}

export function useProject() {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error("useProject must be used within a ProjectProvider");
  return ctx;
}
