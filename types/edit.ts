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
 * Words the director added to a line. `text` is what was typed, trimmed: `applyEditsToLine` works
 * out the spaces. Older versions saved the spaces with the words.
 *
 * A whole `offset` is the character they stand before. Words in the place of cut words have a half:
 * 6.5 is the place of character 6, so they stand after that and before all that follows the cut.
 */
export type AddedWords = { type: "insert"; lineId: string; offset: number; text: string };

export type EditOp =
  /** Cut a range of characters within a line */
  | { type: "cut"; lineId: string; start: number; end: number }
  | AddedWords;
