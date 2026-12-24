"use client";

import { useCallback, useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import type { Play } from "@/types/play";
import type { Actor, ActorAssignment, Cut } from "@/types/project";
import { buildCueScript } from "@/lib/cuts/CueScriptBuilder";
import { cueTexts } from "@/lib/cuts/cueLines";
import { findInScript } from "@/lib/cuts/scriptIndex";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import { exportLineBuddy, LINE_BUDDY_SUFFIX } from "@/lib/cuts/LineBuddyExporter";
import { sanitizeName } from "@/lib/export/fileNames";
import { downloadExport, saveFile } from "@/lib/ui/download";
import FindBar, { useFindKeys } from "@/components/FindBar";
import CueScriptDocument from "./CueScriptDocument";

interface Props {
  projectId: string;
  play: Play;
  cut: Cut;
  actors: Actor[];
  assignments: ActorAssignment[];
}

export default function ExportMenu({ projectId, play, cut, actors, assignments }: Props) {
  const [selectedActorId, setSelectedActorId] = useState<string>(actors[0]?.id || "");
  const [downloading, setDownloading] = useState<"cue-scripts-zip" | "line-buddy-zip" | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  // Which match Find shows. A new object for every step, so that Enter also goes back to the only match
  const [found, setFound] = useState({ index: 0 });
  const page = useRef<HTMLDivElement>(null);

  const selectedActor = actors.find((a) => a.id === selectedActorId) || null;

  const actorCharacterNames = assignments
    .filter((a) => a.actorId === selectedActorId)
    .map((a) => resolveCharacterName(a.characterId, cut.characterAliases, play.castList));

  const cueScript = useMemo(
    () => selectedActor ? buildCueScript(play, cut, selectedActor, assignments, cut.characterAliases) : null,
    [play, cut, selectedActor, assignments]
  );

  const texts = useMemo(() => cueTexts(cueScript?.entries ?? []), [cueScript]);
  const matches = useMemo(() => findInScript(texts, searchQuery), [texts, searchQuery]);
  const current = matches.length > 0 ? found.index % matches.length : 0;

  const openFind = useCallback((open: boolean) => {
    setSearchOpen(open);
    if (!open) setSearchQuery("");
  }, []);
  useFindKeys(openFind);

  useEffect(() => {
    page.current?.querySelector("[data-find-current]")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [found]);

  function handlePrint() {
    window.print();
  }

  function handleLineBuddySingle() {
    if (!selectedActor || !cueScript) return;
    const blob = new Blob([exportLineBuddy(cueScript)], { type: "text/html" });
    saveFile(blob, sanitizeName(selectedActor.name) + LINE_BUDDY_SUFFIX);
  }

  async function handleDownloadAll(route: "cue-scripts-zip" | "line-buddy-zip") {
    setExportMessage(null);
    setDownloading(route);
    try {
      setExportMessage(await downloadExport(route, { playId: play.id, cut, actors, assignments }));
    } catch (e) {
      setExportMessage(`Nothing was downloaded. ${(e as Error).message}`);
    } finally {
      setDownloading(null);
    }
  }

  if (actors.length === 0) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-12 text-stone-400 text-sm">
        No actors assigned yet.{" "}
        <Link href={`/projects/${projectId}/casting`} className="text-amber-600 underline">
          Go to Casting to add actors.
        </Link>
      </div>
    );
  }

  return (
    <div ref={page} className="max-w-4xl mx-auto">
      {/* Controls — hidden when printing */}
      <div className="no-print px-6 py-4 border-b border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900">
        {/* Single control row: actor selector + per-actor actions + search + batch */}
        <div className="flex items-center gap-2 flex-wrap">
          <label htmlFor="cue-script-actor" className="text-sm font-medium text-stone-700 dark:text-stone-200 shrink-0">
            Actor Cue Script
          </label>
          <select
            id="cue-script-actor"
            value={selectedActorId}
            onChange={(e) => { setSelectedActorId(e.target.value); setFound({ index: 0 }); }}
            className="border border-stone-300 dark:border-stone-600 rounded px-3 py-1.5 text-sm bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 focus:outline-none focus:ring-2 focus:ring-amber-400"
          >
            {actors.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          {/* Per-actor: Print and Line Buddy */}
          <button
            onClick={handlePrint}
            className="no-print px-3 py-1.5 text-sm rounded border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-700"
          >
            Print / Save PDF
          </button>
          <button
            onClick={handleLineBuddySingle}
            disabled={!selectedActor}
            className="px-3 py-1.5 text-sm rounded border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Export Line Buddy
          </button>

          {/* Search toggle */}
          <button
            onClick={() => openFind(!searchOpen)}
            title="Find in cue script (Cmd+F / Ctrl+F)"
            className={`p-1.5 rounded border transition-colors ${
              searchOpen
                ? "bg-amber-100 border-amber-300 text-amber-700 dark:bg-amber-900/40 dark:border-amber-800 dark:text-amber-400"
                : "border-stone-200 dark:border-stone-700 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 hover:border-stone-300 dark:hover:border-stone-600"
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8"/>
              <line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
          </button>

          {/* Batch downloads — separated visually */}
          <div className="flex items-center gap-2 ml-auto border-l border-stone-200 dark:border-stone-700 pl-3">
            <button
              onClick={() => handleDownloadAll("cue-scripts-zip")}
              disabled={downloading !== null}
              className="px-3 py-1.5 text-xs rounded border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-700 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              {downloading === "cue-scripts-zip" ? "Generating…" : "Download All as ZIP"}
            </button>
            <button
              onClick={() => handleDownloadAll("line-buddy-zip")}
              disabled={downloading !== null}
              className="px-3 py-1.5 text-xs rounded border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-700 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              {downloading === "line-buddy-zip" ? "Generating…" : "All Line Buddies (ZIP)"}
            </button>
          </div>
        </div>

        {exportMessage && (
          <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">{exportMessage}</p>
        )}
      </div>

      {searchOpen && (
        <FindBar
          placeholder="Find in cue script…"
          query={searchQuery}
          onQueryChange={(query) => { setSearchQuery(query); setFound({ index: 0 }); }}
          count={matches.length}
          current={current}
          onMove={(by) => setFound({ index: current + by + matches.length })}
          onClose={() => openFind(false)}
          className="sticky top-14 z-30"
        />
      )}

      {/* Cue script preview */}
      {cueScript ? (
        <CueScriptDocument cueScript={cueScript} characterNames={actorCharacterNames} find={{ query: searchQuery, currentId: matches[current]?.id }} />
      ) : (
        <div className="text-stone-400 dark:text-stone-400 text-sm p-6">Select an actor above.</div>
      )}
    </div>
  );
}
