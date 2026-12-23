import { flushSync } from "react-dom";

export function scenesOnPage(): Element[] {
  return [...document.querySelectorAll("[id^='scene-']")];
}

/** Where the script begins to show, below the page header and the bars under it */
export function topOfScript(): number {
  const [scene] = scenesOnPage();
  return scene ? parseFloat(getComputedStyle(scene).scrollMarginTop) : 0;
}

/** How far below the top of the script each scene and line is, by names that are the same in every view */
function placesOnPage(): Map<string, number> {
  const top = topOfScript();
  const places = new Map<string, number>();
  for (const element of document.querySelectorAll<HTMLElement>("[id^='scene-'], [data-line-id]")) {
    const name = element.id || `${element.dataset.unitId} ${element.dataset.lineId}`;
    // Side by side has most lines twice: the left one counts
    if (!places.has(name)) places.set(name, element.getBoundingClientRect().top - top);
  }
  return places;
}

/**
 * Make a change to how the script looks, and keep what the user is reading where it is on the
 * screen. Browsers do that by themselves only for some changes, and Safari for none.
 */
export function keepPlace(change: () => void): void {
  // A scene that was jumped to can stand a fraction of a pixel too high
  const visible = [...placesOnPage()].filter(([, top]) => top >= -1);
  flushSync(change);
  const places = placesOnPage();
  const next = visible.find(([name]) => places.has(name));
  if (!next) return;
  const [name, top] = next;
  // What was at the top may be gone, and the next thing that is left far down the page
  window.scrollBy(0, places.get(name)! - (next === visible[0] ? top : Math.min(top, window.innerHeight / 3)));
}
