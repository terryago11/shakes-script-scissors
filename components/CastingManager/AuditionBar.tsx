import { useState } from "react";
import type { StageTimeResult } from "@/lib/cuts/StageTimeEngine";
import { nextOrder } from "@/lib/project/castOptions";
import { useProject } from "@/lib/project/ProjectStore";
import { generateId } from "@/lib/project/projectUtils";
import { useAuditionMode } from "@/lib/ui/AuditionModeContext";
import { downloadExport } from "@/lib/ui/download";
import type { Play } from "@/types/play";
import type { CastOption, Cut, Project } from "@/types/project";
import CompareCastOptions from "./CompareCastOptions";

interface Props {
  project: Project;
  play: Play;
  activeCut: Cut;
  draft: CastOption;
  characterLinks: Array<[string, string]>;
  stageTime: StageTimeResult;
}

const BUTTON = "text-xs px-3 py-1.5 rounded-lg border border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900 transition-colors disabled:opacity-40 disabled:cursor-not-allowed";

/** The saved cast options, and what to do with the draft. Shown while Auditions are on. */
export default function AuditionBar({ project, play, activeCut, draft, characterLinks, stageTime }: Props) {
  const { dispatch } = useProject();
  const audition = useAuditionMode();
  const [renamingOptionId, setRenamingOptionId] = useState<string | null>(null);
  const [renamingOptionValue, setRenamingOptionValue] = useState("");
  const [compareOpen, setCompareOpen] = useState(false);
  const [showNewOptionInput, setShowNewOptionInput] = useState(false);
  const [newOptionName, setNewOptionName] = useState("");
  const [asking, setAsking] = useState<{ to: "open" | "delete"; optionId: string } | null>(null);
  const [castingSheetDownloading, setCastingSheetDownloading] = useState(false);
  const [castingSheetMessage, setCastingSheetMessage] = useState<string | null>(null);
  const castOptions = project.castOptions ?? [];

  function commitRename() {
    const name = renamingOptionValue.trim();
    if (renamingOptionId && name) dispatch({ type: "RENAME_CAST_OPTION", optionId: renamingOptionId, name });
    setRenamingOptionId(null);
  }

  function selectOption(option: CastOption) {
    if (option.id === draft.id) return;
    if (audition.dirty) {
      setAsking({ to: "open", optionId: option.id });
      return;
    }
    audition.open(option.id);
    setAsking(null);
  }

  function deleteOption(optionId: string) {
    dispatch({ type: "DELETE_CAST_OPTION", optionId });
    if (optionId === draft.id) audition.open(castOptions.find((o) => o.id !== optionId)!.id);
  }

  // Worked out anew each time: while the question is open the draft can change, and another tab
  // can delete options. When one is left, that one stays.
  const askedAbout = castOptions.length > 1 ? castOptions.find((o) => o.id === asking?.optionId) : undefined;
  const question = asking && askedAbout && (asking.to === "open"
    ? `Switch to "${askedAbout.order} · ${askedAbout.name}"?` +
      (audition.dirty ? ` Unsaved changes to "${draft.name}" will be lost.` : "")
    : `Delete option "${askedAbout.order} · ${askedAbout.name}"?` +
      (askedAbout.id === project.activeCastOptionId ? " The Casting page keeps this cast until you choose another option." : ""));

  function answerYes() {
    if (asking!.to === "open") audition.open(asking!.optionId);
    else deleteOption(asking!.optionId);
    setAsking(null);
  }

  /** Save the draft as a new option and go on with that one. The option it came from stays as saved. */
  function saveNewOption(name: string) {
    const { assignments, desiredActorCount, characterLinks: ownLinks } = draft;
    const id = generateId();
    dispatch({ type: "SAVE_CAST_OPTION", option: { id, name, assignments, desiredActorCount, characterLinks: ownLinks } });
    audition.open(id);
    setAsking(null);
    closeNewOptionInput();
  }

  function closeNewOptionInput() {
    setShowNewOptionInput(false);
    setNewOptionName("");
  }

  async function downloadCastingSheet() {
    setCastingSheetDownloading(true);
    setCastingSheetMessage(null);
    try {
      setCastingSheetMessage((await downloadExport("casting-grid-pdf", {
        playId: play.id,
        cut: activeCut,
        actors: project.actors,
        characterLinks,
        wordsPerMinute: project.settings?.wordsPerMinute,
        projectName: project.name,
        optionName: draft.name,
      })).warning);
    } catch (e) {
      setCastingSheetMessage(`The casting sheet was not downloaded. ${(e as Error).message}`);
    } finally {
      setCastingSheetDownloading(false);
    }
  }

  return (
    <div className="mb-6 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-4 py-3">
      {/* Option chips row */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider shrink-0">
          Cast Options
        </span>
        {castOptions.map((opt) => {
          const isCast = opt.id === project.activeCastOptionId;
          return renamingOptionId === opt.id ? (
            <input
              key={opt.id}
              autoFocus
              aria-label="Option name"
              value={renamingOptionValue}
              onChange={(e) => setRenamingOptionValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitRename();
                else if (e.key === "Escape") setRenamingOptionId(null);
              }}
              onBlur={commitRename}
              className="text-sm px-2 py-1 border border-blue-400 dark:border-blue-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white dark:bg-stone-900"
            />
          ) : (
            <div key={opt.id} className="flex items-center gap-1">
              <button
                onClick={() => selectOption(opt)}
                className={`text-sm px-3 py-1 rounded-lg border transition-colors ${
                  opt.id === draft.id
                    ? "border-blue-500 bg-blue-600 text-white"
                    : "border-blue-200 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900"
                } ${isCast ? "font-semibold" : ""}`}
                title={isCast ? "Currently chosen for the project" : undefined}
              >
                {opt.order} · {opt.name}
                {isCast && " ✓"}
              </button>
              <button
                onClick={() => { setRenamingOptionId(opt.id); setRenamingOptionValue(opt.name); }}
                className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 text-xs"
                title="Rename"
              >✎</button>
              {castOptions.length > 1 && (
                <button
                  onClick={() => setAsking({ to: "delete", optionId: opt.id })}
                  className="text-blue-600 dark:text-blue-400 hover:text-red-600 dark:hover:text-red-400 text-xs"
                  title="Delete"
                >✕</button>
              )}
            </div>
          );
        })}
      </div>

      {/* Inline confirmation bar (replaces confirm() dialogs) */}
      {question && (
        <div className="flex items-center gap-2 mb-2 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950 border border-amber-300 dark:border-amber-700 text-sm text-amber-900 dark:text-amber-100">
          <span className="flex-1">{question}</span>
          <button
            onClick={answerYes}
            className="px-2 py-0.5 rounded border border-red-400 bg-red-600 text-white text-xs hover:bg-red-700"
          >Yes</button>
          <button
            onClick={() => setAsking(null)}
            className="px-2 py-0.5 rounded border border-stone-300 dark:border-stone-600 text-stone-600 dark:text-stone-300 text-xs hover:bg-stone-100 dark:hover:bg-stone-800"
          >Cancel</button>
        </div>
      )}

      {/* Action buttons row: Update Option | New Option | Compare */}
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <button
          onClick={() => { audition.save(); setAsking(null); }}
          disabled={!audition.dirty}
          className={BUTTON}
        >
          Update Option
        </button>
        {showNewOptionInput ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newOptionName.trim()) saveNewOption(newOptionName.trim());
            }}
            className="flex items-center gap-1"
          >
            <input
              autoFocus
              value={newOptionName}
              onChange={(e) => setNewOptionName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") closeNewOptionInput(); }}
              placeholder="Option name…"
              aria-label="New option name"
              className="text-sm px-2 py-1 border border-blue-400 dark:border-blue-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200 w-36"
            />
            <button
              type="submit"
              disabled={!newOptionName.trim()}
              className="text-xs px-2 py-1 rounded-lg border border-blue-400 bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Save
            </button>
            <button
              type="button"
              onClick={closeNewOptionInput}
              aria-label="Cancel"
              className="text-xs px-2 py-1 rounded-lg border border-stone-300 dark:border-stone-600 text-muted hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              ✕
            </button>
          </form>
        ) : (
          <button
            onClick={() => {
              setNewOptionName(`Option ${nextOrder(castOptions)}`);
              setShowNewOptionInput(true);
            }}
            className={BUTTON}
          >
            + New Option
          </button>
        )}
        <button onClick={() => setCompareOpen(true)} className={BUTTON}>
          Compare
        </button>
        <button onClick={downloadCastingSheet} disabled={castingSheetDownloading} className={`${BUTTON} ml-auto`}>
          {castingSheetDownloading ? "Downloading…" : "Download Casting Sheet"}
        </button>
      </div>
      {castingSheetMessage && (
        <p role="alert" className="mb-3 text-xs text-red-600 dark:text-red-400">{castingSheetMessage}</p>
      )}

      {/* Choose casting option row — applies selected option to the project */}
      <div className="border-t border-blue-200 dark:border-blue-800 pt-2 mt-1">
        <button
          onClick={audition.choose}
          className="text-xs px-4 py-1.5 rounded-lg border border-green-500 dark:border-green-700 text-green-700 dark:text-green-300 bg-green-50 dark:bg-green-950/40 hover:bg-green-100 dark:hover:bg-green-900 transition-colors font-medium"
        >
          Choose casting option: {draft.order} · {draft.name}
        </button>
        <span className="ml-2 text-xs text-blue-600 dark:text-blue-400">
          Saves this option and makes it the project&apos;s cast.
        </span>
      </div>

      <p className="text-xs text-blue-600 dark:text-blue-400 mt-2 italic">
        A cast option captures assignments and must-double links. Actors are shared across all options — try different configurations without losing your work.
      </p>

      {compareOpen && (
        <CompareCastOptions
          project={project}
          play={play}
          activeCut={activeCut}
          stageTime={stageTime}
          unsavedName={audition.dirty ? draft.name : undefined}
          onClose={() => setCompareOpen(false)}
        />
      )}
    </div>
  );
}
