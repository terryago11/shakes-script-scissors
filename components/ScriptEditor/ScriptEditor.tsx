"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Play, Act, Scene, ScriptUnit, Speech } from "@/types/play";
import type { Cut, Project } from "@/types/project";
import { useProject } from "@/lib/project/ProjectStore";
import { getEffectiveSceneOrder, resolveCharacterName } from "@/lib/project/projectUtils";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { computeStageTime, computeOnStageByScene } from "@/lib/cuts/StageTimeEngine";
import type { LineEditTarget } from "@/lib/cuts/resolveSelection";
import { buildEditIndex, buildSearchIndex, scriptSelector, type SearchEntry } from "@/lib/cuts/scriptIndex";
import { buildSceneView, involves, ORIGINAL_TEXT, type ScriptItem } from "@/lib/cuts/scriptView";
import OnStageSidebar from "./OnStageSidebar";
import ActBlock from "./ActBlock";
import DiffView from "./DiffView";
import { useCutSelection } from "./useCutSelection";
import ShakespeareAnimation from "@/components/EasterEgg/ShakespeareAnimation";
import LineCountPanel from "@/components/LineCounts/LineCountPanel";
import { useSceneJump } from "@/lib/ui/SceneJumpContext";
import { useEditMode } from "@/lib/ui/EditModeContext";
import { useEditNav } from "@/lib/ui/EditNavContext";
import { useViewMode } from "@/lib/ui/ViewModeContext";
import { useMetric } from "@/lib/ui/MetricContext";
import { useSearch } from "@/lib/ui/SearchContext";
import { usePlay } from "@/lib/ui/usePlay";

const DEFAULT_WPM = 135;

const SHORT_LABELS: Partial<Record<string, string>> = { prologue: "pr", epilogue: "ep", induction: "in", chorus: "ch" };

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
  return target instanceof Element && target.closest("input, textarea, select, [contenteditable]") !== null;
}

function scenesOnPage(column: HTMLElement): Element[] {
  return [...column.querySelectorAll("[id^='scene-']")];
}

/** Where the script begins to show, below the page header and the bars under it */
function topOfScript(scenes: Element[]): number {
  return scenes.length > 0 ? parseFloat(getComputedStyle(scenes[0]).scrollMarginTop) : 0;
}

interface Props {
  playId: string;
}

export default function ScriptEditor({ playId }: Props) {
  const { project, activeCut } = useProject();
  const { play, error } = usePlay(playId);
  const { setScenes } = useSceneJump();

  useEffect(() => {
    if (!play) return;
    // Short labels: "1:1", "1:2", "2:1" — special acts/scenes use type abbreviations:
    //   prologue act → "pr", epilogue → "ep", induction → "in"
    //   chorus scene → "ch" (e.g. "3:ch"), scene epilogue/prologue → "ep"/"pr"
    const scenes = play.acts.flatMap((act) => {
      const actLabel = SHORT_LABELS[act.divType ?? "act"] ?? act.number;
      return act.scenes.map((scene) => ({
        id: scene.id,
        // By number: counting would name the scene after a chorus one too high
        label: `${actLabel}:${SHORT_LABELS[scene.sceneType ?? "scene"] ?? (scene.number || 1)}`,
      }));
    });
    setScenes(scenes);
  }, [play, setScenes]);

  if (error) {
    return <div className="flex items-center justify-center py-24 text-red-500">{error}</div>;
  }
  if (!play) {
    return <div className="flex items-center justify-center py-24 text-stone-400">Loading {playId}…</div>;
  }
  if (!project || !activeCut) return null;
  return <LoadedEditor play={play} project={project} activeCut={activeCut} />;
}

function LoadedEditor({ play, project, activeCut }: { play: Play; project: Project; activeCut: Cut }) {
  const { dispatch } = useProject();
  type FilterState = { type: "character"; id: string } | { type: "actor"; id: string } | null;
  const [filter, setFilter] = useState<FilterState>(null);
  const [easterEggVisible, setEasterEggVisible] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [sidebarMode, setSidebarMode] = useState<"info" | "onstage">("info");
  // Side by side pickers: null = active cut (left) / original text (right)
  const [diffLeftId, setDiffLeftId] = useState<string | null>(null);
  const [diffRightId, setDiffRightId] = useState<string | null>(null);
  const { scenes, activeSceneId, setActiveSceneId, jumpToScene, jumpingRef, focusedSceneId, setFocusedSceneId, hiddenSceneIds, setHiddenSceneIds } = useSceneJump();
  const { activeTool, setActiveTool } = useEditMode();
  const { setEdits, currentUnitId, moves } = useEditNav();
  const { viewMode } = useViewMode();
  const { setWpm } = useMetric();
  const { searchOpen, setSearchOpen } = useSearch();
  const scriptColRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMatchIdx, setSearchMatchIdx] = useState(0);
  const [searchHighlight, setSearchHighlight] = useState<string | null>(null);
  const [collapsedActs, setCollapsedActs] = useState<Set<string>>(new Set());
  const [collapsedScenes, setCollapsedScenes] = useState<Set<string>>(new Set());
  // Selector to scroll to once its act and scene have been opened
  const pendingScrollRef = useRef<string | null>(null);
  const [scenePickerOpen, setScenePickerOpen] = useState(false);

  // ── What is on screen ─────────────────────────────────────────────────────
  const isDiff = viewMode === "diff";
  const leftDiffCut = project.cuts.find((c) => c.id === diffLeftId) ?? activeCut;
  const rightDiffCut = project.cuts.find((c) => c.id === diffRightId) ?? null;
  const shownCut = isDiff ? leftDiffCut : activeCut;
  // Side by side can show any cut, but edits always go to the active one
  const canEdit = shownCut.id === activeCut.id;

  const views = useMemo(() => buildViews(play, shownCut), [play, shownCut]);
  const rightViews = useMemo(() => (isDiff ? buildViews(play, rightDiffCut ?? ORIGINAL_TEXT) : null), [play, isDiff, rightDiffCut]);
  const sceneOrder = useMemo(() => getEffectiveSceneOrder(play, shownCut), [play, shownCut]);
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

  // Keep MetricContext WPM in sync with project settings
  useEffect(() => {
    setWpm(settings?.wordsPerMinute ?? DEFAULT_WPM);
  }, [settings?.wordsPerMinute, setWpm]);

  // Clean view hides cut words, so a selection there cannot say what to cut
  useEffect(() => {
    if (viewMode === "clean") setActiveTool("none");
  }, [viewMode, setActiveTool]);

  // Esc leaves edit mode; Ctrl/Cmd+Z undoes; Ctrl/Cmd+Shift+Z or Ctrl+Y redoes. While the user
  // is typing in a field these keys belong to the field.
  useEffect(() => {
    if (activeTool === "none") return;
    function handleKeyDown(e: KeyboardEvent) {
      if (document.querySelector("dialog[open]")) return; // these keys are for the dialog
      if (isTyping(e.target)) return;
      const key = e.key.toLowerCase();
      if (e.key === "Escape") {
        setActiveTool("none");
      } else if ((e.metaKey || e.ctrlKey) && (key === "z" || key === "y")) {
        e.preventDefault();
        dispatch({ type: key === "y" || e.shiftKey ? "REDO" : "UNDO" });
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [activeTool, setActiveTool, dispatch]);

  // Highlight the current search match in the DOM
  useEffect(() => {
    const el = searchHighlight ? scriptColRef.current?.querySelector(searchHighlight) : null;
    el?.setAttribute("data-search-current", "true");
    return () => el?.removeAttribute("data-search-current");
  }, [searchHighlight, collapsedActs, collapsedScenes]);

  // Close scene picker on outside click
  useEffect(() => {
    if (!scenePickerOpen) return;
    function handle(e: MouseEvent) {
      if (!(e.target as Element).closest("[data-scene-picker]")) setScenePickerOpen(false);
    }
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [scenePickerOpen]);

  // Once the act or scene is open, or the scene in focus, scroll to what was looked for in it
  useEffect(() => {
    if (!pendingScrollRef.current) return;
    const el = scriptColRef.current?.querySelector(pendingScrollRef.current);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    pendingScrollRef.current = null;
  }, [collapsedActs, collapsedScenes, focusedSceneId]);

  // Cmd+F / Ctrl+F opens in-script search; Esc closes it
  useEffect(() => {
    function handleSearchKey(e: KeyboardEvent) {
      if (e.key === "f" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === "Escape") setSearchOpen(false);
    }
    document.addEventListener("keydown", handleSearchKey);
    return () => document.removeEventListener("keydown", handleSearchKey);
  }, [setSearchOpen]);

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 0);
    } else {
      setSearchQuery("");
      setSearchMatchIdx(0);
      setSearchHighlight(null);
    }
  }, [searchOpen]);

  // Tell the toolbar which units the active tool has changed
  useEffect(() => {
    const items = canEdit ? sceneOrder.flatMap((sceneId) => views.get(sceneId) ?? []) : [];
    setEdits(activeTool, buildEditIndex(items, activeCut, activeTool));
  }, [views, sceneOrder, canEdit, activeCut, activeTool, setEdits]);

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

  // Scenes where the filtered characters say nothing cannot be jumped to
  useEffect(() => {
    const isSilent = (items: ScriptItem[]) => !items.some((item) => item.type === "speech" && involves(item, filteredCharacterIds));
    setHiddenSceneIds(new Set(filteredCharacterIds.size === 0 ? [] : [...views].filter(([, items]) => isSilent(items)).map(([id]) => id)));
  }, [filteredCharacterIds, views, setHiddenSceneIds]);

  /** The scene name and the On Stage panel go with the scene at the top of the screen. */
  const followScript = useCallback(() => {
    if (jumpingRef.current) return;
    const scenes = scenesOnPage(scriptColRef.current!);
    // A heading just below the bars already names the scene the user is in
    const scene = scenes.find((element) => element.getBoundingClientRect().bottom > topOfScript(scenes) + 80);
    if (scene) setActiveSceneId(scene.id.replace(/^scene-/, ""));
  }, [setActiveSceneId, jumpingRef]);

  useEffect(() => {
    function handleScroll() {
      followScript();
      jumpingRef.current = false;
    }
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [followScript, jumpingRef]);

  // Scenes can come and go without any scrolling
  useEffect(followScript, [followScript, shownCut.id, viewMode, focusedSceneId, filteredCharacterIds, collapsedActs]);

  /** Make a change that adds or hides parts of the script, and keep what the user is reading on the screen. */
  function keepPlace(change: () => void) {
    const column = scriptColRef.current!;
    const top = topOfScript(scenesOnPage(column));
    const below = [...column.querySelectorAll("[id^='scene-'], [data-line-id]")]
      .map((element) => ({ element, top: element.getBoundingClientRect().top }))
      .filter((place) => place.top >= top);
    flushSync(change);
    const next = below.find(({ element }) => element.isConnected);
    if (next) window.scrollBy(0, next.element.getBoundingClientRect().top - Math.min(next.top, window.innerHeight / 3));
  }

  function focusScene(sceneId: string) {
    flushSync(() => setFocusedSceneId(sceneId));
    jumpToScene(sceneId);
  }

  // Side by side is another page, so go to the same scene in it
  const wasDiff = useRef(isDiff);
  useLayoutEffect(() => {
    if (wasDiff.current !== isDiff) jumpToScene(activeSceneId);
    wasDiff.current = isDiff;
  }, [isDiff, activeSceneId, jumpToScene]);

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
    const isShown = (item: ScriptItem) => filteredCharacterIds.size === 0 || involves(item, filteredCharacterIds);
    return sceneOrder.filter((id) => !focusedSceneId || id === focusedSceneId).flatMap((sceneId) => {
      const index = (from: Map<string, ScriptItem[]>, cut: Cut) =>
        buildSearchIndex((from.get(sceneId) ?? []).filter(isShown), cut, viewMode === "clean");
      const left = index(views, shownCut);
      if (!rightViews) return left;
      // Side by side: a line that reads the same on both sides is one match
      const seen = new Set(left.map((e) => e.selector + e.text));
      return [...left, ...index(rightViews, rightDiffCut ?? ORIGINAL_TEXT).filter((e) => !seen.has(e.selector + e.text))];
    });
  }, [searchOpen, views, rightViews, sceneOrder, focusedSceneId, filteredCharacterIds, viewMode, shownCut, rightDiffCut]);

  function findMatches(query: string): SearchEntry[] {
    const wanted = query.trim().toLowerCase();
    return wanted ? searchIndex.filter((e) => e.text.toLowerCase().includes(wanted)) : [];
  }
  const searchMatches = findMatches(searchQuery);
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
    showMatch(findMatches(q)[0]);
  }

  // ── Edits ─────────────────────────────────────────────────────────────────

  /** All units of the scenes these units are in, which editing needs as context */
  function sceneUnitsAround(unitIds: string[]): ScriptUnit[] {
    const sceneIds = new Set(unitIds.map((id) => sceneOfUnit.get(id)));
    return [...views].flatMap(([sceneId, items]) =>
      sceneIds.has(sceneId) ? items.flatMap((item) => (item.type === "divider" ? [] : [item.resolved.unit])) : []
    );
  }

  /** The speech as the play has it, for any part of it on screen */
  function wholeSpeech(unitId: string): Speech | undefined {
    const baseId = unitId.replace(/(?::(?:s2|sn\d+))+$/, "");
    return play.acts.flatMap((a) => a.scenes.flatMap((sc) => sc.units))
      .find((u): u is Speech => u.type === "speech" && u.id === baseId);
  }

  function handleCutUnit(unitId: string) {
    dispatch({ type: "APPLY_CUTS", sceneUnits: sceneUnitsAround([unitId]), unitIds: [unitId], ops: [] });
  }

  function handleRestoreUnits(unitIds: string[]) {
    dispatch({ type: "RESTORE_UNITS", sceneUnits: sceneUnitsAround(unitIds), unitIds });
  }

  function handleRestoreSpeech(unitId: string) {
    dispatch({ type: "RESTORE_SPEECH", sceneUnits: sceneUnitsAround([unitId]), unitId });
  }

  function handleReassign(unitId: string, characterIds: string[] | null) {
    dispatch({ type: "REASSIGN_SPEECH", sceneUnits: sceneUnitsAround([unitId]), unitId, characterIds });
  }

  function handleSplit(unitId: string, atLineIndex: number, atWordOffset?: number) {
    const speech = wholeSpeech(unitId);
    if (speech) dispatch({ type: "SPLIT_SPEECH", speech, unitId, lineIndex: atLineIndex, wordOffset: atWordOffset });
  }

  function handleMerge(unitId: string) {
    const speech = wholeSpeech(unitId);
    if (speech) dispatch({ type: "MERGE_SPEECH", speech, unitId });
  }

  function handleCutSelection(targets: LineEditTarget[]) {
    const unitIds = [...new Set(targets.map((t) => t.unitId))];
    const sceneUnits = sceneUnitsAround(unitIds);
    const isWhole = (unitId: string) => {
      const unit = sceneUnits.find((u) => u.id === unitId);
      return unit?.type === "speech" && unit.lines.every((line) =>
        targets.some((t) => t.unitId === unitId && t.lineId === line.id && t.start === 0 && t.end >= line.text.length)
      );
    };
    const wholeUnits = new Set(unitIds.filter(isWhole));
    // One gesture is one edit, so that one Undo takes it all back
    dispatch({
      type: "APPLY_CUTS",
      sceneUnits,
      unitIds: [...wholeUnits],
      ops: targets.filter((t) => !wholeUnits.has(t.unitId))
        .map(({ unitId, lineId, start, end }) => ({ unitId, op: { type: "cut", lineId, start, end } })),
    });
  }

  const { pending: hasPendingCut, cutPending } = useCutSelection(scriptColRef, activeTool === "cut" && canEdit, handleCutSelection);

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

  function toggleScene(sceneId: string) {
    setCollapsedScenes((prev) => {
      const next = new Set(prev);
      next.has(sceneId) ? next.delete(sceneId) : next.add(sceneId);
      return next;
    });
  }

  function handleFilterCharacter(characterId: string | null) {
    keepPlace(() => setFilter(characterId ? { type: "character", id: characterId } : null));
  }

  function handleFilterActor(actorId: string | null) {
    keepPlace(() => setFilter(actorId ? { type: "actor", id: actorId } : null));
  }

  const filterLabel = filter && (filter.type === "character"
    ? resolveCharacterName(filter.id, activeCut.characterAliases, play.castList)
    : actors.find((a) => a.id === filter.id)?.name) || filter?.id;

  // Neighbouring scenes of one act share a heading. A moved scene can give an act two headings.
  const orderedGroups: Array<{ act: Act; scenes: Scene[] }> = [];
  for (const sceneId of sceneOrder) {
    const scene = sceneById.get(sceneId);
    const act = actOfScene.get(sceneId);
    if (!scene || !act) continue;
    const last = orderedGroups.at(-1);
    if (last?.act === act) last.scenes.push(scene);
    else orderedGroups.push({ act, scenes: [scene] });
  }

  // Characters with an entrance somewhere in this cut (the reassign menu warns about the others)
  const charsWithEntrance = new Set([...views.values()].flat().flatMap((item) =>
    item.type === "stage" && item.resolved.status === "kept" && item.resolved.unit.stageType === "entrance" ? item.resolved.characters : []
  ));

  const sharedActBlockProps = {
    views,
    assignments,
    actors,
    castList: play.castList,
    filteredCharacterIds,
    focusedSceneId,
    onCutUnit: handleCutUnit,
    onRestoreUnits: handleRestoreUnits,
    onRestoreSpeech: handleRestoreSpeech,
    charsWithEntrance,
    onReassign: handleReassign,
    onSplit: handleSplit,
    onMerge: handleMerge,
    onRestoreScene: () => setEasterEggVisible(true),
    activeCut,
  };

  // The bar that is fixed under the page header, if any, covers the top of both columns
  const hasSceneBar = !isDiff && Boolean(focusedSceneId || contextLabel);
  const barHeight = searchOpen ? "3rem" : hasSceneBar ? "1.8rem" : "0rem";
  const hasFilterBar = Boolean(filterLabel) && !isDiff;

  const sidebar = (
    <>
      <div className="flex border-b border-stone-200 dark:border-stone-800 text-xs sticky top-0 bg-white dark:bg-stone-900 z-10">
        {([["info", "Info"], ["onstage", "On Stage"]] as const).map(([mode, label]) => (
          <button
            key={mode}
            className={`flex-1 py-1.5 font-medium transition-colors ${sidebarMode === mode ? "bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300" : "text-stone-500 hover:text-stone-700 dark:hover:text-stone-300"}`}
            onClick={() => setSidebarMode(mode)}
          >{label}</button>
        ))}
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

  return (
    <>
    {/* Focus mode strip — same shape/size as context strip, fixed below navbar */}
    {focusedSceneId && !isDiff && !searchOpen && (
      <div className="no-print fixed top-14 left-0 right-0 z-30">
        <div className="flex items-center bg-amber-50/95 dark:bg-amber-950/95 backdrop-blur-sm border-b border-amber-200 dark:border-amber-900">
          <button
            onClick={() => keepPlace(() => setFocusedSceneId(null))}
            title="Exit focus"
            className="shrink-0 px-3 py-1 text-amber-500 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 hover:bg-amber-100/95 dark:hover:bg-amber-900/95 transition-colors border-r border-amber-200 dark:border-amber-900 text-sm"
          >
            ◉
          </button>
          <span className="flex-1 text-xs text-amber-700 dark:text-amber-400 font-medium tracking-wide px-3 py-1">
            {sceneTitle(focusedSceneId)}
          </span>
        </div>
      </div>
    )}

    {/* Context strip — fixed below navbar, doubles as scene jumper + focus toggle */}
    {contextLabel && !focusedSceneId && !isDiff && !searchOpen && (
      <div data-scene-picker className="no-print fixed top-14 left-0 right-0 z-30">
        <div className="flex items-center bg-white/95 dark:bg-stone-950/95 backdrop-blur-sm border-b border-stone-100 dark:border-stone-800">
          {/* Focus toggle */}
          <button
            onClick={() => activeSceneId && focusScene(activeSceneId)}
            title="Focus on current scene"
            className="shrink-0 px-3 py-1 text-stone-400 dark:text-stone-500 hover:text-stone-600 dark:hover:text-stone-300 hover:bg-stone-50/95 dark:hover:bg-stone-900/95 transition-colors border-r border-stone-100 dark:border-stone-800 text-sm"
          >
            ○
          </button>
          {/* Scene picker trigger */}
          <button
            onClick={() => setScenePickerOpen((o) => !o)}
            className="flex-1 flex items-center gap-1.5 px-3 py-1 hover:bg-stone-50/95 dark:hover:bg-stone-900/95 transition-colors text-left"
          >
            <span className="text-xs text-stone-400 dark:text-stone-500 font-medium tracking-wide flex-1">
              {contextLabel}
            </span>
            <svg
              className={`w-3 h-3 text-stone-400 dark:text-stone-500 shrink-0 transition-transform ${scenePickerOpen ? "rotate-180" : ""}`}
              viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.5"
            >
              <path d="M1 1l4 4 4-4"/>
            </svg>
          </button>
        </div>
        {scenePickerOpen && (
          <div className="absolute top-full left-0 right-0 max-h-64 overflow-y-auto bg-white dark:bg-stone-900 border-b border-stone-200 dark:border-stone-700 shadow-md">
            {scenes.map((scene) => {
              const isActive = scene.id === activeSceneId;
              const isHidden = hiddenSceneIds.has(scene.id);
              return (
                <button
                  key={scene.id}
                  disabled={isHidden}
                  onClick={() => { goToScene(scene.id); setScenePickerOpen(false); }}
                  className={`w-full flex items-center gap-3 px-4 py-1.5 text-left text-xs transition-colors ${
                    isHidden ? "text-stone-300 dark:text-stone-600 cursor-default"
                    : isActive ? "bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400"
                    : "text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800"
                  }`}
                >
                  <span className="tabular-nums font-mono text-stone-400 dark:text-stone-500 shrink-0 w-8">{scene.label}</span>
                  <span>{sceneTitle(scene.id)}</span>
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
        className={`flex-1 min-w-0 overflow-x-clip ${activeTool === "cut" ? "cursor-crosshair select-text" : ""}`}
        // A scene that is jumped to stops below the bars
        style={{ "--bars-bottom": `calc(3.5rem + ${barHeight} + ${hasFilterBar ? "2.7rem" : "0rem"})` } as React.CSSProperties}
      >
        {/* Filter badge — shown when filtering by character/actor */}
        {hasFilterBar && (
          <div className="no-print sticky z-20 bg-white dark:bg-stone-950" style={{ top: `calc(3.5rem + ${barHeight})` }}>
            <div className="px-4 py-2 border-b border-stone-100 dark:border-stone-800 flex items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 px-2 py-1 rounded">
                <span>Showing: <strong>{filterLabel}</strong></span>
                <button onClick={() => keepPlace(() => setFilter(null))} className="text-amber-500 hover:text-amber-700 font-medium ml-1">✕</button>
              </div>
            </div>
          </div>
        )}

        {/* In-script search bar — fixed so it floats over the content regardless of scroll position */}
        {searchOpen && (
          <div className="no-print fixed top-14 left-0 right-0 z-40 bg-white/95 dark:bg-stone-900/95 backdrop-blur-sm border-b border-stone-200 dark:border-stone-800 px-4 py-2 flex items-center gap-2 shadow-sm">
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchQueryChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") moveMatch(e.shiftKey ? -1 : 1);
              }}
              placeholder="Find in script…"
              className="flex-1 min-w-0 text-sm bg-transparent border border-stone-300 dark:border-stone-600 rounded px-2.5 py-1 outline-none focus:border-amber-400 dark:focus:border-amber-500 dark:text-stone-100 placeholder:text-stone-400"
            />
            <span className="text-xs text-stone-500 dark:text-stone-400 shrink-0 tabular-nums min-w-[4rem] text-center">
              {searchQuery.trim() ? (searchMatches.length > 0 ? `${clampedMatchIdx + 1} / ${searchMatches.length}` : "0 results") : ""}
            </span>
            <button
              onClick={() => moveMatch(-1)}
              disabled={searchMatches.length === 0}
              className="p-1 rounded hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-30"
              title="Previous match (Shift+Enter)"
            >
              <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 9l4-4 4 4"/></svg>
            </button>
            <button
              onClick={() => moveMatch(1)}
              disabled={searchMatches.length === 0}
              className="p-1 rounded hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-30"
              title="Next match (Enter)"
            >
              <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7l4 4 4-4"/></svg>
            </button>
            <button
              onClick={() => setSearchOpen(false)}
              className="p-1 rounded hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
              title="Close (Esc)"
            >
              <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4l8 8M12 4l-8 8"/></svg>
            </button>
          </div>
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
            filteredCharacterIds={filteredCharacterIds}
            focusedSceneId={focusedSceneId}
            onRestoreSpeech={canEdit ? handleRestoreSpeech : null}
            onRestoreUnits={canEdit ? handleRestoreUnits : null}
            onCutUnit={canEdit ? handleCutUnit : null}
            cuts={project.cuts}
            activeCutId={activeCut.id}
            onSetDiffLeft={setDiffLeftId}
            onSetDiffRight={setDiffRightId}
          />
        ) : (
          <div className={`px-4 pb-6 ${hasSceneBar ? "pt-12" : "pt-6"}`}>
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
          style={{ marginTop: barHeight, top: `calc(3.5rem + ${barHeight})`, height: `calc(100vh - 3.5rem - ${barHeight})` }}
        >
          {sidebar}
        </div>
      )}
      {!isDiff && panelOpen && (
        <div className="lg:hidden no-print fixed bottom-0 inset-x-0 z-40 h-64 bg-white dark:bg-stone-900 border-t border-stone-200 dark:border-stone-800 overflow-y-auto shadow-lg">
          {sidebar}
        </div>
      )}

      {/* Touch: a selection is cut with this button. It acts on press, before the tap clears the selection. */}
      {hasPendingCut && (
        <button
          onPointerDown={(e) => { e.preventDefault(); cutPending(); }}
          className={`no-print fixed ${panelOpen ? "bottom-68 lg:bottom-16" : "bottom-16"} right-4 z-50 px-4 py-3 text-sm font-semibold rounded-full shadow-lg bg-red-700 text-white`}
        >
          ✂ Cut selection
        </button>
      )}

      {/* Drawer toggle — all screen sizes below lg: */}
      {!isDiff && (
        <button
          className={`no-print lg:hidden fixed ${panelOpen ? "bottom-68" : "bottom-16"} left-4 z-50 px-3 py-2 text-sm font-medium rounded-full shadow-md bg-amber-100 dark:bg-amber-900/50 border border-amber-200 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-900/70 transition-colors`}
          onClick={() => setPanelOpen((o) => !o)}
          aria-label={panelOpen ? "Close line counts" : "Show line counts"}
        >
          {panelOpen ? "✕ Close" : sidebarMode === "onstage" ? "≡ On Stage" : "≡ Info"}
        </button>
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
