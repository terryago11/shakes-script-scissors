"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { flushSync } from "react-dom";
import type { Play, Act, Scene, ScriptUnit } from "@/types/play";
import type { Cut, Project } from "@/types/project";
import { useProject } from "@/lib/project/ProjectStore";
import { getEffectiveSceneOrder, resolveCharacterName } from "@/lib/project/projectUtils";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { computeStageTime, computeOnStageByScene } from "@/lib/cuts/StageTimeEngine";
import type { LineEditTarget } from "@/lib/cuts/resolveSelection";
import { savedStatus } from "@/lib/cuts/sceneUnits";
import { buildEditIndex, buildSearchIndex, findInScript, scriptSelector, type SearchEntry } from "@/lib/cuts/scriptIndex";
import { buildSceneView, involves, ORIGINAL_TEXT, type ScriptItem } from "@/lib/cuts/scriptView";
import { fullyCutCharacters } from "@/lib/cuts/CastingUtils";
import { characterParts, NO_PART } from "@/lib/cuts/characterPart";
import { characterNames } from "@/lib/cuts/directionText";
import { isPartlyRemoved } from "@/lib/cuts/removeCharacter";
import OnStageSidebar from "./OnStageSidebar";
import ActBlock from "./ActBlock";
import PrefaceBlock from "./PrefaceBlock";
import DiffView from "./DiffView";
import DraftPickers from "./DraftPickers";
import FilterBar from "./FilterBar";
import { useCutSelection } from "./useCutSelection";
import RemoveCharacterDialog from "@/components/RemoveCharacterDialog";
import FindBar, { useFindKeys } from "@/components/FindBar";
import ShakespeareAnimation from "@/components/EasterEgg/ShakespeareAnimation";
import type { ScriptFilter } from "@/components/LineCounts/CountList";
import LineCountPanel from "@/components/LineCounts/LineCountPanel";
import { useEditMode } from "@/lib/ui/EditModeContext";
import { useEditNav } from "@/lib/ui/EditNavContext";
import { useViewMode } from "@/lib/ui/ViewModeContext";
import { useSearch } from "@/lib/ui/SearchContext";
import { useClickOutside } from "@/lib/ui/useClickOutside";
import { usePlay } from "@/lib/ui/usePlay";
import { keepPlace, scenesOnPage, topOfScript } from "@/lib/ui/scriptPlace";

const SHORT_LABELS: Partial<Record<string, string>> = { prologue: "pr", epilogue: "ep", induction: "in", chorus: "ch" };

/** "1:2", "pr:1", "3:ch". By number: counting would name the scene after a chorus one too high. */
function shortLabel(act: Act, scene: Scene): string {
  return `${SHORT_LABELS[act.divType ?? "act"] ?? act.number}:${SHORT_LABELS[scene.sceneType ?? "scene"] ?? (scene.number || 1)}`;
}

/** The play with one scene in it, to count that scene alone. */
function onlyScene(play: Play, sceneId: string): Play {
  return {
    ...play,
    acts: play.acts.flatMap((act) => {
      const scenes = act.scenes.filter((s) => s.id === sceneId);
      return scenes.length > 0 ? [{ ...act, scenes }] : [];
    }),
  };
}

function buildViews(play: Play, cut: Cut): Map<string, ScriptItem[]> {
  return new Map(play.acts.flatMap((act) => act.scenes.map((scene) => [scene.id, buildSceneView(scene, cut, play.castList)])));
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("input, textarea, [contenteditable]") !== null;
}

interface Props {
  playId: string;
}

export default function ScriptEditor({ playId }: Props) {
  const { project, activeCut } = useProject();
  const { play, error } = usePlay(playId);

  if (error) {
    return <div className="flex items-center justify-center py-24 text-red-600 dark:text-red-400">{error}</div>;
  }
  if (!play) {
    return <div className="flex items-center justify-center py-24 text-muted">Loading {playId}…</div>;
  }
  if (!project || !activeCut) return null;
  return <LoadedEditor play={play} project={project} activeCut={activeCut} />;
}

function LoadedEditor({ play, project, activeCut }: { play: Play; project: Project; activeCut: Cut }) {
  const { dispatch } = useProject();
  // Other pages link to one character's part
  const linkedCharacter = useSearchParams().get("character");
  const [filter, setFilter] = useState<ScriptFilter>(linkedCharacter ? { type: "character", id: linkedCharacter } : null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [easterEggVisible, setEasterEggVisible] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelButtonRef = useRef<HTMLButtonElement>(null);
  // The panel stands at the end of the page, far from its button: the keyboard goes there with it, and back
  useEffect(() => {
    if (panelOpen) panelRef.current?.focus({ preventScroll: true });
  }, [panelOpen]);
  function closePanel() {
    setPanelOpen(false);
    panelButtonRef.current?.focus({ preventScroll: true });
  }
  const [sidebarMode, setSidebarMode] = useState<"info" | "onstage">("info");
  // Side by side pickers: null = active cut (left) / original text (right)
  const [diffLeftId, setDiffLeftId] = useState<string | null>(null);
  const [diffRightId, setDiffRightId] = useState<string | null>(null);
  /** True from a jump until its scroll event. The scene jumped to may be too near the end to reach the top. */
  const jumpingRef = useRef(false);
  const { activeTool, setActiveTool } = useEditMode();
  const { setEdits, currentUnitId, moves } = useEditNav();
  const { viewMode, setViewMode, focusedSceneId, setFocusedSceneId } = useViewMode();
  const { searchOpen, setSearchOpen } = useSearch();
  const scriptColRef = useRef<HTMLDivElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMatchIdx, setSearchMatchIdx] = useState(0);
  const [searchHighlight, setSearchHighlight] = useState<string | null>(null);
  const [collapsedActs, setCollapsedActs] = useState<Set<string>>(new Set());
  const [collapsedScenes, setCollapsedScenes] = useState<Set<string>>(new Set());
  // Selector to scroll to once its act and scene have been opened
  const pendingScrollRef = useRef<string | null>(null);
  const [scenePickerOpen, setScenePickerOpen] = useState(false);
  const scenePickerRef = useRef<HTMLDivElement>(null);

  // ── What is on screen ─────────────────────────────────────────────────────
  const isDiff = viewMode === "diff";
  const leftDiffCut = project.cuts.find((c) => c.id === diffLeftId) ?? activeCut;
  const rightDiffCut = project.cuts.find((c) => c.id === diffRightId) ?? null;
  const shownCut = isDiff ? leftDiffCut : activeCut;

  const views = useMemo(() => buildViews(play, shownCut), [play, shownCut]);
  const rightViews = useMemo(() => (isDiff ? buildViews(play, rightDiffCut ?? ORIGINAL_TEXT) : null), [play, isDiff, rightDiffCut]);
  const sceneOrder = useMemo(() => getEffectiveSceneOrder(play, shownCut), [play, shownCut]);
  // The page opens at the top. Without a scene, the bar that names it would come late and move the script down.
  const [activeSceneId, setActiveSceneId] = useState(sceneOrder[0]);
  const sceneOfUnit = useMemo(
    () => new Map([...views].flatMap(([sceneId, items]) => items.map((item) => [item.id, sceneId] as const))),
    [views]
  );
  const { sceneById, actOfScene } = useMemo(() => {
    const pairs = play.acts.flatMap((act) => act.scenes.map((scene) => ({ act, scene })));
    return {
      sceneById: new Map(pairs.map(({ scene }) => [scene.id, scene])),
      actOfScene: new Map(pairs.map(({ act, scene }) => [scene.id, act])),
    };
  }, [play]);

  const { assignments, actors, settings } = project;
  const filteredCharacterIds = useMemo(() => {
    if (!filter) return new Set<string>();
    if (filter.type === "character") return new Set([filter.id]);
    return new Set(assignments.filter((a) => a.actorId === filter.id).map((a) => a.characterId));
  }, [filter, assignments]);

  const { lineCounts } = useMemo(() => computeCuts(play, activeCut, assignments, actors), [play, activeCut, assignments, actors]);
  const gone = useMemo(() => fullyCutCharacters(play, activeCut), [play, activeCut]);
  const filteredPart = useMemo(
    () => (filter?.type === "character" ? characterParts(play, activeCut).get(filter.id) ?? NO_PART : null),
    [filter, play, activeCut]
  );
  /** Directions, and speeches with a note, that have the name of the filtered character, who is no longer in the draft */
  const toReword = useMemo(
    () => new Set(filteredPart && !isDiff && gone.has(filter!.id) ? [...filteredPart.directions, ...filteredPart.namedOnly].map(({ id }) => id) : []),
    [filteredPart, isDiff, gone, filter]
  );
  /** The speeches and directions that the filter shows, or null when everything is shown */
  const filteredIds = useMemo(() => filter && new Set([...views.values(), ...rightViews?.values() ?? []].flat()
    .filter((item) => toReword.has(item.id) || involves(item, filteredCharacterIds, viewMode === "clean"))
    .map((item) => item.id)
  ), [filter, filteredCharacterIds, views, rightViews, viewMode, toReword]);
  const stageTime = useMemo(() => computeStageTime(play, activeCut, settings), [play, activeCut, settings]);
  const focused = useMemo(() => {
    if (!focusedSceneId) return null;
    const scenePlay = onlyScene(play, focusedSceneId);
    return {
      lineCounts: computeCuts(scenePlay, activeCut, assignments, actors).lineCounts,
      stageTime: computeStageTime(scenePlay, { ...activeCut, pauses: {} }, settings),
    };
  }, [play, focusedSceneId, activeCut, assignments, actors, settings]);
  const onStageByScene = useMemo(() => computeOnStageByScene(play, activeCut), [play, activeCut]);

  // The other views are for reading: Clean hides what is cut, and Side by side can show any two drafts
  useEffect(() => {
    if (viewMode !== "standard") setActiveTool("none");
  }, [viewMode, setActiveTool]);

  // The tool ends with this page. Its bar would cover the bar of the next one, and undo edits nobody sees there.
  useEffect(() => () => setActiveTool("none"), [setActiveTool]);

  // Esc leaves edit mode; Ctrl/Cmd+Z undoes; Ctrl/Cmd+Shift+Z or Ctrl+Y redoes, also without a tool, because
  // a character can be removed without one. While the user is typing in a field these keys belong to the field.
  useEffect(() => {
    if (viewMode !== "standard") return;
    function handleKeyDown(e: KeyboardEvent) {
      if (document.querySelector("dialog[open]")) return; // these keys are for the dialog
      if (isTyping(e.target)) return;
      const key = e.key.toLowerCase();
      if (e.key === "Escape") {
        if (activeTool === "none" || e.target instanceof HTMLSelectElement) return; // Esc closes the list
        if (!searchOpen) keepPlace(() => setActiveTool("none")); // the first Esc closes Find
      } else if ((e.metaKey || e.ctrlKey) && (key === "z" || key === "y")) {
        e.preventDefault();
        dispatch({ type: key === "y" || e.shiftKey ? "REDO" : "UNDO" });
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [viewMode, activeTool, setActiveTool, searchOpen, dispatch]);

  // Highlight the current search match in the DOM
  useEffect(() => {
    const el = searchHighlight ? scriptColRef.current?.querySelector(searchHighlight) : null;
    el?.setAttribute("data-search-current", "true");
    return () => el?.removeAttribute("data-search-current");
  }, [searchHighlight, collapsedActs, collapsedScenes]);

  useClickOutside(scenePickerRef, scenePickerOpen, () => setScenePickerOpen(false));

  // Once the act or scene is open, or the scene in focus, scroll to what was looked for in it
  useEffect(() => {
    if (!pendingScrollRef.current) return;
    const el = scriptColRef.current?.querySelector(pendingScrollRef.current);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    pendingScrollRef.current = null;
  }, [collapsedActs, collapsedScenes, focusedSceneId]);

  useFindKeys(setSearchOpen);

  useEffect(() => {
    if (searchOpen) return;
    setSearchQuery("");
    setSearchMatchIdx(0);
    setSearchHighlight(null);
  }, [searchOpen]);

  // Tell the toolbar which units the active tool has changed
  useEffect(() => {
    const items = sceneOrder.flatMap((sceneId) => views.get(sceneId) ?? []);
    setEdits(activeTool, buildEditIndex(items, activeCut, activeTool));
  }, [views, sceneOrder, activeCut, activeTool, setEdits]);

  /** Scroll to something in the script, first opening the act and scene it is in. */
  function reveal(selector: string, sceneId: string | undefined) {
    const actId = sceneId && actOfScene.get(sceneId)?.id;
    const isOutOfFocus = focusedSceneId !== null && focusedSceneId !== sceneId;
    if (sceneId && actId && (isOutOfFocus || collapsedActs.has(actId) || collapsedScenes.has(sceneId))) {
      pendingScrollRef.current = selector;
      if (isOutOfFocus) setFocusedSceneId(sceneId);
      setCollapsedActs((prev) => new Set([...prev].filter((id) => id !== actId)));
      setCollapsedScenes((prev) => new Set([...prev].filter((id) => id !== sceneId)));
      return;
    }
    scriptColRef.current?.querySelector(selector)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  // Go to the edit the user has moved to in the toolbar
  useEffect(() => {
    if (moves === 0 || !currentUnitId) return;
    const sceneId = sceneOfUnit.get(currentUnitId);
    if (sceneId) setActiveSceneId(sceneId);
    reveal(scriptSelector(currentUnitId), sceneId);
  // Only when the user moves, not when the list changes
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moves]);

  /** Scenes where the filtered characters have no part are not shown, and cannot be jumped to. */
  const isShown = (sceneId: string) => !filteredIds ||
    [views, rightViews].some((of) => of?.get(sceneId)?.some((item) => filteredIds.has(item.id)));

  /** The scene name and the On Stage panel go with the scene at the top of the screen. */
  const followScript = useCallback(() => {
    if (jumpingRef.current) return;
    // A heading just below the bars already names the scene the user is in
    const top = topOfScript() + 80;
    const scene = scenesOnPage().find((element) => element.getBoundingClientRect().bottom > top);
    if (scene) setActiveSceneId(scene.id.replace(/^scene-/, ""));
  }, []);

  useEffect(() => {
    function handleScroll() {
      followScript();
      jumpingRef.current = false;
    }
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [followScript]);

  // Scenes can come and go without any scrolling
  useEffect(followScript, [followScript, shownCut.id, viewMode, focusedSceneId, filteredIds, collapsedActs]);

  function jumpToScene(sceneId: string) {
    const from = window.scrollY;
    document.getElementById(`scene-${sceneId}`)?.scrollIntoView({ block: "start" });
    jumpingRef.current = window.scrollY !== from;
  }

  function focusScene(sceneId: string) {
    flushSync(() => setFocusedSceneId(sceneId));
    jumpToScene(sceneId);
  }

  const sceneTitle = (sceneId: string | null): string | null => {
    const act = sceneId ? actOfScene.get(sceneId) : undefined;
    if (!sceneId || !act) return null;
    const actTitle = act.divType === "prologue" ? "Prologue"
      : act.divType === "epilogue" ? "Epilogue"
      : act.divType === "induction" ? "Induction"
      : act.title;
    return `${actTitle} · ${sceneById.get(sceneId)!.title}`;
  };
  const contextLabel = sceneTitle(activeSceneId);

  // ── Search ────────────────────────────────────────────────────────────────
  const searchIndex = useMemo(() => {
    if (!searchOpen) return [];
    const isFound = (item: ScriptItem) => !filteredIds || filteredIds.has(item.id);
    return sceneOrder.filter((id) => !focusedSceneId || id === focusedSceneId).flatMap((sceneId) => {
      const index = (from: Map<string, ScriptItem[]>, cut: Cut) =>
        buildSearchIndex((from.get(sceneId) ?? []).filter(isFound), cut, viewMode === "clean");
      const left = index(views, shownCut);
      if (!rightViews) return left;
      // Side by side: a line that reads the same on both sides is one match
      const seen = new Set(left.map((e) => e.selector + e.text));
      return [...left, ...index(rightViews, rightDiffCut ?? ORIGINAL_TEXT).filter((e) => !seen.has(e.selector + e.text))];
    });
  }, [searchOpen, views, rightViews, sceneOrder, focusedSceneId, filteredIds, viewMode, shownCut, rightDiffCut]);

  const searchMatches = findInScript(searchIndex, searchQuery);
  const clampedMatchIdx = searchMatches.length > 0 ? searchMatchIdx % searchMatches.length : 0;

  function showMatch(match: SearchEntry | undefined) {
    setSearchHighlight(match?.selector ?? null);
    if (match) reveal(match.selector, sceneOfUnit.get(match.unitId));
  }

  function moveMatch(dir: 1 | -1) {
    if (searchMatches.length === 0) return;
    const next = (clampedMatchIdx + dir + searchMatches.length) % searchMatches.length;
    setSearchMatchIdx(next);
    showMatch(searchMatches[next]);
  }

  function handleSearchQueryChange(q: string) {
    setSearchQuery(q);
    setSearchMatchIdx(0);
    showMatch(findInScript(searchIndex, q)[0]);
  }

  // ── Edits ─────────────────────────────────────────────────────────────────

  /** All units of the scenes these units are in, which editing needs as context */
  function sceneUnitsAround(unitIds: string[]): ScriptUnit[] {
    const sceneIds = new Set(unitIds.map((id) => sceneOfUnit.get(id)));
    return [...views].flatMap(([sceneId, items]) =>
      sceneIds.has(sceneId) ? items.flatMap((item) => (item.type === "divider" ? [] : [item.resolved.unit])) : []
    );
  }

  function handleCutSelection(targets: LineEditTarget[], speeches: Set<string>) {
    const unitIds = [...new Set(targets.map((t) => t.unitId))];
    const sceneUnits = sceneUnitsAround(unitIds);
    const isWhole = (unitId: string) => {
      const unit = sceneUnits.find((u) => u.id === unitId);
      return unit?.type === "speech" && unit.lines.every((line) =>
        targets.some((t) => t.unitId === unitId && t.lineId === line.id && t.start === 0 && t.end >= line.text.length)
      );
    };
    const wholeUnits = new Set(unitIds.filter(isWhole));
    // Speeches without words, such as "MARINA [sings]", and those that are cut already go with what is cut around
    // them, if they are shown. So what the removal of a character has cut stays cut here when they come back.
    const isSelected = (unit: ScriptUnit) => speeches.has(unit.id);
    sceneUnits.slice(sceneUnits.findIndex(isSelected), sceneUnits.findLastIndex(isSelected) + 1)
      .filter((unit) => unit.type === "speech" && (!filteredIds || filteredIds.has(unit.id))
        && (savedStatus(activeCut, unit.id) === "cut" || !unit.lines.some((line) => line.text.trim())))
      .forEach((unit) => wholeUnits.add(unit.id));
    // One gesture is one edit, so that one Undo takes it all back
    dispatch({
      type: "APPLY_CUTS",
      sceneUnits,
      unitIds: [...wholeUnits],
      ops: targets.filter((t) => !wholeUnits.has(t.unitId))
        .map(({ unitId, lineId, start, end }) => ({ unitId, op: { type: "cut", lineId, start, end } })),
    });
  }

  const { pending: hasPendingCut, cutPending } = useCutSelection(scriptColRef, activeTool === "cut", handleCutSelection);

  function toggleAct(actId: string) {
    const isCollapsing = !collapsedActs.has(actId);
    setCollapsedActs((prev) => {
      const next = new Set(prev);
      isCollapsing ? next.add(actId) : next.delete(actId);
      return next;
    });
    if (isCollapsing) {
      const actScenes = play.acts.find((a) => a.id === actId)?.scenes ?? [];
      setCollapsedScenes((prev) => {
        const next = new Set(prev);
        actScenes.forEach((s) => next.delete(s.id));
        return next;
      });
    }
  }

  function goToScene(sceneId: string) {
    const actId = actOfScene.get(sceneId)!.id;
    if (collapsedActs.has(actId)) flushSync(() => toggleAct(actId));
    setActiveSceneId(sceneId);
    jumpToScene(sceneId);
  }

  const toggleScene = useCallback((sceneId: string) => {
    setCollapsedScenes((prev) => {
      const next = new Set(prev);
      next.has(sceneId) ? next.delete(sceneId) : next.add(sceneId);
      return next;
    });
  }, []);

  function handleFilterCharacter(characterId: string | null) {
    keepPlace(() => setFilter(characterId ? { type: "character", id: characterId } : null));
  }

  function handleFilterActor(actorId: string | null) {
    keepPlace(() => setFilter(actorId ? { type: "actor", id: actorId } : null));
  }

  const nameOf = (characterId: string) => resolveCharacterName(characterId, activeCut.characterAliases, play.castList);
  const filterLabel = filter && (filter.type === "character" ? nameOf(filter.id) : actors.find((a) => a.id === filter.id)?.name) || filter?.id;
  const hasNothingToShow = focusedSceneId ? !isShown(focusedSceneId) : !sceneOrder.some(isShown);

  // Neighbouring scenes of one act share a heading. A moved scene can give an act two headings.
  const orderedGroups = useMemo(() => {
    const groups: Array<{ act: Act; scenes: Scene[] }> = [];
    for (const sceneId of sceneOrder) {
      const scene = sceneById.get(sceneId);
      const act = actOfScene.get(sceneId);
      if (!scene || !act) continue;
      const last = groups.at(-1);
      if (last?.act === act) last.scenes.push(scene);
      else groups.push({ act, scenes: [scene] });
    }
    return groups;
  }, [sceneOrder, sceneById, actOfScene]);

  const names = useMemo(() => characterNames(play, activeCut.characterAliases), [play, activeCut.characterAliases]);

  // Characters with an entrance somewhere in this cut (the reassign menu warns about the others)
  const charsWithEntrance = useMemo(() => new Set([...views.values()].flat().flatMap((item) =>
    item.type === "stage" && item.resolved.status === "kept" && item.resolved.unit.stageType === "entrance" ? item.resolved.characters : []
  )), [views]);
  const onRestoreScene = useCallback(() => setEasterEggVisible(true), []);

  const sharedActBlockProps = {
    views,
    assignments,
    actors,
    castList: play.castList,
    characterNames: names,
    isShown,
    filteredIds,
    toReword,
    focusedSceneId,
    charsWithEntrance,
    onRestoreScene,
    activeCut,
  };

  const filteredCharacter = filter && filteredPart && !isDiff ? {
    part: filteredPart,
    isGone: gone.has(filter.id),
    isMarked: activeCut.markedForRemoval?.includes(filter.id) ?? false,
    canBringBack: gone.has(filter.id) || isPartlyRemoved(play, activeCut, filter.id),
    // In Standard, where they see what it changed and can undo it
    onRemove: () => { keepPlace(() => setViewMode("standard")); setRemovingId(filter.id); },
    onBringBack: () => dispatch({ type: "BRING_BACK_CHARACTER", play, characterId: filter.id }),
  } : undefined;

  // The bar that is fixed under the page header, if any, covers the top of both columns
  const hasSceneBar = Boolean(focusedSceneId || contextLabel);
  const barHeight = searchOpen ? "3rem" : hasSceneBar ? "1.8rem" : "0rem";
  const sceneBarBottom = `calc(3.5rem + ${barHeight})`;
  // Below it: who is shown, or side by side the names of the two drafts
  const filterBarHeight = !filterLabel ? "[--filter-bar:0rem]" : filteredCharacter ? "[--filter-bar:4.5rem] sm:[--filter-bar:2.7rem]" : "[--filter-bar:2.7rem]";
  const secondBarHeight = `var(--filter-bar) + ${isDiff ? 2.25 : 0}rem`;

  const sidebar = (
    <>
      <div className="flex border-b border-stone-200 dark:border-stone-800 text-xs sticky top-0 bg-white dark:bg-stone-900 z-10">
        {([["info", "Info"], ["onstage", "On Stage"]] as const).map(([mode, label]) => (
          <button
            key={mode}
            className={`flex-1 py-1.5 font-medium transition-colors ${sidebarMode === mode ? "bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300" : "text-muted hover:text-stone-800 dark:hover:text-stone-200"}`}
            onClick={() => setSidebarMode(mode)}
          >{label}</button>
        ))}
        <button className="lg:hidden shrink-0 px-4 py-1.5 font-medium text-muted hover:text-stone-800 dark:hover:text-stone-200 transition-colors" onClick={closePanel}>
          ✕ Close
        </button>
      </div>
      {sidebarMode === "info" ? (
        <LineCountPanel
          play={play}
          lineCounts={focused?.lineCounts ?? lineCounts}
          actors={actors}
          assignments={assignments}
          filter={filter}
          onFilterCharacter={handleFilterCharacter}
          onFilterActor={handleFilterActor}
          stageTime={focused?.stageTime ?? stageTime}
          settings={settings}
          isFocused={!!focusedSceneId}
          characterAliases={activeCut.characterAliases}
          gone={gone}
        />
      ) : (
        <OnStageSidebar
          play={play}
          activeCut={activeCut}
          onStageByScene={onStageByScene}
          activeSceneId={activeSceneId}
          actors={actors}
          assignments={assignments}
          characterAliases={activeCut.characterAliases}
        />
      )}
    </>
  );

  // On a smaller screen the sidebar is a drawer. Its button is in the strip, where it covers none of the script,
  // or at the end of the Find bar
  const drawerButton = !isDiff && (
    <button
      ref={panelButtonRef}
      className={`lg:hidden shrink-0 self-stretch px-3 text-xs font-medium border-l border-amber-200 dark:border-amber-900 bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-900/70 transition-colors ${searchOpen ? "-my-2 -mr-4" : ""}`}
      onClick={() => { setPanelOpen((o) => !o); setScenePickerOpen(false); }}
      aria-expanded={panelOpen}
      title={panelOpen ? "Close the counts and who is on stage" : "Show the counts and who is on stage"}
    >
      ≡<span className={searchOpen ? "max-[359px]:sr-only" : ""}> {sidebarMode === "onstage" ? "On Stage" : "Info"}</span>
    </button>
  );

  return (
    <>
    {/* Focus mode strip — same shape/size as context strip, fixed below navbar */}
    {focusedSceneId && !searchOpen && (
      <div className="no-print fixed top-14 left-0 right-0 z-30">
        <div className="flex items-center bg-amber-50/95 dark:bg-amber-950/95 backdrop-blur-sm border-b border-amber-200 dark:border-amber-900">
          <button
            onClick={() => keepPlace(() => setFocusedSceneId(null))}
            title="Exit focus"
            className="shrink-0 px-3 py-1 text-amber-700 dark:text-amber-400 hover:text-amber-900 dark:hover:text-amber-300 hover:bg-amber-100/95 dark:hover:bg-amber-900/95 transition-colors border-r border-amber-200 dark:border-amber-900 text-sm"
          >
            ◉
          </button>
          <span className="flex-1 text-xs text-amber-700 dark:text-amber-400 font-medium tracking-wide px-3 py-1">
            {sceneTitle(focusedSceneId)}
          </span>
          {drawerButton}
        </div>
      </div>
    )}

    {/* Context strip — fixed below navbar, doubles as scene jumper + focus toggle */}
    {contextLabel && !focusedSceneId && !searchOpen && (
      <div ref={scenePickerRef} className="no-print fixed top-14 left-0 right-0 z-30">
        <div className="flex items-center bg-white/95 dark:bg-stone-950/95 backdrop-blur-sm border-b border-stone-100 dark:border-stone-800">
          {/* Focus toggle */}
          <button
            onClick={() => activeSceneId && focusScene(activeSceneId)}
            title="Focus on current scene"
            className="shrink-0 px-3 py-1 text-muted hover:text-stone-800 dark:hover:text-stone-200 hover:bg-stone-50/95 dark:hover:bg-stone-900/95 transition-colors border-r border-stone-100 dark:border-stone-800 text-sm"
          >
            ○
          </button>
          {/* Scene picker trigger */}
          <button
            onClick={() => setScenePickerOpen((o) => !o)}
            className="flex-1 flex items-center gap-1.5 px-3 py-1 hover:bg-stone-50/95 dark:hover:bg-stone-900/95 transition-colors text-left"
          >
            <span className="text-xs text-muted font-medium tracking-wide flex-1">
              {contextLabel}
            </span>
            <svg
              className={`w-3 h-3 text-muted shrink-0 transition-transform ${scenePickerOpen ? "rotate-180" : ""}`}
              viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.5"
            >
              <path d="M1 1l4 4 4-4"/>
            </svg>
          </button>
          {drawerButton}
        </div>
        {scenePickerOpen && (
          <div className="absolute top-full left-0 right-0 max-h-64 overflow-y-auto bg-white dark:bg-stone-900 border-b border-stone-200 dark:border-stone-700 shadow-md">
            {orderedGroups.flatMap(({ act, scenes }) => scenes.map((scene) => ({ act, scene }))).map(({ act, scene }) => {
              const sceneId = scene.id;
              const isActive = sceneId === activeSceneId;
              const isHidden = !isShown(sceneId);
              return (
                <button
                  key={sceneId}
                  disabled={isHidden}
                  onClick={() => { goToScene(sceneId); setScenePickerOpen(false); }}
                  className={`w-full flex items-center gap-3 px-4 py-1.5 text-left text-xs transition-colors ${
                    isHidden ? "text-muted opacity-50 cursor-default"
                    : isActive ? "bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400"
                    : "text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800"
                  }`}
                >
                  <span className="tabular-nums font-mono text-muted shrink-0 w-8">{shortLabel(act, scene)}</span>
                  <span>{sceneTitle(sceneId)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    )}
    <div className="max-w-screen-xl mx-auto flex gap-0">
      {/* Script column */}
      <div
        ref={scriptColRef}
        className={`flex-1 min-w-0 overflow-x-clip ${activeTool === "cut" ? "cursor-crosshair select-text" : ""} ${filterBarHeight}`}
        // A scene that is jumped to stops below the bars
        style={{ "--scene-bar-bottom": sceneBarBottom, "--bars-bottom": `calc(${sceneBarBottom} + ${secondBarHeight})` } as React.CSSProperties}
      >
        <div className="sticky print:static top-(--scene-bar-bottom) z-20 bg-white dark:bg-stone-950">
          {filterLabel && (
            <FilterBar
              label={filterLabel}
              onClear={() => keepPlace(() => setFilter(null))}
              nameOf={nameOf}
              character={filteredCharacter}
            />
          )}
          {isDiff && (
            <DraftPickers
              cuts={project.cuts}
              activeCutId={activeCut.id}
              leftId={leftDiffCut.id}
              rightId={rightDiffCut?.id ?? ""}
              onSetLeft={(id) => keepPlace(() => setDiffLeftId(id))}
              onSetRight={(id) => keepPlace(() => setDiffRightId(id))}
            />
          )}
        </div>

        {/* In-script search bar — fixed so it floats over the content regardless of scroll position */}
        {searchOpen && (
          <FindBar
            placeholder="Find in script…"
            query={searchQuery}
            onQueryChange={handleSearchQueryChange}
            count={searchMatches.length}
            current={clampedMatchIdx}
            onMove={moveMatch}
            onClose={() => setSearchOpen(false)}
            className="fixed top-14 left-0 right-0 z-40"
          >
            {drawerButton}
          </FindBar>
        )}

        {hasNothingToShow && (
          <p className={`px-4 text-sm text-muted text-center ${hasSceneBar ? "pt-24" : "pt-16"}`}>
            {focusedSceneId ? `${filterLabel} has no part in this scene.` : `${filterLabel} has no part in this draft.`}
          </p>
        )}

        {/* Diff mode: true paired-row DiffView */}
        {isDiff ? (
          <DiffView
            play={play}
            orderedGroups={orderedGroups}
            leftCut={leftDiffCut}
            rightCut={rightDiffCut}
            leftViews={views}
            rightViews={rightViews!}
            assignments={assignments}
            actors={actors}
            filteredIds={filteredIds}
            focusedSceneId={focusedSceneId}
          />
        ) : (
          <div className={`px-4 pb-6 ${hasSceneBar ? "pt-12" : "pt-6"}`}>
            {play.preface && viewMode === "standard" && !focusedSceneId && !filteredIds && (
              <PrefaceBlock preface={play.preface} />
            )}
            {orderedGroups.map((group, i) => (
              <ActBlock
                key={`${group.act.id}-${group.scenes[0].id}`}
                act={group.act}
                scenes={group.scenes}
                isContinued={orderedGroups.slice(0, i).some((g) => g.act === group.act)}
                collapsed={collapsedActs.has(group.act.id)}
                onToggleCollapsed={() => toggleAct(group.act.id)}
                collapsedScenes={collapsedScenes}
                onToggleScene={toggleScene}
                lineCounts={lineCounts}
                sceneTimes={stageTime.byScene}
                {...sharedActBlockProps}
              />
            ))}
          </div>
        )}
      </div>

      {/* Counts and On Stage: a column on wide screens, a drawer on smaller ones, none side by side */}
      {!isDiff && (
        <div
          className="no-print hidden lg:block w-72 shrink-0 border-l border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 sticky self-start overflow-y-auto"
          style={{ marginTop: barHeight, top: sceneBarBottom, height: `calc(100vh - ${sceneBarBottom})` }}
        >
          {sidebar}
        </div>
      )}
      {!isDiff && panelOpen && (
        <div
          ref={panelRef}
          tabIndex={-1}
          role="region"
          aria-label="Counts and who is on stage"
          className="lg:hidden no-print fixed bottom-0 inset-x-0 z-40 h-64 bg-white dark:bg-stone-900 border-t border-stone-200 dark:border-stone-800 overflow-y-auto shadow-lg outline-none"
        >
          {sidebar}
        </div>
      )}

      {/* Touch: a selection is cut with this button. It acts on press, before the tap clears the selection. */}
      {hasPendingCut && (
        <button
          onPointerDown={(e) => { e.preventDefault(); cutPending(); }}
          data-below-messages={panelOpen ? undefined : ""}
          className={`no-print fixed ${panelOpen ? "bottom-68 lg:bottom-16" : "bottom-16"} right-4 z-50 px-4 py-3 text-sm font-semibold rounded-full shadow-lg bg-red-700 text-white`}
        >
          ✂ Cut selection
        </button>
      )}

      {removingId && (
        <RemoveCharacterDialog play={play} activeCut={activeCut} characterId={removingId} onClose={() => setRemovingId(null)} />
      )}

      {/* Easter egg animation */}
      <ShakespeareAnimation
        variant="restore"
        visible={easterEggVisible}
        onDismiss={() => setEasterEggVisible(false)}
      />
    </div>
    </>
  );
}
