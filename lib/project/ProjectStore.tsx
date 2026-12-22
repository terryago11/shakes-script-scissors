"use client";

import React, { createContext, useContext, useReducer, useEffect, useCallback, useState } from "react";
import type { Project, Actor, ActorAssignment, CastOption, Cut, ProjectSettings } from "@/types/project";
import type { ScriptUnit, Speech } from "@/types/play";
import type { SpeechEdit, EditOp } from "@/types/edit";
import type { Insertion, InsertedLine } from "@/types/insertion";
import type { InsertedSD } from "@/types/insertedsd";
import { applyCuts, insertItem, mergeSpeech, reassignSpeech, removeInserted, restoreSpeech, restoreUnits, splitSpeech } from "@/lib/cuts/editCut";
import { addSceneSplit, removeSceneSplit } from "@/lib/cuts/SceneSubdivisionUtils";
import { addCastAsOption, addCastOption, chosenOption, markChosen, replaceCast, sameAssignments, setCast } from "./castOptions";
import { exportProject } from "./projectIO";
import { StoredCopy, deleteStoredProject } from "./projectStorage";
import { generateId, defaultColors, withSettings } from "./projectUtils";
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
  /** Add words to a line, or change words added before (`opIndex`) */
  | { type: "SET_WORD_INSERT"; unitId: string; op: Extract<EditOp, { type: "insert" }>; opIndex?: number }
  | { type: "REMOVE_EDIT_OP"; unitId: string; opIndex: number }
  | { type: "ADD_CUT"; name: string; cloneFromId?: string }
  | { type: "RENAME_CUT"; cutId: string; name: string }
  | { type: "DELETE_CUT"; cutId: string }
  | { type: "ADD_ACTOR"; name: string }
  | { type: "UPDATE_ACTOR"; actorId: string; name: string; color: string }
  | { type: "DELETE_ACTOR"; actorId: string }
  | { type: "ASSIGN_CHARACTER"; characterId: string; actorId: string | null }
  | { type: "SET_SCENE_ORDER"; sceneOrder: string[] }
  | { type: "SET_SD_CHARACTERS"; stageId: string; characters: string[] }
  | { type: "SET_PAUSE"; afterSceneId: string; name: string; minutes: number }
  | { type: "REMOVE_PAUSE"; afterSceneId: string }
  | { type: "UPDATE_SETTINGS"; name: string; settings: ProjectSettings }
  | { type: "REASSIGN_SPEECH"; sceneUnits: ScriptUnit[]; unitId: string; characterIds: string[] | null }
  | { type: "SET_CHARACTER_ALIAS"; characterId: string; alias: string | null }
  | { type: "TOGGLE_CHARACTER_LINK"; charIdA: string; charIdB: string }
  | { type: "TOGGLE_MARK_FOR_REMOVAL"; characterId: string }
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
  | { type: "ADD_INSERTION"; insertion: Insertion }
  | { type: "REMOVE_INSERTED"; itemId: string }
  | { type: "UPDATE_INSERTION"; insertionId: string; characterId: string; lines: InsertedLine[] }
  | { type: "SET_STAGE_DURATION"; stageId: string; minutes: number }
  | { type: "CLEAR_STAGE_DURATION"; stageId: string }
  | { type: "UNDO" }
  | { type: "REDO" }
  | { type: "SET_PART_INDENT_OVERRIDE"; lineId: string; value: boolean | null }
  | { type: "INSERT_SD"; sd: InsertedSD }
  | { type: "UPDATE_INSERTED_SD"; sd: InsertedSD }
  | { type: "SET_SD_FLAGS"; sdId: string; isSong?: boolean; isDance?: boolean }
  | { type: "SET_SD_TEXT"; stageId: string; text: string | null }
  | { type: "SET_DELIVERY_NOTE"; speechId: string; text: string | null }
  | { type: "TOGGLE_LINE_SONG"; lineId: string; currentValue: boolean }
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
        lineCutMap?: Record<string, "cut" | "kept">;
        speechEdits?: Record<string, SpeechEdit>;
      };
    };

export function reducer(state: ProjectState, action: ProjectAction): ProjectState {
  if (!state.project && action.type !== "LOAD") {
    return state;
  }

  switch (action.type) {
    case "LOAD": {
      const { cuts, activeCutId } = action.project;
      const activeCut = cuts.find((c) => c.id === activeCutId) ?? cuts[0];
      return { project: action.project, activeCutId: activeCut.id, undoStack: [], redoStack: [] };
    }

    case "SYNC": {
      const before = state.project!.cuts.find((c) => c.id === state.activeCutId);
      const after = action.project.cuts.find((c) => c.id === state.activeCutId);
      if (!after) return reducer(state, { type: "LOAD", project: action.project });
      // The undo steps hold whole drafts, so on a changed draft they would undo the other tab's edits
      const sameDraft = JSON.stringify(before) === JSON.stringify(after);
      return {
        ...state,
        project: action.project,
        ...(sameDraft ? {} : { undoStack: [], redoStack: [] }),
      };
    }

    case "UNLOAD":
      return { project: null, activeCutId: null, undoStack: [], redoStack: [] };

    case "SET_ACTIVE_CUT":
      return {
        ...state,
        activeCutId: action.cutId,
        undoStack: [],
        redoStack: [],
        project: state.project
          ? { ...state.project, activeCutId: action.cutId, updatedAt: now() }
          : null,
      };

    case "UNDO": {
      if (!state.undoStack.length || !state.project || !state.activeCutId) return state;
      const prev = state.undoStack[state.undoStack.length - 1];
      const curr = state.project.cuts.find((c) => c.id === state.activeCutId)!;
      return {
        ...state,
        project: {
          ...state.project,
          cuts: state.project.cuts.map((c) => c.id === state.activeCutId ? { ...prev, name: c.name } : c),
          updatedAt: now(),
        },
        undoStack: state.undoStack.slice(0, -1),
        redoStack: [...state.redoStack, curr],
      };
    }

    case "REDO": {
      if (!state.redoStack.length || !state.project || !state.activeCutId) return state;
      const next = state.redoStack[state.redoStack.length - 1];
      const curr = state.project.cuts.find((c) => c.id === state.activeCutId)!;
      return {
        ...state,
        project: {
          ...state.project,
          cuts: state.project.cuts.map((c) => c.id === state.activeCutId ? { ...next, name: c.name } : c),
          updatedAt: now(),
        },
        undoStack: [...state.undoStack, curr],
        redoStack: state.redoStack.slice(0, -1),
      };
    }

    case "APPLY_CUTS":
      return withUndo(state, (c) => applyCuts(c, action.sceneUnits, action.unitIds, action.ops));

    case "RESTORE_UNITS":
      return withUndo(state, (c) => restoreUnits(c, action.sceneUnits, action.unitIds));

    case "RESTORE_SPEECH":
      return withUndo(state, (c) => restoreSpeech(c, action.sceneUnits, action.unitId));

    case "SET_WORD_INSERT":
      return withUndo(state, (c) => {
        const ops = [...(c.speechEdits?.[action.unitId]?.ops ?? [])];
        const edited = action.opIndex === undefined ? undefined : ops[action.opIndex];
        if (edited?.type === "insert" && edited.text === action.op.text) return c;
        ops.splice(action.opIndex ?? ops.length, 1, action.op);
        return { ...c, speechEdits: { ...c.speechEdits, [action.unitId]: { unitId: action.unitId, ops } } };
      });

    case "SET_SCENE_ORDER":
      return withUndo(state, (c) => ({ ...c, sceneOrder: action.sceneOrder }));

    case "SET_SD_CHARACTERS":
      return withUndo(state, (c) => ({
        ...c,
        stageDirectionEdits: {
          ...c.stageDirectionEdits,
          [action.stageId]: action.characters,
        },
      }));

    case "REMOVE_EDIT_OP": {
      return withUndo(state, (c) => {
        const edits = { ...(c.speechEdits ?? {}) };
        const existing = edits[action.unitId];
        if (!existing) return c;
        const newOps = existing.ops.filter((_, i) => i !== action.opIndex);
        if (newOps.length === 0) {
          const { [action.unitId]: _removed, ...rest } = edits;
          void _removed;
          return { ...c, speechEdits: Object.keys(rest).length > 0 ? rest : undefined };
        }
        edits[action.unitId] = { ...existing, ops: newOps };
        return { ...c, speechEdits: edits };
      });
    }

    case "ADD_CUT": {
      const p = state.project!;
      const source = p.cuts.find((c) => c.id === action.cloneFromId) ?? { cutMap: {} };
      const newCut: Cut = { ...source, id: generateId(), name: action.name, createdAt: now() };
      const newProject = {
        ...p,
        cuts: [...p.cuts, newCut],
        activeCutId: newCut.id,
        updatedAt: now(),
      };
      return { project: newProject, activeCutId: newCut.id, undoStack: [], redoStack: [] };
    }

    case "ADD_IMPORTED_CUT": {
      const p = state.project!;
      const importedCut: Cut = {
        id: generateId(),
        name: action.name,
        createdAt: now(),
        cutMap: action.cutData.cutMap,
        lineCutMap: action.cutData.lineCutMap ?? {},
        speechEdits: action.cutData.speechEdits ?? {},
      };
      const newProject = {
        ...p,
        cuts: [...p.cuts, importedCut],
        activeCutId: importedCut.id,
        updatedAt: now(),
      };
      return { project: newProject, activeCutId: importedCut.id, undoStack: [], redoStack: [] };
    }

    case "RENAME_CUT": {
      const p = state.project!;
      return {
        ...state,
        project: {
          ...p,
          cuts: p.cuts.map((c) =>
            c.id === action.cutId ? { ...c, name: action.name } : c
          ),
          updatedAt: now(),
        },
      };
    }

    case "DELETE_CUT": {
      const p = state.project!;
      if (p.cuts.length <= 1) return state; // can't delete the last cut
      const remaining = p.cuts.filter((c) => c.id !== action.cutId);
      const newActiveCutId =
        state.activeCutId === action.cutId ? remaining[0].id : state.activeCutId;
      return {
        project: {
          ...p,
          cuts: remaining,
          activeCutId: newActiveCutId,
          updatedAt: now(),
        },
        activeCutId: newActiveCutId,
        undoStack: [],
        redoStack: [],
      };
    }

    case "ADD_ACTOR": {
      const p = state.project!;
      const usedColors = new Set(p.actors.map((a) => a.color));
      const color = defaultColors.find((c) => !usedColors.has(c)) || defaultColors[0];
      const newActor: Actor = {
        id: generateId(),
        name: action.name,
        color,
      };
      return {
        ...state,
        project: {
          ...p,
          actors: [...p.actors, newActor],
          updatedAt: now(),
        },
      };
    }

    case "UPDATE_ACTOR": {
      const p = state.project!;
      return {
        ...state,
        project: {
          ...p,
          actors: p.actors.map((a) =>
            a.id === action.actorId
              ? { ...a, name: action.name, color: action.color }
              : a
          ),
          updatedAt: now(),
        },
      };
    }

    case "DELETE_ACTOR": {
      const p = state.project!;
      const withoutActor = (list: ActorAssignment[]) => list.filter((a) => a.actorId !== action.actorId);
      return {
        ...state,
        project: {
          ...p,
          actors: p.actors.filter((a) => a.id !== action.actorId),
          assignments: withoutActor(p.assignments),
          castOptions: p.castOptions?.map((o) => ({ ...o, assignments: withoutActor(o.assignments) })),
          updatedAt: now(),
        },
      };
    }

    case "ASSIGN_CHARACTER": {
      const p = state.project!;
      const filtered = p.assignments.filter(
        (a) => a.characterId !== action.characterId
      );
      const newAssignments: ActorAssignment[] = action.actorId
        ? [...filtered, { characterId: action.characterId, actorId: action.actorId }]
        : filtered;
      return { ...state, project: { ...setCast(p, newAssignments), updatedAt: now() } };
    }

    case "SET_PAUSE":
      return withUndo(state, (c) => ({
        ...c,
        pauses: {
          ...(c.pauses ?? {}),
          [`after:${action.afterSceneId}`]: { name: action.name, minutes: action.minutes },
        },
      }));

    case "REMOVE_PAUSE": {
      const pauseKey = `after:${action.afterSceneId}`;
      const existing = state.project!.cuts.find((c) => c.id === state.activeCutId)?.pauses ?? {};
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { [pauseKey]: _removed, ...rest } = existing;
      return withUndo(state, (c) => ({ ...c, pauses: rest }));
    }

    case "UPDATE_SETTINGS":
      return {
        ...state,
        project: { ...withSettings(state.project!, action.name, action.settings), updatedAt: now() },
      };

    case "REASSIGN_SPEECH":
      return withUndo(state, (c) => reassignSpeech(c, action.sceneUnits, action.unitId, action.characterIds));

    case "SET_CHARACTER_ALIAS": {
      const existing = state.project!.cuts.find((c) => c.id === state.activeCutId)?.characterAliases ?? {};
      if (!action.alias) {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { [action.characterId]: _removed, ...rest } = existing;
        return withUndo(state, (c) => ({ ...c, characterAliases: rest }));
      }
      return withUndo(state, (c) => ({
        ...c,
        characterAliases: { ...existing, [action.characterId]: action.alias! },
      }));
    }

    case "TOGGLE_CHARACTER_LINK": {
      const existing = state.project!.cuts.find((c) => c.id === state.activeCutId)?.characterLinks ?? [];
      // Always store pairs in sorted order so we can do a simple equality check
      const [keyA, keyB] =
        action.charIdA < action.charIdB
          ? [action.charIdA, action.charIdB]
          : [action.charIdB, action.charIdA];
      const alreadyLinked = existing.some(([a, b]) => a === keyA && b === keyB);
      const newLinks: Array<[string, string]> = alreadyLinked
        ? existing.filter(([a, b]) => !(a === keyA && b === keyB))
        : [...existing, [keyA, keyB]];
      return withUndo(state, (c) => ({
        ...c,
        characterLinks: newLinks.length > 0 ? newLinks : undefined,
      }));
    }

    case "TOGGLE_MARK_FOR_REMOVAL": {
      const existing =
        state.project!.cuts.find((c) => c.id === state.activeCutId)?.markedForRemoval ?? [];
      const isMarked = existing.includes(action.characterId);
      const next = isMarked
        ? existing.filter((id) => id !== action.characterId)
        : [...existing, action.characterId];
      return withUndo(state, (c) => ({
        ...c,
        markedForRemoval: next.length > 0 ? next : undefined,
      }));
    }

    case "BULK_SET_CAST":
      return {
        ...state,
        project: { ...setCast(state.project!, action.assignments, action.actors), updatedAt: now() },
      };

    case "REPLACE_CAST":
      return {
        ...state,
        project: { ...replaceCast(state.project!, action.assignments, action.actors, action.name), updatedAt: now() },
      };

    case "ENSURE_CHOSEN_OPTION": {
      const p = state.project!;
      const chosen = chosenOption(p);
      if (chosen && chosen.id === p.activeCastOptionId) return state;
      const project = chosen ? markChosen(p, chosen.id) : addCastAsOption(p, action.newOptionId);
      return { ...state, project: { ...project, updatedAt: now() } };
    }

    case "SAVE_CAST_OPTION":
      return { ...state, project: { ...addCastOption(state.project!, action.option), updatedAt: now() } };

    case "APPLY_CAST_OPTION": {
      const option = state.project!.castOptions?.find((o) => o.id === action.optionId);
      if (!option) return state;
      const cutLinks = state.project!.cuts.find((c) => c.id === state.activeCutId)?.characterLinks ?? [];
      const pairKeys = (pairs: Array<[string, string]>) => pairs.map((pair) => pair.join()).sort().join("|");
      const links = option.characterLinks && pairKeys(option.characterLinks) !== pairKeys(cutLinks)
        ? option.characterLinks
        : null;
      const next = links ? withUndo(state, (c) => ({ ...c, characterLinks: links.length > 0 ? links : undefined })) : state;
      const project = markChosen(next.project!, option.id);
      return {
        ...next,
        project: {
          ...project,
          assignments: option.assignments,
          castOptions: project.castOptions!.map((o) => {
            // The cut holds the chosen option's pairs now. Options that relied on the pairs it
            // held before get their own copy.
            if (o.id === option.id) return { ...o, characterLinks: undefined };
            return links && !o.characterLinks ? { ...o, characterLinks: cutLinks } : o;
          }),
          updatedAt: now(),
        },
      };
    }

    case "RENAME_CAST_OPTION": {
      const p = state.project!;
      const opts = (p.castOptions ?? []).map((o) =>
        o.id === action.optionId ? { ...o, name: action.name } : o,
      );
      return { ...state, project: { ...p, castOptions: opts, updatedAt: now() } };
    }

    case "DELETE_CAST_OPTION": {
      const p = state.project!;
      const opts = (p.castOptions ?? []).filter((o) => o.id !== action.optionId);
      const wasActive = p.activeCastOptionId === action.optionId;
      return {
        ...state,
        project: {
          ...p,
          castOptions: opts,
          ...(wasActive ? { activeCastOptionId: undefined } : {}),
          updatedAt: now(),
        },
      };
    }

    case "UPDATE_CAST_OPTION": {
      const p = state.project!;
      const opts = (p.castOptions ?? []).map((o) => {
        if (o.id !== action.optionId) return o;
        const next = { ...o, ...action.changes };
        const differs = next.characterLinks !== undefined || !sameAssignments(next.assignments, p.assignments);
        return { ...next, aheadOfCast: (o.id === p.activeCastOptionId && differs) || undefined };
      });
      return { ...state, project: { ...p, castOptions: opts, updatedAt: now() } };
    }

    case "SPLIT_SPEECH":
      return withUndo(state, (c) => splitSpeech(c, action.speech, action.unitId, action.lineIndex, action.wordOffset));

    case "MERGE_SPEECH":
      return withUndo(state, (c) => mergeSpeech(c, action.speech, action.unitId));

    case "ADD_INSERTION":
      return withUndo(state, (c) => insertItem(c, { speech: action.insertion }));

    case "REMOVE_INSERTED":
      return withUndo(state, (c) => removeInserted(c, action.itemId));

    case "UPDATE_INSERTION": {
      return withUndo(state, (c) => {
        if (!c.insertions?.[action.insertionId]) return c;
        return {
          ...c,
          insertions: {
            ...c.insertions,
            [action.insertionId]: {
              ...c.insertions[action.insertionId],
              characterId: action.characterId,
              lines: action.lines,
            },
          },
        };
      });
    }

    case "SET_STAGE_DURATION": {
      return withUndo(state, (c) => ({
        ...c,
        stageDurations: { ...(c.stageDurations ?? {}), [action.stageId]: action.minutes },
      }));
    }

    case "CLEAR_STAGE_DURATION": {
      return withUndo(state, (c) => {
        const newDurations = { ...(c.stageDurations ?? {}) };
        delete newDurations[action.stageId];
        return {
          ...c,
          stageDurations: Object.keys(newDurations).length > 0 ? newDurations : undefined,
        };
      });
    }

    case "SET_PART_INDENT_OVERRIDE": {
      return withUndo(state, (c) => {
        if (action.value === null) {
          const ovr = { ...(c.partIndentOverrides ?? {}) };
          delete ovr[action.lineId];
          return { ...c, partIndentOverrides: Object.keys(ovr).length > 0 ? ovr : undefined };
        }
        return { ...c, partIndentOverrides: { ...(c.partIndentOverrides ?? {}), [action.lineId]: action.value } };
      });
    }

    case "INSERT_SD":
      return withUndo(state, (c) => insertItem(c, { direction: action.sd }));

    case "UPDATE_INSERTED_SD":
      return withUndo(state, (c) => ({ ...c, insertedSDs: { ...c.insertedSDs, [action.sd.id]: action.sd } }));

    case "SET_SD_FLAGS": {
      return withUndo(state, (c) => {
        const overrides = { ...(c.sdFlagOverrides ?? {}) };
        if (action.isSong === undefined && action.isDance === undefined) {
          delete overrides[action.sdId];
        } else {
          const existing = overrides[action.sdId] ?? {};
          const updated: { isSong?: boolean; isDance?: boolean } = { ...existing };
          if (action.isSong !== undefined) updated.isSong = action.isSong;
          if (action.isDance !== undefined) updated.isDance = action.isDance;
          overrides[action.sdId] = updated;
        }
        return {
          ...c,
          sdFlagOverrides: Object.keys(overrides).length > 0 ? overrides : undefined,
        };
      });
    }

    case "SET_SD_TEXT": {
      return withUndo(state, (c) => {
        const edits = { ...(c.sdTextEdits ?? {}) };
        if (!action.text?.trim()) {
          delete edits[action.stageId];
        } else {
          edits[action.stageId] = action.text;
        }
        return {
          ...c,
          sdTextEdits: Object.keys(edits).length > 0 ? edits : undefined,
        };
      });
    }

    case "SET_DELIVERY_NOTE": {
      return withUndo(state, (c) => {
        const edits = { ...(c.deliveryNoteEdits ?? {}) };
        if (action.text === null) {
          delete edits[action.speechId];
        } else {
          edits[action.speechId] = action.text;
        }
        return {
          ...c,
          deliveryNoteEdits: Object.keys(edits).length > 0 ? edits : undefined,
        };
      });
    }

    case "TOGGLE_LINE_SONG": {
      return withUndo(state, (c) => {
        const overrides = { ...(c.lineSongOverrides ?? {}) };
        if (action.currentValue) {
          // Currently song: toggle off — if TEI default is true, set false; if TEI default is false (was manually set), delete key
          overrides[action.lineId] = false;
        } else {
          // Currently not song: toggle on
          overrides[action.lineId] = true;
        }
        return {
          ...c,
          lineSongOverrides: Object.keys(overrides).length > 0 ? overrides : undefined,
        };
      });
    }

    case "SET_ACT_DESCRIPTION": {
      const p = state.project!;
      const actDescriptions = { ...(p.actDescriptions ?? {}) };
      if (action.description === null) {
        delete actDescriptions[action.actId];
      } else {
        actDescriptions[action.actId] = action.description;
      }
      return {
        ...state,
        project: {
          ...p,
          actDescriptions: Object.keys(actDescriptions).length > 0 ? actDescriptions : undefined,
          updatedAt: now(),
        },
      };
    }

    case "SET_SCENE_DESCRIPTION": {
      const p = state.project!;
      const sceneDescriptions = { ...(p.sceneDescriptions ?? {}) };
      if (action.description === null) {
        delete sceneDescriptions[action.sceneId];
      } else {
        sceneDescriptions[action.sceneId] = action.description;
      }
      return {
        ...state,
        project: {
          ...p,
          sceneDescriptions: Object.keys(sceneDescriptions).length > 0 ? sceneDescriptions : undefined,
          updatedAt: now(),
        },
      };
    }

    case "ADD_SCENE_SPLIT": {
      const split = { id: generateId(), afterUnitId: action.afterUnitId };
      return withUndo(state, (c) => addSceneSplit(c, action.realSceneId, action.sceneUnits, split));
    }

    case "REMOVE_SCENE_SPLIT":
      return withUndo(state, (c) => removeSceneSplit(c, action.realSceneId, action.sceneUnits, action.splitId));

    default:
      return state;
  }
}

/**
 * Change the active cut and keep the old one on the undo stack. Use this for every edit to
 * the script. An `updater` that returns the cut it was given changed nothing, so it adds no
 * undo step and leaves Redo alone.
 */
function withUndo(state: ProjectState, updater: (cut: Cut) => Cut): ProjectState {
  const before = state.project?.cuts.find((c) => c.id === state.activeCutId);
  if (!state.project || !before) return state;
  const after = updater(before);
  if (after === before) return state;
  return {
    ...state,
    project: {
      ...state.project,
      cuts: state.project.cuts.map((c) => (c === before ? after : c)),
      updatedAt: now(),
    },
    undoStack: [...state.undoStack, before].slice(-MAX_HISTORY),
    redoStack: [],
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
