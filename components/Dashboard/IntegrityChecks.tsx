"use client";

import { useEffect, useRef, useState } from "react";

import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import type { MissingDirections as Missing, StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import { characterIdToName } from "@/lib/folger/TeiParser";
import { scanProps } from "@/lib/cuts/PropsEngine";
import type { PropReference } from "@/lib/cuts/PropsEngine";
import { characterActivity, type CharacterActivity, type DirectionMention } from "@/lib/cuts/characterActivity";
import { nameReferences, type DirectionPlace } from "@/lib/cuts/nameReferences";
import { countOf } from "@/lib/ui/textUtils";
import MissingDirections, { countMissing } from "@/components/MissingDirections";

interface SimpleCharDetail {
  characterId: string;
  charName: string;
  lineCount?: number;
}

function RemnantSdList({ remnantSds }: { remnantSds: DirectionMention[] }) {
  return (
    <>
      {remnantSds.map(({ text, actTitle, sceneTitle }, i) => (
        <div key={i} className="space-y-0.5">
          <div className="flex gap-1.5 text-amber-700 dark:text-amber-300">
            <span className="text-amber-700 dark:text-amber-400 shrink-0">{actTitle}</span>
            <span className="text-amber-700 dark:text-amber-400">›</span>
            <span>{sceneTitle}</span>
          </div>
          <div className="text-amber-700 dark:text-amber-400 italic pl-2 truncate" title={text}>
            &ldquo;{text}&rdquo;
          </div>
        </div>
      ))}
    </>
  );
}

function NearCutSection({
  title,
  description,
  chars,
  showLineCount,
}: {
  title: string;
  description: string;
  chars: SimpleCharDetail[];
  showLineCount?: boolean;
}) {
  if (chars.length === 0) return null;
  return (
    <div className="min-w-0">
      <h2 className="text-sm font-semibold text-muted uppercase tracking-wider mb-1">
        {title}
      </h2>
      <p className="text-xs text-muted mb-3">{description}</p>
      <div className="space-y-1.5">
        {chars.map(({ characterId, charName, lineCount }) => (
          <div
            key={characterId}
            className="flex items-center gap-2 px-3 py-2 rounded border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900/50 text-xs"
          >
            <span className="text-amber-700 dark:text-amber-400 shrink-0">⚠</span>
            <span className="flex-1 min-w-0 truncate text-stone-600 dark:text-stone-300">{charName}</span>
            {showLineCount && lineCount != null && (
              <span className="text-muted shrink-0 tabular-nums">
                {countOf(lineCount, "line")}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function EntranceExitSection({
  missingDirections,
  presenceOnlyChars,
  fewLinesChars,
  play,
  characterAliases,
}: {
  missingDirections: Map<string, Missing>;
  presenceOnlyChars: SimpleCharDetail[];
  fewLinesChars: SimpleCharDetail[];
  play: Play;
  characterAliases?: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const missingCount = countMissing(missingDirections);
  const issueCount = missingCount + presenceOnlyChars.length + fewLinesChars.length;
  const hasIssues = issueCount > 0;

  return (
    <div>
      <button
        onClick={() => setOpen((o) => !o)}
        className="text-sm font-semibold text-muted flex items-center gap-1.5 hover:text-stone-800 dark:hover:text-stone-200 transition-colors"
      >
        <span>{open ? "▼" : "▶"}</span>
        <span>Entrance/Exit Checks</span>
        {hasIssues ? (
          <span className="font-normal text-amber-700 dark:text-amber-400">
            ({issueCount} issue{issueCount !== 1 ? "s" : ""})
          </span>
        ) : (
          <span className="font-normal text-green-700 dark:text-green-400 text-xs ml-1">✓</span>
        )}
      </button>
      {open && (
        <div className="mt-3">
          {hasIssues ? (
            <div className="space-y-6">
              {missingCount > 0 && (
                <div>
                  <h2 className="text-sm font-semibold text-muted uppercase tracking-wider mb-1">
                    Missing Entrances and Exits
                  </h2>
                  <MissingDirections play={play} missing={missingDirections} characterAliases={characterAliases} />
                </div>
              )}
              {(presenceOnlyChars.length > 0 || fewLinesChars.length > 0) && (
                <div className="grid grid-cols-2 gap-8">
                  <NearCutSection
                    title="Presence-only"
                    description="These characters appear in kept stage directions but have no kept speeches. They appear on stage but never speak."
                    chars={presenceOnlyChars}
                  />
                  <NearCutSection
                    title="Nearly cut"
                    description="These characters have fewer than 10 kept lines. Consider cutting completely."
                    chars={fewLinesChars}
                    showLineCount
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 py-2 text-sm text-muted">
              <span className="text-green-700 dark:text-green-400">✓</span>
              No entrance/exit integrity issues found in this draft.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function getContext(text: string, keyword: string): { prefix: string; match: string; suffix: string } | null {
  const pattern = new RegExp(`\\b${keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?\\b`, "i");
  const m = pattern.exec(text);
  if (!m) return null;
  const prefix = text.slice(0, m.index).trim().split(/\s+/).filter(Boolean).slice(-5).join(" ");
  const suffix = text.slice(m.index + m[0].length).trim().split(/\s+/).filter(Boolean).slice(0, 5).join(" ");
  return { prefix, match: m[0], suffix };
}

function PropContextBadge({
  label,
  text,
  keyword,
  characterName,
  className,
}: {
  label: string;
  text: string;
  keyword: string;
  characterName?: string;
  className: string;
}) {
  const [show, setShow] = useState(false);
  const ctx = getContext(text, keyword);
  return (
    <span
      className="relative"
      onMouseEnter={() => setShow(true)}
      onMouseLeave={() => setShow(false)}
    >
      <span className={className}>{label}</span>
      {show && ctx && (
        <div className="absolute z-50 bottom-full left-0 mb-1.5 max-w-xs bg-stone-900 dark:bg-stone-950 text-white text-xs rounded px-2.5 py-1.5 shadow-lg pointer-events-none whitespace-normal border border-stone-700">
          {characterName && (
            <div className="text-stone-400 mb-0.5 font-medium text-[10px] uppercase tracking-wide">
              {characterName}
            </div>
          )}
          <span className="text-stone-300">{ctx.prefix ? `…${ctx.prefix} ` : ""}</span>
          <strong className="text-white">{ctx.match}</strong>
          <span className="text-stone-300">{ctx.suffix ? ` ${ctx.suffix}…` : ""}</span>
        </div>
      )}
    </span>
  );
}

function PropsSection({ refs }: { refs: PropReference[] }) {
  // Group by prop keyword
  const byProp = new Map<string, PropReference[]>();
  for (const r of refs) {
    const arr = byProp.get(r.prop) ?? [];
    arr.push(r);
    byProp.set(r.prop, arr);
  }
  const sorted = [...byProp.entries()].sort(([a], [b]) => a.localeCompare(b));

  const sdCount = refs.filter((r) => r.source === "sd").length;
  const highCount = refs.filter((r) => r.confidence === "high").length;
  const lowCount = refs.filter((r) => r.confidence === "low").length;

  return (
    <div>
      {/* Methodology explainer */}
      <div className="mb-5 p-3 rounded-md bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 text-xs text-muted space-y-1.5">
        <p>
          <span className="font-semibold text-stone-600 dark:text-stone-300">How props are detected</span>
          {" "}· This is an algorithmic suggestion — treat it as a starting point, not an authoritative list.
        </p>
        <p>
          Stage direction references are explicit (the word appears verbatim in an SD).
          Dialogue references are heuristic: a prop keyword was found in speech text alongside a physical-use signal.
          Large set pieces (bed, table, throne, coffin) are excluded from dialogue detection.
        </p>
        {/* Legend */}
        <div className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-sm bg-stone-200 dark:bg-stone-700 border border-stone-300 dark:border-stone-600" />
            stage direction
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-sm bg-amber-100 dark:bg-amber-900 border border-amber-300 dark:border-amber-700" />
            dialogue — action verb detected (high confidence)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-sm bg-amber-50 dark:bg-amber-950/50 border border-dashed border-amber-300 dark:border-amber-700" />
            dialogue — demonstrative context only (lower confidence)
          </span>
        </div>
      </div>

      {/* Summary line */}
      <div className="mb-4 text-xs text-muted">
        {sorted.length} prop type{sorted.length !== 1 ? "s" : ""}
        {" · "}{sdCount} in stage direction{sdCount !== 1 ? "s" : ""}
        {" · "}{highCount + lowCount} in dialogue
        {highCount + lowCount > 0 && (
          <span className="text-muted">
            {" "}({highCount} high confidence, {lowCount} lower)
          </span>
        )}
      </div>

      {sorted.length === 0 ? (
        <p className="text-xs text-muted italic">No prop references found in stage directions or dialogue.</p>
      ) : (
        <div className="space-y-3">
          {sorted.map(([prop, propRefs]) => {
            const sdRefs = propRefs.filter((r) => r.source === "sd");
            const highRefs = propRefs.filter((r) => r.confidence === "high");
            const lowRefs = propRefs.filter((r) => r.confidence === "low");
            return (
              <div key={prop} className="text-xs">
                <span className="font-semibold text-stone-600 dark:text-stone-300 capitalize">{prop}</span>
                <span className="text-muted ml-1.5">— {propRefs.length} ref{propRefs.length !== 1 ? "s" : ""}</span>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {sdRefs.map((r) => (
                    <PropContextBadge
                      key={r.sdId}
                      label={`Act ${r.actNum}.${r.sceneNum} ~l.${r.approxLine}`}
                      text={r.sdText}
                      keyword={prop}
                      className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-muted border border-stone-200 dark:border-stone-700 cursor-default"
                    />
                  ))}
                  {highRefs.map((r, i) => (
                    <PropContextBadge
                      key={`${r.lineId}-${i}`}
                      label={`Act ${r.actNum}.${r.sceneNum} ~l.${r.approxLine}`}
                      text={r.lineText ?? ""}
                      keyword={prop}
                      characterName={r.characterName}
                      className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800 cursor-default"
                    />
                  ))}
                  {lowRefs.map((r, i) => (
                    <PropContextBadge
                      key={`${r.lineId}-${i}`}
                      label={`Act ${r.actNum}.${r.sceneNum} ~l.${r.approxLine}`}
                      text={r.lineText ?? ""}
                      keyword={prop}
                      characterName={r.characterName}
                      className="px-1.5 py-0.5 rounded bg-amber-50/50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border border-dashed border-amber-200 dark:border-amber-800/70 cursor-default"
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function PropsTab({ play, activeCut }: { play: Play; activeCut: Cut }) {
  return <PropsSection refs={scanProps(play, activeCut)} />;
}

function NameDiagnosticsTable({
  play,
  characterAliases,
}: {
  play: Play;
  characterAliases?: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);

  // Single walk: collect speaker tags and per-SD entries (with location) per character
  const speakerTagsMap = new Map<string, Set<string>>();
  const sdEntriesMap = new Map<string, DirectionPlace[]>();
  for (const act of play.acts) {
    for (const scene of act.scenes) {
      let approxLine = 0;
      for (const unit of scene.units) {
        if (unit.type === "speech") {
          if (!speakerTagsMap.has(unit.characterId)) speakerTagsMap.set(unit.characterId, new Set());
          if (unit.speakerTag) speakerTagsMap.get(unit.characterId)!.add(unit.speakerTag);
          approxLine += unit.lineCount;
        } else {
          const entry: DirectionPlace = {
            text: unit.text.trim(),
            named: unit.characters.length,
            actTitle: act.title,
            sceneTitle: scene.title,
            approxLine,
          };
          for (const cid of unit.characters) {
            if (!sdEntriesMap.has(cid)) sdEntriesMap.set(cid, []);
            sdEntriesMap.get(cid)!.push(entry);
          }
        }
      }
    }
  }

  // Cast list order first, then any SD-only characters alphabetically
  const castIds = play.castList.map((c) => c.id);
  const sdOnly = [...sdEntriesMap.keys()].filter((id) => !castIds.includes(id)).sort();
  const allIds = [...castIds, ...sdOnly];

  const rows = allIds.map((id) => {
    const castName = play.castList.find((c) => c.id === id)?.name ?? null;
    const idNorm = characterIdToName(id, play.castList);
    const resolved = resolveCharacterName(id, characterAliases, play.castList);
    const sdEntries = sdEntriesMap.get(id);
    return {
      id,
      castName,
      idNorm,
      resolved,
      speakerTags: speakerTagsMap.has(id) ? [...speakerTagsMap.get(id)!].join(", ") : null,
      sdRefs: sdEntries && sdEntries.length > 0
        ? nameReferences(id, castName, idNorm, speakerTagsMap.get(id), sdEntries)
        : null,
      hasAlias: resolved !== (castName ?? idNorm),
    };
  });

  return (
    <div className="mt-6 border-t border-stone-200 dark:border-stone-700 pt-4">
      <button
        onClick={() => setOpen((o) => !o)}
        className="text-sm font-semibold text-muted flex items-center gap-1.5 hover:text-stone-800 dark:hover:text-stone-200 transition-colors"
      >
        <span>{open ? "▼" : "▶"}</span>
        <span>Name Diagnostics</span>
        <span className="font-normal text-muted">({rows.length} characters)</span>
      </button>
      {open && (
        <div className="mt-3 overflow-x-auto">
          <p className="mb-2 text-xs text-muted">
            Rows highlighted <span className="bg-sky-100 dark:bg-sky-950/50 px-1 rounded text-sky-700 dark:text-sky-300">blue</span> have another name in this draft.
          </p>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="text-left text-muted border-b border-stone-200 dark:border-stone-700">
                <th className="pb-1 pr-4 font-medium">Character ID</th>
                <th className="pb-1 pr-4 font-medium">Folger Cast List</th>
                <th className="pb-1 pr-4 font-medium">Folger Speaker Name</th>
                <th className="pb-1 pr-4 font-medium">ID-Normalized</th>
                <th className="pb-1 pr-4 font-medium">SD References</th>
                <th className="pb-1 font-medium">Resolved</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr
                  key={r.id}
                  className={r.hasAlias ? "bg-sky-50 dark:bg-sky-950/30" : i % 2 === 1 ? "bg-stone-50 dark:bg-stone-900/50" : ""}
                >
                  <td className="py-0.5 pr-4 font-mono text-muted">{r.id}</td>
                  <td className="py-0.5 pr-4">{r.castName ?? <span className="text-stone-300 dark:text-stone-600">—</span>}</td>
                  <td className="py-0.5 pr-4 text-muted">
                    {r.speakerTags ?? <span className="text-stone-300">—</span>}
                  </td>
                  <td className="py-0.5 pr-4 text-muted">
                    {r.castName ? <span className="text-stone-300 dark:text-stone-600">—</span> : r.idNorm}
                  </td>
                  <td className="py-0.5 pr-4 text-muted">
                    {r.sdRefs && r.sdRefs.length > 0 ? (
                      <span>
                        {r.sdRefs.map(({ token, locations }, idx) => (
                          <span key={token} className="relative group/tok inline-block">
                            {idx > 0 && <span className="mr-0.5">, </span>}
                            <span className="underline decoration-dotted cursor-help">{token}</span>
                            <span className="absolute bottom-full left-0 mb-1 hidden group-hover/tok:flex flex-col bg-stone-800 text-white text-[10px] leading-snug rounded px-2 py-1.5 whitespace-nowrap z-50 shadow-lg pointer-events-none min-w-max">
                              {locations.map((l, i) => (
                                <span key={i}>
                                  {l.actTitle}, {l.sceneTitle}{l.approxLine > 0 ? ` ~l.${l.approxLine}` : ""}
                                </span>
                              ))}
                            </span>
                          </span>
                        ))}
                      </span>
                    ) : (
                      <span className="text-stone-300 dark:text-stone-600">—</span>
                    )}
                  </td>
                  <td className="py-0.5 font-medium dark:text-stone-200">{r.resolved}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

interface FullyRemovedChar {
  charId: string;
  charName: string;
  remnantSds: DirectionMention[];
}

interface MarkedChar {
  charId: string;
  charName: string;
  speechesRemaining: number;
  remnantSds: DirectionMention[];
}

function RemovedFlaggedSection({
  fullyRemovedChars,
  markedChars,
  openCharacter,
  onToggleMarked,
}: {
  fullyRemovedChars: FullyRemovedChar[];
  markedChars: MarkedChar[];
  openCharacter?: string;
  onToggleMarked?: (charId: string) => void;
}) {
  const [open, setOpen] = useState(openCharacter !== undefined);
  const [expandedChars, setExpandedChars] = useState(new Set(openCharacter === undefined ? [] : [openCharacter]));
  const openedCard = useRef<HTMLDivElement>(null);
  // In braces, so that nothing is returned: scrollIntoView() gives a promise in newer browsers, and React would call it
  useEffect(() => { openedCard.current?.scrollIntoView(); }, []);

  function toggleChar(charId: string) {
    setExpandedChars((prev) => {
      const next = new Set(prev);
      if (next.has(charId)) next.delete(charId); else next.add(charId);
      return next;
    });
  }

  const markedSet = new Set(markedChars.map((c) => c.charId));
  const fullyRemovedIds = new Set(fullyRemovedChars.map((c) => c.charId));

  // Combine: marked chars first, then auto-detected fully cut (not already in marked list)
  const autoDetectedChars = fullyRemovedChars.filter((c) => !markedSet.has(c.charId));
  const totalCount = markedChars.length + autoDetectedChars.length;
  const hasRemnants = [...markedChars, ...autoDetectedChars].some((c) => c.remnantSds.length > 0);

  return (
    <div className="mt-6 border-t border-stone-200 dark:border-stone-700 pt-4">
      <button
        onClick={() => setOpen((o) => !o)}
        className="text-sm font-semibold text-muted flex items-center gap-1.5 hover:text-stone-800 dark:hover:text-stone-200 transition-colors"
      >
        <span>{open ? "▼" : "▶"}</span>
        <span>Removed / Flagged Characters</span>
        {totalCount === 0 ? (
          <span className="font-normal text-green-700 dark:text-green-400 text-xs ml-1">✓</span>
        ) : hasRemnants ? (
          <span className="font-normal text-amber-700 dark:text-amber-400">
            ({totalCount} character{totalCount !== 1 ? "s" : ""}, some with SD remnants)
          </span>
        ) : (
          <span className="font-normal text-muted">
            ({totalCount} character{totalCount !== 1 ? "s" : ""})
          </span>
        )}
      </button>
      {open && (
        <div className="mt-3">
          {totalCount === 0 ? (
            <div className="flex items-center gap-2 py-1 text-sm text-muted">
              <span className="text-green-700 dark:text-green-400">✓</span>
              No removed or flagged characters in this draft.
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-muted mb-3">
                Characters marked for removal or fully cut. Check for remaining SD mentions that may need attention.
              </p>

              {/* Marked characters */}
              {markedChars.map(({ charId, charName, speechesRemaining, remnantSds }) => {
                const isExpanded = expandedChars.has(charId);
                // The same rule as on the character's card: nothing to say, no entrance and no exit
                const isFullyCut = fullyRemovedIds.has(charId);
                const statusPill = isFullyCut
                  ? "⚑ Marked · ✓ Fully cut"
                  : "⚑ Marked";
                const hasRemnantSds = remnantSds.length > 0;
                return (
                  <div
                    key={charId}
                    ref={charId === openCharacter ? openedCard : undefined}
                    className="scroll-mt-20 rounded border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-xs overflow-hidden"
                  >
                    <div className="flex items-center gap-2 px-3 py-2 text-amber-800 dark:text-amber-200 font-medium">
                      <span className="text-amber-700 dark:text-amber-400 shrink-0">⚑</span>
                      <span className="flex-1 min-w-0 truncate">{charName}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-normal shrink-0 ${
                        isFullyCut
                          ? "bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400"
                          : "bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400"
                      }`}>
                        {statusPill}
                      </span>
                      {onToggleMarked && (
                        <button
                          onClick={() => onToggleMarked(charId)}
                          className="text-muted hover:text-stone-800 dark:hover:text-stone-200 text-[10px] shrink-0 ml-1"
                          title="Unmark for removal"
                        >
                          × Unmark
                        </button>
                      )}
                      {hasRemnantSds && (
                        <button
                          onClick={() => toggleChar(charId)}
                          className="text-amber-700 dark:text-amber-400 shrink-0 ml-1"
                        >
                          {isExpanded ? "▲" : "▼"}
                        </button>
                      )}
                    </div>
                    {(!isFullyCut || speechesRemaining > 0 || hasRemnantSds) && (
                      <div className="border-t border-amber-200 dark:border-amber-800 px-3 py-2 space-y-1">
                        <div className={`flex items-center gap-1.5 ${speechesRemaining === 0 ? "text-green-700 dark:text-green-400" : "text-amber-700 dark:text-amber-400"}`}>
                          <span>{speechesRemaining === 0 ? "✓" : "○"}</span>
                          <span>{speechesRemaining} speech{speechesRemaining !== 1 ? "es" : ""} remaining</span>
                        </div>
                        <div className={`flex items-center gap-1.5 ${remnantSds.length === 0 ? "text-green-700 dark:text-green-400" : "text-amber-700 dark:text-amber-400"}`}>
                          <span>{remnantSds.length === 0 ? "✓" : "○"}</span>
                          <span>{countOf(remnantSds.length, "stage direction")} remaining</span>
                        </div>
                      </div>
                    )}
                    {isExpanded && hasRemnantSds && (
                      <div className="border-t border-amber-200 dark:border-amber-800 px-3 py-2 space-y-1.5">
                        <div className="text-amber-700 dark:text-amber-400 font-medium mb-1">
                          Still mentioned in stage directions
                        </div>
                        <RemnantSdList remnantSds={remnantSds} />
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Auto-detected fully cut (not marked) */}
              {autoDetectedChars.map(({ charId, charName, remnantSds }) => {
                const hasRemnantSds = remnantSds.length > 0;
                const isExpanded = expandedChars.has(charId);
                if (!hasRemnantSds) {
                  return (
                    <div key={charId} className="flex items-center gap-2 px-3 py-2 rounded border border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/50 text-xs">
                      <span className="text-green-700 dark:text-green-400 shrink-0">✓</span>
                      <span className="text-stone-600 dark:text-stone-300">{charName}</span>
                      <span className="text-muted ml-1">Auto-detected · Cleanly removed</span>
                    </div>
                  );
                }
                return (
                  <div
                    key={charId}
                    ref={charId === openCharacter ? openedCard : undefined}
                    className="scroll-mt-20 rounded border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-xs overflow-hidden"
                  >
                    <button
                      onClick={() => toggleChar(charId)}
                      className="w-full flex items-center gap-2 px-3 py-2 text-left text-amber-800 dark:text-amber-200 font-medium hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
                    >
                      <span className="text-amber-700 dark:text-amber-400 shrink-0">⚠</span>
                      <span className="flex-1 min-w-0 truncate">{charName}</span>
                      <span className="text-muted font-normal text-[10px]">Auto-detected</span>
                      <span className="text-amber-700 dark:text-amber-400 shrink-0 font-normal">
                        {remnantSds.length} SD{remnantSds.length !== 1 ? "s" : ""}
                      </span>
                      <span className="text-amber-700 dark:text-amber-400 shrink-0 ml-1">{isExpanded ? "▲" : "▼"}</span>
                    </button>
                    {isExpanded && (
                      <div className="border-t border-amber-200 dark:border-amber-800 px-3 py-2 space-y-1.5">
                        <div className="text-amber-700 dark:text-amber-400 font-medium mb-1">
                          Still mentioned in stage directions
                        </div>
                        <RemnantSdList remnantSds={remnantSds} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface Props {
  play: Play;
  activeCut: Cut;
  stageTime: StageTimeResult;
  /** Scene ID → characters who speak there with no stage time */
  missingDirections: Map<string, Missing>;
  /** Characters with nothing left to do in the cut */
  fullyCut: Set<string>;
  characterAliases?: Record<string, string>;
  /** Shown open when the page is reached by a link about this character */
  openCharacter?: string;
  onToggleMarkedForRemoval?: (characterId: string) => void;
}

export default function IntegrityChecks({ play, activeCut, stageTime, missingDirections, fullyCut, characterAliases, openCharacter, onToggleMarkedForRemoval }: Props) {
  const activity = characterActivity(play, activeCut);
  const nameOf = (charId: string) => resolveCharacterName(charId, characterAliases, play.castList);

  const presenceOnlyChars: SimpleCharDetail[] = stageTime.warnings
    .filter((w) => w.type === "entrance-only")
    .map((w) => ({
      characterId: w.characterId,
      charName: nameOf(w.characterId),
    }));

  const fewLinesChars: SimpleCharDetail[] = stageTime.warnings
    .filter((w) => w.type === "few-lines")
    .map((w) => ({
      characterId: w.characterId,
      charName: nameOf(w.characterId),
      lineCount: w.lineCount,
    }));

  const fullyRemovedChars: FullyRemovedChar[] = [...activity]
    .filter(([charId, a]) => a.speaksInOriginal && fullyCut.has(charId))
    .map(([charId, a]) => ({ charId, charName: nameOf(charId), remnantSds: a.directions }))
    .sort((a, b) => a.charName.localeCompare(b.charName));

  const markedChars: MarkedChar[] = (activeCut.markedForRemoval ?? []).map((charId) => ({
    charId,
    charName: nameOf(charId),
    speechesRemaining: activity.get(charId)?.speeches ?? 0,
    remnantSds: activity.get(charId)?.directions ?? [],
  }));

  return (
    <div>
      <EntranceExitSection
        missingDirections={missingDirections}
        presenceOnlyChars={presenceOnlyChars}
        fewLinesChars={fewLinesChars}
        play={play}
        characterAliases={characterAliases}
      />
      <RemovedFlaggedSection
        fullyRemovedChars={fullyRemovedChars}
        markedChars={markedChars}
        openCharacter={openCharacter}
        onToggleMarked={onToggleMarkedForRemoval}
      />
      <NameDiagnosticsTable play={play} characterAliases={characterAliases} />
    </div>
  );
}
