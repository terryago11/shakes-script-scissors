import { flushSync } from "react-dom";

export function scenesOnPage(): Element[] {
  return [...document.querySelectorAll("[id^='scene-']")];
}

/** Where the script begins to show, below the page header and the bars under it */
export function topOfScript(): number {
  const [scene] = scenesOnPage();
  return scene ? parseFloat(getComputedStyle(scene).scrollMarginTop) : 0;
}

interface Place {
  name: string;
  /** How far below the top of the script */
  top: number;
  /** A stage direction or an added speech */
  hasNoLines: boolean;
}

/** Scenes, lines, and what has no lines of the play, by names that are the same in every view */
function placesOnPage(): Map<string, Place> {
  const scriptTop = topOfScript();
  const places = new Map<string, Place>();
  for (const element of document.querySelectorAll<HTMLElement>("[id^='scene-'], [data-unit-id]:not(:has([data-line-id]))")) {
    const { unitId, lineId } = element.dataset;
    const name = element.id || `${unitId} ${lineId ?? ""}`;
    // Side by side has most lines twice: the left one counts
    if (!places.has(name)) places.set(name, { name, top: element.getBoundingClientRect().top - scriptTop, hasNoLines: Boolean(unitId && !lineId) });
  }
  return places;
}

/**
 * Make a change to how the script looks, and keep what the user is reading where it is on the
 * screen. Browsers do that by themselves only for some changes, and Safari for none.
 */
export function keepPlace(change: () => void): void {
  // A scene that was jumped to can stand a fraction of a pixel too high
  const visible = [...placesOnPage().values()].filter(({ top }) => top >= -1);
  flushSync(change);
  const places = placesOnPage();
  // A direction stays only when it is the first thing in sight, for Edit SDs. Otherwise the text does
  const [first] = visible;
  const text = visible.filter((place) => !place.hasNoLines);
  const kept = first && places.has(first.name) ? first : text.find(({ name }) => places.has(name));
  if (!kept) return;
  // What was at the top may be gone, and the next thing that is left far down the page
  const top = kept === first || kept === text[0] ? kept.top : Math.min(kept.top, window.innerHeight / 3);
  window.scrollBy(0, places.get(kept.name)!.top - top);
}
