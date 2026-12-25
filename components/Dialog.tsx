"use client";

import { useLayoutEffect, useRef } from "react";

interface Props {
  /** What the dialog is for, read out by screen readers */
  label: string;
  onClose: () => void;
  /** Width of the box */
  className: string;
  children: React.ReactNode;
}

/**
 * A box over a dimmed page. It is a native modal dialog, so the browser closes it on Escape
 * (only the top one when they are nested), keeps Tab inside it, and then gives focus back.
 * Focus starts on the element marked `data-autofocus`, or else on the first control.
 */
export default function Dialog({ label, onClose, className, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  // A layout effect, because focus only goes back if the dialog closes before it leaves the page
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      // React also passes on the closing of a dialog nested in this one, so check that this one closed
      onClose={() => { if (ref.current && !ref.current.open) onClose(); }}
      // A press beside the box closes it. One on its scroll bar or border also has the dialog as its target.
      // The second press of a double click does not count: the first one opened the dialog.
      onMouseDown={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        const isInside = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
        if (e.target === e.currentTarget && !isInside && e.detail < 2) onClose();
      }}
      // Holding Enter down must not send a form again and again
      onKeyDown={(e) => { if (e.repeat && e.key === "Enter" && !(e.target instanceof HTMLTextAreaElement)) e.preventDefault(); }}
      className={`m-auto w-[calc(100%-2rem)] text-inherit bg-white dark:bg-stone-900 rounded-xl shadow-xl backdrop:bg-black/30 ${className}`}
    >
      {children}
    </dialog>
  );
}
