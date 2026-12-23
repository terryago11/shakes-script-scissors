import type { Preface } from "@/types/play";

/** What was printed in front of a play and is not part of it. It can be read here, and nothing else uses it. */
export default function PrefaceBlock({ preface }: { preface: Preface }) {
  return (
    <details className="no-print group mb-8 text-stone-600 dark:text-stone-300">
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden flex items-center gap-2">
        <span className="text-xs text-stone-400 group-open:rotate-90" aria-hidden="true">▶</span>
        <h2 className="text-lg font-bold text-stone-700 dark:text-stone-200 uppercase tracking-wide">Printed preface</h2>
        <span className="text-xs text-stone-500 dark:text-stone-400">not part of the play</span>
      </summary>
      <div className="mt-3 max-w-2xl px-4 py-3 border border-stone-100 dark:border-stone-800 rounded-lg space-y-3">
        <p className="text-xs text-stone-500 dark:text-stone-400">{preface.source}</p>
        <h3 className="font-semibold">{preface.title}</h3>
        {preface.paragraphs.map((paragraph) => <p key={paragraph} className="font-serif leading-relaxed">{paragraph}</p>)}
      </div>
    </details>
  );
}
