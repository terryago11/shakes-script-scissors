import { useEffect, useEffectEvent, useState, type RefObject } from "react";
import { resolveSelectionToOps, selectedSpeeches, type LineEditTarget } from "@/lib/cuts/resolveSelection";
import { caretAt, type Caret } from "@/lib/ui/caret";
import { topOfScript } from "@/lib/ui/scriptPlace";

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * The place in the script at the height of the pointer. Left or right of the text that is the start
 * or end of the line there: the browser's own selection jumps to other lines. Null where something
 * covers the script.
 */
function placeAt(script: HTMLElement, x: number, y: number): Caret | null {
  const column = script.getBoundingClientRect();
  // One pixel below the bars, which can end between two pixels
  const height = clamp(y, topOfScript() + 1, window.innerHeight - 1);
  if (!script.contains(document.elementFromPoint(clamp(x, column.left + 1, column.right - 1), height))) return null;

  const texts = [...script.querySelectorAll("[data-line-text]")];
  // The last text that begins above the pointer. This runs at every move, so it halves what is left at each step
  let [from, to] = [0, texts.length];
  while (from < to) {
    const middle = (from + to) >> 1;
    if (texts[middle].getBoundingClientRect().top <= height) from = middle + 1;
    else to = middle;
  }
  const text = texts[from - 1];
  if (!text) return texts.length > 0 ? { node: texts[0], offset: 0 } : null;
  const box = text.getBoundingClientRect();
  if (height >= box.bottom) return { node: text, offset: text.childNodes.length }; // between two speeches, for example
  const caret = caretAt(clamp(x, box.left + 1, box.right - 1), clamp(height, box.top + 1, box.bottom - 1));
  return caret && text.contains(caret.node) ? caret : null;
}

/**
 * Cut by selecting text. With a mouse, letting go cuts. A finger or pen selects with handles and
 * never "lets go", so there the selection waits in `pending` until the user confirms it.
 */
export function useCutSelection(
  containerRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  onCut: (targets: LineEditTarget[], speeches: Set<string>) => void
): { pending: boolean; cutPending: () => void } {
  const [pendingRange, setPendingRange] = useState<Range | null>(null);

  function cut(range: Range) {
    const targets = resolveSelectionToOps(range, containerRef.current!);
    if (targets.length > 0) onCut(targets, selectedSpeeches(range, containerRef.current!));
    window.getSelection()?.removeAllRanges();
    setPendingRange(null);
  }
  const cutReleased = useEffectEvent(cut);

  useEffect(() => {
    if (!enabled) return;
    let isTouch = false;
    let isDragging = false;
    let beganInside = false; // whether the first press of a double click was on the script
    let start: Caret | null = null;
    let end: Caret | null = null;
    const isInside = (node: EventTarget | null) => containerRef.current?.contains(node as Node | null) ?? false;

    function handlePointerDown(e: PointerEvent) {
      isTouch = e.pointerType !== "mouse";
    }
    function handleMouseDown(e: MouseEvent) {
      // The second press can land on the script when the first was on a button that went away, such as ✕ Close
      if (e.detail < 2) beganInside = isInside(e.target);
      isDragging = !isTouch && e.button === 0 && beganInside && isInside(e.target);
      // A double click selects a word, and Shift goes on from the click before: the browser knows those best
      const isPlain = isDragging && e.detail === 1 && !e.shiftKey;
      start = end = isPlain ? placeAt(containerRef.current!, e.clientX, e.clientY) : null;
    }
    function handleMouseMove(e: MouseEvent) {
      if (isDragging && start) end = placeAt(containerRef.current!, e.clientX, e.clientY) ?? end;
    }
    function handleMouseUp(e: MouseEvent) {
      if (!isDragging) return;
      handleMouseMove(e);
      isDragging = false;
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed) return;
      if (start && end) selection.setBaseAndExtent(start.node, start.offset, end.node, end.offset);
      if (!selection.isCollapsed && isInside(selection.focusNode)) cutReleased(selection.getRangeAt(0));
    }
    function handleSelectionChange() {
      if (!isTouch) return;
      const selection = window.getSelection();
      const isUsable = selection && !selection.isCollapsed && isInside(selection.anchorNode) && isInside(selection.focusNode);
      setPendingRange(isUsable ? selection.getRangeAt(0).cloneRange() : null);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
    document.addEventListener("selectionchange", handleSelectionChange);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.removeEventListener("selectionchange", handleSelectionChange);
    };
  }, [enabled, containerRef]);

  return { pending: enabled && pendingRange !== null, cutPending: () => pendingRange && cut(pendingRange) };
}
