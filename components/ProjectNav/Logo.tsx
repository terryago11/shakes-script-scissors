import Link from "next/link";
import ShakespeareHead from "@/components/EasterEgg/ShakespeareHead";

/** The way home: scissors, which turn into Shakespeare's head with the app's name when pointed at. */
export default function Logo() {
  return (
    <Link
      href="/"
      className="sss-logo-link relative flex items-center shrink-0 w-6 h-6"
      title="ShakesScriptScissors — home"
    >
      <style>{`
        @keyframes shakes-wiggle {
          0%,100% { transform: rotate(0deg) scale(1); }
          20%      { transform: rotate(-12deg) scale(1.1); }
          40%      { transform: rotate(10deg) scale(1.05); }
          60%      { transform: rotate(-8deg) scale(1.08); }
          80%      { transform: rotate(6deg) scale(1.03); }
        }
        .sss-scissors { opacity: 1; transform: scale(1); transition: opacity 0.15s, transform 0.15s; }
        .sss-shakes   { opacity: 0; transform: scale(0.5); transition: opacity 0.15s, transform 0.15s; }
        .sss-label    { opacity: 0; transform: translateX(-4px); pointer-events: none; transition: opacity 0.2s, transform 0.2s; }
        .sss-logo-link:hover .sss-scissors { opacity: 0; transform: scale(0.5); }
        .sss-logo-link:hover .sss-shakes   { opacity: 1; transform: scale(1); animation: shakes-wiggle 0.5s ease-in-out; }
        .sss-logo-link:hover .sss-label    { opacity: 1; transform: translateX(0); pointer-events: auto; }
      `}</style>

      {/* Scissors — fades/scales out on hover */}
      <span className="sss-scissors absolute inset-0 flex items-center justify-center text-base select-none text-muted">✂</span>

      {/* Shakespeare head — fades/scales in on hover */}
      <span className="sss-shakes w-6 h-6 rounded-full bg-amber-50 dark:bg-stone-200 overflow-hidden flex items-center justify-center">
        <ShakespeareHead className="w-6 h-6" />
      </span>

      {/* Hover-reveal label — slides in over the nav, solid bg, no layout shift */}
      <span className="sss-label absolute left-7 top-1/2 -translate-y-1/2 whitespace-nowrap text-sm font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-900 pl-1 pr-3 z-10">
        ShakesScriptScissors
      </span>
    </Link>
  );
}
