import type { MouseEvent } from "react";

/**
 * For a button that goes away when it is pressed, or that takes the place of another: the second click of a double
 * click does nothing, because by then something else stands there. A key press counts as a first click.
 */
export const onFirstClick = (run: () => void) => (e: MouseEvent) => {
  if (e.detail < 2) run();
};
