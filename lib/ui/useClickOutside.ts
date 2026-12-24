import { useEffect, useEffectEvent, type RefObject } from "react";

/** Calls `onOutside` when the mouse is pressed anywhere but in the element, for as long as it is open. */
export function useClickOutside(ref: RefObject<HTMLElement | null>, isOpen: boolean, onOutside: () => void) {
  const pressedOutside = useEffectEvent(onOutside);
  useEffect(() => {
    if (!isOpen) return;
    function handleMouseDown(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) pressedOutside();
    }
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [ref, isOpen]);
}
