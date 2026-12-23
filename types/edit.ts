/**
 * Word-level speech editing types.
 *
 * Edits are stored as a sparse list of operations against the canonical TEI line text.
 * Character offsets refer to positions within `Line.text`.
 */

export interface SpeechEdit {
  unitId: string;
  ops: EditOp[];
}

/**
 * Words added before a character offset within a line. `text` is what the director typed, trimmed:
 * `applyEditsToLine` works out the spaces. Older versions saved the spaces with the words.
 */
export type AddedWords = { type: "insert"; lineId: string; offset: number; text: string };

export type EditOp =
  /** Cut a range of characters within a line */
  | { type: "cut"; lineId: string; start: number; end: number }
  | AddedWords;
