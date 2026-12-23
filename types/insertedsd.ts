export interface InsertedSD {
  id: string;
  /** The unit this SD comes right after, or `sceneTop()` when it opens the scene */
  afterUnitId: string;
  text: string;
  characters: string[];
  stageType?: "entrance" | "exit" | "business" | "delivery";
  isSong?: boolean;
  isDance?: boolean;
}
