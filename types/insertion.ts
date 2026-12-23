export interface InsertedLine {
  /** Synthetic ID — format: "ins_{insertionId}_{index}" */
  id: string;
  text: string;
}

export interface Insertion {
  id: string;
  /** The unit this speech comes after, or `sceneTop()` when it opens the scene */
  afterUnitId: string;
  /**
   * Place it right after that exact part, even when the speech continues past an inline
   * direction. Absent on insertions saved by older versions, which sit after the whole speech.
   */
  directlyAfter?: boolean;
  /** Character who speaks this insertion */
  characterId: string;
  lines: InsertedLine[];
}
