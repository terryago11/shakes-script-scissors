import { Fragment } from "react";
import { groupName, type ScriptSpeech } from "@/lib/cuts/scriptView";
import { actorText } from "@/lib/ui/actorText";

const NAME = "text-xs font-bold uppercase tracking-wider";
const BADGE = `${NAME} px-1 py-0.5 rounded border`;
const VIOLET = "bg-violet-100 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 border-violet-200 dark:border-violet-800";
const RED = "text-red-600 dark:text-red-400";
const GREEN = "text-green-700 dark:text-green-400";
const PLAIN = "text-stone-600 dark:text-stone-300";

/** "A", "A & B", "A, B, & C" */
function Names({ names, color, separatorColor, style }: {
  names: string[];
  color: (index: number) => string;
  separatorColor: string;
  style?: React.CSSProperties;
}) {
  const last = names.length - 1;
  return names.map((name, i) => (
    <Fragment key={i}>
      <span className={`${NAME} ${color(i)}`} style={style}>{name}</span>
      {i < last && (
        <span className={`text-xs font-normal normal-case tracking-normal whitespace-pre ${separatorColor}`}>
          {last === 1 ? " & " : i === last - 1 ? ", & " : ", "}
        </span>
      )}
    </Fragment>
  ));
}

/**
 * Who speaks: the names, or a group name such as "ALL" as a badge. A speech given to others has
 * the old speakers crossed out and the new ones in green; a cut speech has its own crossed out.
 */
export default function SpeakerLabel({ item, isClean, nameOf, actorColor }: {
  item: ScriptSpeech;
  isClean: boolean;
  nameOf: (characterId: string) => string;
  actorColor?: string;
}) {
  const { unit, status, speakers, originalSpeakers } = item.resolved;
  const isCut = status === "cut";
  const group = item.isGroup ? item.speaker : null;
  const originalGroup = groupName(unit.speakerTag);
  const names = speakers.map(nameOf);
  const originalNames = originalSpeakers.map(nameOf);
  const hasNewHeading = item.marked.length === 2; // the old one struck, the new one added

  if (hasNewHeading && !isClean) {
    return (
      <span className="flex items-center flex-wrap gap-y-0.5">
        {originalGroup
          ? <span className={`${BADGE} bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800 line-through`}>{originalGroup}</span>
          : <Names names={originalNames} color={() => `${RED} line-through`} separatorColor={`${RED} line-through`} />}
        <span className="w-1.5" />
        {group
          ? <span className={`${BADGE} ${VIOLET}`}>{group}</span>
          : <Names names={names} color={() => GREEN} separatorColor={GREEN} />}
      </span>
    );
  }

  if (isCut) {
    if (originalGroup) return <span className={`${BADGE} ${RED} line-through border-red-200 dark:border-red-800`}>{originalGroup}</span>;
    if (originalNames.length === 1) return <span className={`${NAME} ${RED} line-through`}>{originalNames[0]}</span>;
    return (
      <span className="flex items-center flex-wrap gap-y-0.5 line-through">
        <Names names={originalNames} color={() => RED} separatorColor="text-muted" />
      </span>
    );
  }

  if (group) return <span className={`${BADGE} ${VIOLET}`}>{group}</span>;
  if (names.length > 1) {
    return (
      <span className="flex items-center flex-wrap gap-y-0.5">
        <Names names={names} color={(i) => (i === 0 && actorColor ? "text-actor" : PLAIN)} separatorColor="text-muted" style={actorText(actorColor)} />
      </span>
    );
  }
  if (item.isContinuation && !isClean) {
    return (
      <span className="text-xs italic tracking-normal text-muted">{names[0].toLowerCase()} cont.</span>
    );
  }
  return <span className={`${NAME} ${actorColor ? "text-actor" : PLAIN}`} style={actorText(actorColor)}>{names[0]}</span>;
}
