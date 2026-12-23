import type { Cut } from "@/types/project";
import { ORIGINAL_TEXT } from "@/lib/cuts/scriptView";

interface Props {
  cuts: Cut[];
  activeCutId: string;
  leftId: string;
  /** Empty for the original text */
  rightId: string;
  onSetLeft: (id: string) => void;
  onSetRight: (id: string) => void;
}

const selectCls = "text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 rounded px-1.5 py-0.5 focus:outline-none focus:ring-1 focus:ring-amber-400 min-w-0 max-w-[180px] truncate";

/** Side by side: the names of the two versions, and the lists to change them. The bar stays in sight. */
export default function DraftPickers({ cuts, activeCutId, leftId, rightId, onSetLeft, onSetRight }: Props) {
  const drafts = cuts.map((c) => ({ id: c.id, name: `${c.name}${c.id === activeCutId ? " ●" : ""}` }));
  const sides = [
    { label: "Left", value: leftId, options: drafts, onSet: onSetLeft },
    { label: "Right", value: rightId, options: [ORIGINAL_TEXT, ...drafts], onSet: onSetRight },
  ];
  return (
    <div className="sticky print:static top-(--scene-bar-bottom) z-20 h-9 px-4 flex items-stretch divide-x divide-stone-100 dark:divide-stone-800 bg-white dark:bg-stone-950 border-b border-stone-100 dark:border-stone-800">
      {sides.map(({ label, value, options, onSet }) => (
        <label key={label} className="flex-1 min-w-0 flex items-center gap-2 px-1 text-xs font-medium text-stone-400">
          {label}:
          <select value={value} onChange={(e) => onSet(e.target.value)} className={selectCls}>
            {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      ))}
    </div>
  );
}
