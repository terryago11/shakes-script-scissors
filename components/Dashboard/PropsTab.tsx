import { useState } from "react";
import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import { scanProps, type PropReference } from "@/lib/cuts/PropsEngine";
import { countOf } from "@/lib/ui/textUtils";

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

/** By confidence; "sd" for a stage direction */
const BADGE_COLORS = {
  sd: "bg-stone-100 dark:bg-stone-800 text-muted border-stone-200 dark:border-stone-700",
  high: "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800",
  low: "bg-amber-50/50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border-dashed border-amber-200 dark:border-amber-800/70",
};

/** Every word for a prop that the draft still has, in directions and in what is said */
export default function PropsTab({ play, activeCut }: { play: Play; activeCut: Cut }) {
  const refs = scanProps(play, activeCut);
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
        {countOf(sorted.length, "prop type")}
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
            const inDirections = propRefs.filter((r) => r.source === "sd");
            const high = propRefs.filter((r) => r.confidence === "high");
            const low = propRefs.filter((r) => r.confidence === "low");
            return (
              <div key={prop} className="text-xs">
                <span className="font-semibold text-stone-600 dark:text-stone-300 capitalize">{prop}</span>
                <span className="text-muted ml-1.5">— {countOf(propRefs.length, "ref")}</span>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {[...inDirections, ...high, ...low].map((r, i) => (
                    <PropContextBadge
                      key={i}
                      label={`Act ${r.actNum}.${r.sceneNum} ~l.${r.approxLine}`}
                      text={r.source === "sd" ? r.sdText : r.lineText ?? ""}
                      keyword={prop}
                      characterName={r.characterName}
                      className={`px-1.5 py-0.5 rounded border cursor-default ${BADGE_COLORS[r.confidence ?? "sd"]}`}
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
