import { useState } from "react";
import { useProject } from "@/lib/project/ProjectStore";
import { useEditMode, type EditTool } from "@/lib/ui/EditModeContext";
import { useEditNav } from "@/lib/ui/EditNavContext";
import { keepPlace } from "@/lib/ui/scriptPlace";
import { countOf } from "@/lib/ui/textUtils";

const CUT_GUIDE = (
  <div className="mt-3 pt-3 border-t border-stone-700 space-y-2">
    <p className="text-stone-300 font-semibold text-xs">How to cut a play</p>
    <p><strong className="text-stone-200">Why cut?</strong> Cuts serve three goals: <em>Time</em> (fit a running-time constraint), <em>Audience</em> (sharpen clarity and pacing), or <em>Story</em> (focus a directorial concept). Every cut should serve at least one of these.</p>
    <p><strong className="text-stone-200">Understand before you cut.</strong> Never remove a line you don&apos;t understand. Ask why the playwright put it there. What function does it serve in the story? If you don&apos;t know why it&apos;s there, you can&apos;t plan around its absence.</p>
    <p><strong className="text-stone-200">The Jenga principle.</strong> Every element in the play is there for a reason. Cutting one piece can destabilize the structure scenes later — callbacks, setups, rhythms, and character arcs can all depend on what seems like a throwaway line.</p>
    <p><strong className="text-stone-200">Know what you lose.</strong> A cut that saves five minutes may remove texture, thematic resonance, or a setup for a later payoff. Cuts must be justified — and you should be clear about what the production gains and loses.</p>
    <p><strong className="text-stone-200">No single right answer.</strong> Different directors cut the same play very differently. Your cut reflects your production&apos;s interpretation. Lines, Words and Time at the top of the Dashboard help you track the impact as you go.</p>
    <p><strong className="text-stone-200">Copyright.</strong> Shakespeare is public domain. For plays from the last ~80 years, cutting may require permission from the rights holder.</p>
    <p className="text-stone-400 italic">— adapted from Toby Malone &amp; Aili Huber, <em>Cutting Plays for Performance</em> (Routledge, 2022)</p>
  </div>
);

const TOOLS: Array<{ tool: EditTool; icon: string; label: string; desc: string; guide?: React.ReactNode }> = [
  { tool: "cut", icon: "✂\uFE0E", label: "Cut", desc: "Drag to select text — release to cut. Spans speeches freely. On a touch screen, select text and then tap ✂ Cut selection. Use ✂ cut beside a name to cut the whole speech.", guide: CUT_GUIDE },
  { tool: "insert", icon: "+", label: "Insert", desc: "Click between units to insert custom text, or click anywhere within a line to insert a word." },
  { tool: "restore", icon: "↺", label: "Restore", desc: "Click ↩ on any speech to restore it. Use ↩ restore all on any scene header to restore every cut in that scene at once." },
  { tool: "edit-sds", icon: "⊕", label: "Edit SDs", desc: "Edit character lists on entrance/exit SDs, sync exits/entrances, and insert new stage directions between units." },
  { tool: "reassign", icon: "⇄", label: "Reassign", desc: "Click a character name to reassign that speech to another character." },
  { tool: "split", icon: "⌥", label: "Split/Indent", desc: "Click the word that the second part should begin with, or click ✂ to split between two lines. Use ⇤/⊕ buttons on first/last lines of a speech to toggle shared-verse indentation." },
  { tool: "song-dance", icon: "♪⊛", label: "Song/Dance", desc: "Toggle ♪ song / ⊛ dance flags on existing stage directions. Click any line to toggle it as a sung line." },
];

const ON_RED = "text-red-100 hover:text-white hover:bg-red-600 dark:hover:bg-red-800 rounded transition-colors";

/** Takes the place of the bar while the script is edited: the tools, the way from edit to edit, Undo and Done. */
export default function EditToolbar() {
  const { dispatch, canUndo, canRedo } = useProject();
  const { activeTool, setActiveTool } = useEditMode();
  const { editCount, currentIndex, navigateEdit } = useEditNav();
  const [showHelp, setShowHelp] = useState(false);
  const active = TOOLS.find(({ tool }) => tool === activeTool);

  const editArrow = (step: -1 | 1) => (
    <button onClick={() => navigateEdit(step)} className={`${ON_RED} p-0.5`} title={step < 0 ? "Previous edit" : "Next edit"}>
      <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2"><path d={step < 0 ? "M7 2L3 6l4 4" : "M5 2l4 4-4 4"}/></svg>
    </button>
  );
  const history = (type: "UNDO" | "REDO", label: string, isPossible: boolean, title: string) => (
    <button
      onClick={() => dispatch({ type })}
      disabled={!isPossible}
      className={`text-xs px-2 py-1 ${isPossible ? ON_RED : "rounded transition-colors text-red-200/60 dark:text-red-300/50 cursor-not-allowed pointer-events-none"}`}
      title={title}
    >
      {label}
    </button>
  );

  return (
    // On a narrow screen it scrolls sideways, so that Done stays within reach
    <div className="absolute inset-0 bg-red-700 dark:bg-red-900 border-t border-red-600 dark:border-red-800 overflow-x-auto z-10">
      <div className="min-w-max flex items-center h-full px-3 gap-2">
        <div className="flex items-center gap-1 shrink-0">
          {TOOLS.map(({ tool, icon, label, desc }) => (
            <button
              key={tool}
              onClick={() => keepPlace(() => setActiveTool(tool))}
              className={`text-xs px-2.5 py-1 rounded transition-colors font-medium ${
                activeTool === tool
                  ? "bg-white text-red-700 font-semibold"
                  : "text-red-100 hover:text-white hover:bg-red-600 dark:text-red-200 dark:hover:bg-red-800"
              }`}
              title={desc}
            >
              {icon} {label}
            </button>
          ))}
        </div>

        {active && (
          <div className="relative shrink-0">
            <button
              onClick={() => setShowHelp((v) => !v)}
              className={`text-xs w-5 h-5 rounded-full flex items-center justify-center transition-colors font-mono ${
                showHelp
                  ? "bg-white text-red-700"
                  : "text-red-100 hover:text-white border border-red-400 hover:border-red-300"
              }`}
              title="Toggle help text"
            >?</button>
            {showHelp && (
              <div
                className="fixed z-[200] bg-stone-900 dark:bg-stone-800 text-stone-100 text-xs rounded-lg px-4 py-3 shadow-2xl whitespace-normal leading-relaxed border border-stone-700 overflow-y-auto"
                style={{ top: 50, left: "50%", transform: "translateX(-50%)", width: "min(540px, calc(100vw - 2rem))", maxHeight: "calc(100vh - 80px)" }}
              >
                {active.desc}
                {active.guide}
              </div>
            )}
          </div>
        )}

        {editCount > 0 && (
          <div className="flex items-center gap-1 shrink-0 ml-2 border-l border-red-600 dark:border-red-800 pl-2">
            {editArrow(-1)}
            <span className="text-xs text-red-100 tabular-nums min-w-[4rem] text-center">
              {currentIndex !== null && `${(currentIndex + 1).toLocaleString()} / `}{countOf(editCount, "edit")}
            </span>
            {editArrow(1)}
          </div>
        )}

        <div className="ml-auto flex items-center gap-1 shrink-0">
          {history("UNDO", "⟲ Undo", canUndo, "Undo last edit (⌘Z) — up to 20 steps; history clears when you change drafts or reload")}
          {history("REDO", "⟳ Redo", canRedo, "Redo (⌘⇧Z or Ctrl+Y) — history clears when you change drafts or reload")}
          <button
            onClick={() => keepPlace(() => setActiveTool("none"))}
            className="text-xs text-red-100 hover:text-white border border-red-400 dark:border-red-600 hover:border-red-300 dark:hover:border-red-500 px-3 py-1 rounded transition-colors"
            title="Exit edit mode (Esc)"
          >
            ✕ Done
          </button>
        </div>
      </div>
    </div>
  );
}
