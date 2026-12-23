import type { Play } from "@/types/play";
import type { MissingDirections as Missing } from "@/lib/cuts/StageTimeEngine";
import { resolveCharacterName } from "@/lib/project/projectUtils";

/** Shown with ⚠ next to a time that rests on an assumption */
export const ASSUMED_TIME = "no written entrance or exit here, so part of this time is assumed";

interface Props {
  play: Play;
  /** By scene ID */
  missing: Map<string, Missing>;
  characterAliases?: Record<string, string>;
}

export function countMissing(missing: Map<string, Missing>): number {
  return [...missing.values()].reduce((sum, { entrance, exit }) => sum + entrance.length + exit.length, 0);
}

/** The warning about them, to open. `assumed` names what rests on the assumption. */
export function MissingDirectionsNotice({ assumed, ...props }: Props & { assumed: string }) {
  const count = countMissing(props.missing);
  if (count === 0) return null;
  return (
    <details className="px-3 py-2 rounded border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-xs text-amber-800 dark:text-amber-200">
      <summary className="cursor-pointer font-medium">
        ⚠ {count} missing entrance{count !== 1 ? "s or exits" : " or exit"}, so {assumed}. See who and where, and how to
        add them.
      </summary>
      <MissingDirections {...props} />
    </details>
  );
}

/** Who has no written entrance or exit in which scene, what is assumed instead, and how to add one. */
export default function MissingDirections({ play, missing, characterAliases }: Props) {
  const list = (kind: keyof Missing, title: string, assumption: string) => {
    const scenes = play.acts.flatMap((act) => act.scenes.map((scene) => ({ act, scene, charIds: missing.get(scene.id)?.[kind] ?? [] })))
      .filter(({ charIds }) => charIds.length > 0);
    if (scenes.length === 0) return null;
    return (
      <div className="min-w-0">
        <p className="font-semibold">⚠ {title}</p>
        <p>{assumption}</p>
        <ul className="mt-1 space-y-0.5">
          {scenes.map(({ act, scene, charIds }) => (
            <li key={scene.id}>
              <span className="font-medium">{act.title} › {scene.title}:</span>{" "}
              {charIds.map((id) => resolveCharacterName(id, characterAliases, play.castList)).join(", ")}
            </li>
          ))}
        </ul>
      </div>
    );
  };

  return (
    <div className="mt-2 space-y-3 text-xs text-amber-700 dark:text-amber-300">
      <div className="grid sm:grid-cols-2 gap-x-8 gap-y-3">
        {list("entrance", "No written entrance", "Counted as on stage from the start of the scene.")}
        {list("exit", "No written exit", "Counted as on stage until the end of the scene.")}
      </div>
      <p>
        To add a direction, open the script and choose <strong>Edit</strong>, then <strong>Edit SDs</strong>. Add the
        character to an entrance or exit that is there, or hover below a speech and insert a new one.
      </p>
    </div>
  );
}
