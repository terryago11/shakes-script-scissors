import CountRow, { type CountRowData } from "./CountRow";

export type ScriptFilter = { type: "actor" | "character"; id: string } | null;

interface Props {
  type: "actor" | "character";
  title: string;
  rows: CountRowData[];
  isTime: boolean;
  format: (value: number) => string;
  /** Who the script is filtered by */
  filter: ScriptFilter;
  onFilter: (id: string | null) => void;
}

/** The actors or the characters. A click filters the script by one who speaks, a second click shows everything again. */
export default function CountList({ type, title, rows, isTime, format, filter, onFilter }: Props) {
  if (rows.length === 0) return null;
  const isFiltering = filter?.type === type;
  // In Time the longest part comes first. It can have been longer before the cuts.
  const longest = isTime ? Math.max(rows[0].counts.afterCut, rows[0].counts.original, 1) : undefined;

  return (
    <div className="mb-5 last:mb-0">
      <div className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">
        {title}
        {isFiltering && (
          <button onClick={() => onFilter(null)} className="ml-2 normal-case font-normal text-amber-700 dark:text-amber-400 hover:text-amber-900 dark:hover:text-amber-200">
            Clear filter
          </button>
        )}
      </div>
      <div className={type === "actor" ? "space-y-2" : "space-y-1"}>
        {rows.map((row) => {
          const isFiltered = isFiltering && filter.id === row.id;
          return (
            <CountRow
              key={row.id}
              row={row}
              format={format}
              longest={longest}
              isFiltered={isFiltered}
              onClick={row.isSilent && !isFiltered ? undefined : () => onFilter(isFiltered ? null : row.id)}
            />
          );
        })}
      </div>
    </div>
  );
}
