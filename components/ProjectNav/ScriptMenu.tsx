import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { keepPlace } from "@/lib/ui/scriptPlace";
import { useClickOutside } from "@/lib/ui/useClickOutside";
import { useViewMode, type ViewMode } from "@/lib/ui/ViewModeContext";
import { ScriptIcon } from "./icons";
import { navItem } from "./navItem";

const VIEWS: Array<{ value: ViewMode; icon: string; label: string; desc: string }> = [
  { value: "standard", icon: "≡", label: "Standard", desc: "Strikethrough cuts" },
  { value: "clean", icon: "✓", label: "Clean", desc: "Hide cuts — final script only" },
  { value: "diff", icon: "⊞", label: "Side by side", desc: "Modified left · Original right" },
];

const row = (isOn: boolean) => `w-full text-left px-3 py-2 text-sm transition-colors flex gap-2 ${
  isOn ? "text-amber-800 bg-amber-50 dark:text-amber-300 dark:bg-amber-900/30" : "text-stone-600 hover:bg-stone-50 dark:text-stone-300 dark:hover:bg-stone-800"
}`;
const DOT = <span className="ml-auto shrink-0 text-amber-700 dark:text-amber-400 text-xs mt-0.5">●</span>;

/** The way to the Script page, in one of its views, and its line numbers */
export default function ScriptMenu({ href, isActive }: { href: string; isActive: boolean }) {
  const { viewMode, setViewMode, showLineNumbers, setShowLineNumbers } = useViewMode();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, open, () => setOpen(false));

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className={navItem(isActive)}>
        <ScriptIcon />
        <span className="hidden md:inline">Script</span>
        <span className="text-xs">{VIEWS.find(({ value }) => value === viewMode)!.icon}</span>
        <span className="text-xs">▾</span>
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1 w-52 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg shadow-lg py-1 z-50">
          <div className="px-3 pt-1.5 pb-1 text-xs text-muted uppercase tracking-wider font-semibold">
            View mode
          </div>
          {VIEWS.map(({ value, icon, label, desc }) => (
            <button
              key={value}
              onClick={() => { keepPlace(() => setViewMode(value)); router.push(href); setOpen(false); }}
              className={`${row(viewMode === value)} items-start`}
            >
              <span className="mt-0.5 w-4 shrink-0 text-center text-xs">{icon}</span>
              <span className="flex flex-col min-w-0">
                <span className={viewMode === value ? "font-semibold" : "font-medium"}>{label}</span>
                <span className="text-xs text-muted font-normal">{desc}</span>
              </span>
              {viewMode === value && DOT}
            </button>
          ))}
          <div className="border-t border-stone-100 dark:border-stone-800 my-1" />
          <button onClick={() => keepPlace(() => setShowLineNumbers(!showLineNumbers))} className={`${row(showLineNumbers)} items-center`}>
            <span className="w-4 shrink-0 text-center text-xs">#</span>
            <span className={showLineNumbers ? "font-semibold" : "font-medium"}>Line numbers</span>
            {showLineNumbers && DOT}
          </button>
        </div>
      )}
    </div>
  );
}
