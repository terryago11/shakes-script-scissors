/** Part of one line that the user selected, as character offsets into the line's own text. */
export interface LineEditTarget {
  unitId: string;
  lineId: string;
  start: number;
  end: number;
}

const LINES = "[data-line-id][data-unit-id]";

/**
 * Turn a browser selection over the script into the lines and characters it covers.
 *
 * Lines carry data-line-id and data-unit-id. Those that cannot be cut (already cut, or in a
 * read-only column) also carry data-uncuttable. The words are inside data-line-text, apart from
 * line numbers and buttons. Words the director added are marked data-inserted: they are not part
 * of the line's own text, so offsets leave them out.
 */
export function resolveSelectionToOps(range: Range, scriptContainer: HTMLElement, lines = `${LINES}:not([data-uncuttable])`): LineEditTarget[] {
  return [...scriptContainer.querySelectorAll<HTMLElement>(lines)].filter((el) => range.intersectsNode(el)).flatMap((el) => {
    const start = textBefore(el, range.startContainer, range.startOffset);
    const end = textBefore(el, range.endContainer, range.endOffset);
    return start < end ? [{ unitId: el.dataset.unitId!, lineId: el.dataset.lineId!, start, end }] : [];
  });
}

/** The speeches with something selected, also those that are cut already */
export function selectedSpeeches(range: Range, scriptContainer: HTMLElement): Set<string> {
  return new Set(resolveSelectionToOps(range, scriptContainer, LINES).map((target) => target.unitId));
}

/** How many characters of a line come before a point: none, all or some, wherever the point is. */
export function textBefore(lineEl: HTMLElement, container: Node, offset: number, withAdded = false): number {
  const point = document.createRange();
  point.setStart(container, offset);

  const walker = document.createTreeWalker(lineEl.querySelector("[data-line-text]")!, NodeFilter.SHOW_TEXT, (node) =>
    !withAdded && node.parentElement!.closest("[data-inserted]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  );
  let count = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node === container) return count + offset;
    if (point.comparePoint(node, 0) > 0) return count;
    count += node.nodeValue!.length;
  }
  return count;
}
