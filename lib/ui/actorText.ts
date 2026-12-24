import type { CSSProperties } from "react";

/**
 * The style of text in an actor's colour, together with the class `text-actor`, which makes that colour dark or
 * light enough to read in each theme. Without a colour the text is grey. Bars and dots have the colour itself.
 */
export function actorText(color: string | undefined): CSSProperties {
  return color ? { "--actor": color } as CSSProperties : {};
}
