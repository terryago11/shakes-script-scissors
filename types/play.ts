export interface Play {
  id: string;
  title: string;
  acts: Act[];
  castList: Character[];
  /** What was printed in front of the play and is not part of it. Nothing counts, times or exports it. */
  preface?: Preface;
}

export interface Preface {
  /** Its own heading */
  title: string;
  paragraphs: string[];
  /** Where it comes from, for readers */
  source: string;
}

export interface Act {
  id: string;
  number: number;
  title: string;
  scenes: Scene[];
  /** "act" (default / undefined), "prologue", "epilogue", or "induction" */
  divType?: "act" | "prologue" | "epilogue" | "induction";
}

export interface Scene {
  id: string;
  number: number;
  title: string;
  units: ScriptUnit[];
  /** "scene" (default / undefined), "chorus", "epilogue", or "prologue" */
  sceneType?: "scene" | "chorus" | "epilogue" | "prologue";
}

export type ScriptUnit = Speech | StageDirection;

export interface Speech {
  type: "speech";
  id: string;
  /** e.g. "#Ham" — matches Character.id; always the first (primary) character */
  characterId: string;
  /**
   * All character IDs from the TEI who="" attribute.
   * Defined and length > 1 when multiple speakers deliver these lines simultaneously.
   * Undefined for normal single-speaker speeches.
   */
  characterIds?: string[];
  /** Normalized display name (cast list name uppercased, or speaker tag as fallback) */
  characterName: string;
  /** Raw text from the TEI <speaker> tag verbatim, e.g. "GHOST OF HAMLET'S FATHER " */
  speakerTag: string;
  lines: Line[];
  /** How many `lines` there are. For what to show use `computeCuts`: a direction inside a line makes two of it here. */
  lineCount: number;
  /** True when the speech contains <lg> stanza children (e.g. a sung song) */
  isSong?: boolean;
  /** Delivery/location qualifier from a pre-speech <stage>, e.g. "[within]".
   *  Displayed inline after the character name. */
  deliveryNote?: string;
}

export interface Line {
  id: string;
  /** Folger Through Line Number */
  ftln: number;
  text: string;
  /** True when this line comes from an <lg> stanza that is a song (not a poem) */
  isSong?: boolean;
  /** True when this line is a B-rhyme (even 1-indexed position) in a poem stanza — rendered indented */
  poemIndent?: boolean;
  /** True when this line has part="F" or part="I"+prev= — it continues a shared verse line */
  partIndent?: boolean;
  /** Character count of all preceding parts in the shared-line chain.
   *  Used for proportional ch-based indent so the fragment visually "completes" the line. */
  partIndentChars?: number;
  /** Inline stage direction extracted from a <stage> element inside this verse/prose line.
   *  `text` is everything spoken after it: empty when the direction ends the line. */
  stageNote?: string;
  /** What is spoken before the inline direction. Absent when the direction starts the line. */
  stageNotePre?: string;
  /** Set by expandStageNotes: the words after an inline direction, where the ones before it have the same id */
  isSecondHalf?: boolean;
  /** What the inline direction does, when the text says so (an exit in the middle of a speech) */
  stageNoteType?: StageDirection["stageType"];
  /** Character IDs the inline direction names: those it moves, if it is an entrance or exit */
  stageNoteCharacters?: string[];
  /** The other directions in this line, in order, where words stand between them and the one before */
  laterNotes?: LaterNote[];
}

/** A second direction inside a line ("[To Lords.] Support him by the arm. [To Orlando.] Give me your hand") */
export interface LaterNote extends Pick<Line, "stageNoteType" | "stageNoteCharacters"> {
  stageNote: string;
  /** The character of the line's `text` it stands before */
  at: number;
  /** 2 for the second direction of the printed line. Its id has this number. */
  number: number;
}

export interface StageDirection {
  type: "stage";
  id: string;
  text: string;
  /** Character IDs mentioned in the stage direction */
  characters: string[];
  stageType?: "entrance" | "exit" | "business" | "delivery" | "mixed";
  isSong?: boolean;
  isDance?: boolean;
  /** Set on a direction taken from inside a speech: the id of the speech part it interrupts */
  inlineSpeechId?: string;
  /** Set on a heading such as "Song.": the ids of the speeches it stands above. It goes when all of them are cut */
  heads?: string[];
}

export interface Character {
  /** e.g. "#Ham" from xml:id — we store with the # prefix */
  id: string;
  name: string;
}
