import { useEffect, useEffectEvent, useState, type RefObject } from "react";
import { resolveSelectionToOps, type LineEditTarget } from "@/lib/cuts/resolveSelection";
import { caretAt } from "@/lib/ui/caret";

/**
 * Cut by selecting text. With a mouse, letting go cuts. A finger or pen selects with handles and
 * never "lets go", so there the selection waits in `pending` until the user confirms it.
 */
export function useCutSelection(
  containerRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  onCut: (targets: LineEditTarget[]) => void
): { pending: boolean; cutPending: () => void } {
  const [pendingRange, setPendingRange] = useState<Range | null>(null);

  function cut(range: Range) {
    const targets = resolveSelectionToOps(range, containerRef.current!);
    if (targets.length > 0) onCut(targets);
    window.getSelection()?.removeAllRanges();
    setPendingRange(null);
  }
  const cutReleased = useEffectEvent(cut);

  useEffect(() => {
    if (!enabled) return;
    let isTouch = false;
    let dragging = false;
    let lastInside: { node: Node; offset: number } | null = null;
    const isInside = (node: EventTarget | null) => containerRef.current?.contains(node as Node | null) ?? false;

    function handlePointerDown(e: PointerEvent) {
      isTouch = e.pointerType !== "mouse";
      dragging = !isTouch && e.button === 0 && isInside(e.target);
      lastInside = null;
    }
    function handleMouseMove(e: MouseEvent) {
      if (dragging && isInside(e.target)) lastInside = caretAt(e.clientX, e.clientY) ?? lastInside;
    }
    function handleMouseUp() {
      if (!dragging) return;
      dragging = false;
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || !selection.anchorNode) return;
      if (isInside(selection.focusNode)) return cutReleased(selection.getRangeAt(0));

      // Let go outside the script: the browser has selected everything on the way there, so
      // cut only as far as the last place the pointer was over the script
      if (!lastInside) return;
      selection.extend(lastInside.node, lastInside.offset);
      if (!selection.isCollapsed) cutReleased(selection.getRangeAt(0));
    }
    function handleSelectionChange() {
      if (!isTouch) return;
      const selection = window.getSelection();
      const isUsable = selection && !selection.isCollapsed && isInside(selection.anchorNode) && isInside(selection.focusNode);
      setPendingRange(isUsable ? selection.getRangeAt(0).cloneRange() : null);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
    document.addEventListener("selectionchange", handleSelectionChange);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.removeEventListener("selectionchange", handleSelectionChange);
    };
  }, [enabled, containerRef]);

  return { pending: enabled && pendingRange !== null, cutPending: () => pendingRange && cut(pendingRange) };
}
