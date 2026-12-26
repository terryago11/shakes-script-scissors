"use client";

import { useEffect } from "react";
import ShakespeareHead from "./ShakespeareHead";

interface Props {
  variant: "cut" | "restore";
  visible: boolean;
  onDismiss: () => void;
}

export default function ShakespeareAnimation({ variant, visible, onDismiss }: Props) {
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(onDismiss, 3000);
    return () => clearTimeout(timer);
  }, [visible, onDismiss]);

  if (!visible) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex items-end gap-3 animate-shakespeare-in"
      onClick={onDismiss}
      role="status"
      aria-live="polite"
      data-below-messages=""
    >
      <style>{`
        @keyframes shakespeare-in {
          from { transform: translateY(120%); opacity: 0; }
          to   { transform: translateY(0);    opacity: 1; }
        }
        .animate-shakespeare-in {
          animation: shakespeare-in 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
        }
      `}</style>

      {/* Speech bubble — points right toward the icon */}
      <div className="mb-2 bg-stone-900 dark:bg-stone-800 text-white rounded-xl px-4 py-2.5 shadow-lg max-w-48 relative">
        <div
          className="absolute -right-2 bottom-3 w-0 h-0"
          style={{
            borderTop: "6px solid transparent",
            borderBottom: "6px solid transparent",
            borderLeft: "8px solid rgb(28 25 23)",
          }}
        />
        <p className="font-serif text-sm font-semibold leading-snug">
          {variant === "cut" ? "Scratch it out!" : "Scratch it back in!"}
        </p>
        <p className="text-xs text-stone-300 mt-0.5 font-sans">
          — Wm. Shakespeare, probably
        </p>
      </div>

      {/* Shakespeare head in a circle */}
      <div className="shrink-0 w-12 h-12 rounded-full bg-amber-50 dark:bg-stone-200 shadow-lg flex items-center justify-center overflow-hidden">
        <ShakespeareHead className="w-12 h-12" />
      </div>
    </div>
  );
}
