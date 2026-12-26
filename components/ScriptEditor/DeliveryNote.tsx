import { useState } from "react";
import type { Speech } from "@/types/play";
import type { Cut } from "@/types/project";
import { useProject } from "@/lib/project/ProjectStore";
import SaveOrCancel from "./SaveOrCancel";
import { RewordButton } from "./StageDirectionBlock";

/** A note such as "[aside]" beside the name, with a dot when it is not as in the play. */
export default function DeliveryNote({ speech, cut, note = "", canEdit, needsRewording, isClean }: {
  speech: Speech;
  cut: Cut;
  /** The note as this cut has it */
  note?: string;
  canEdit: boolean;
  /** It names someone who is no longer in the draft */
  needsRewording?: boolean;
  isClean: boolean;
}) {
  const { dispatch } = useProject();
  /** What is in the box, or null when the note is not being edited */
  const [draft, setDraft] = useState<string | null>(null);

  function save() {
    const text = draft?.trim() ?? "";
    if (text !== note) dispatch({ type: "SET_DELIVERY_NOTE", speechId: speech.id, text: text === (speech.deliveryNote ?? "") ? null : text });
    setDraft(null);
  }

  if (draft !== null) {
    return (
      <span className="flex items-center gap-1 shrink-0">
        <input
          type="text"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") { e.preventDefault(); save(); }
            if (e.key === "Escape") { e.preventDefault(); setDraft(null); }
          }}
          placeholder="[delivery note]"
          className="text-xs italic w-28 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-600 rounded px-1.5 py-0 text-stone-600 dark:text-stone-300 focus:outline-none focus:border-amber-400 dark:focus:border-amber-500"
        />
        <SaveOrCancel savesOnBlur onSave={save} onCancel={() => setDraft(null)} />
      </span>
    );
  }

  const isEdited = cut.deliveryNoteEdits?.[speech.id] !== undefined && !isClean;
  const isAdded = note !== "" && !speech.deliveryNote;
  if (!note && !isEdited && !canEdit) return null;
  return (
    <span className="flex items-center gap-0.5 shrink-0">
      {isEdited && (
        <span
          className={`w-1.5 h-1.5 rounded-full ${isAdded ? "bg-green-500" : "bg-red-500"} shrink-0 inline-block`}
          title={isAdded ? "Delivery note added" : "Delivery note overridden"}
        />
      )}
      {note && <span className="text-xs font-normal italic normal-case tracking-normal text-muted">{note}</span>}
      {canEdit && (
        <button
          onClick={(e) => { e.stopPropagation(); setDraft(note); }}
          className="text-xs text-muted hover:text-stone-800 dark:hover:text-stone-200 transition-colors"
          title={note ? "Edit delivery note" : "Add delivery note"}
        >
          {note ? "✎" : "+ note"}
        </button>
      )}
      {needsRewording && !canEdit && <RewordButton onClick={() => setDraft(note)} />}
    </span>
  );
}
