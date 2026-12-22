import type { Play } from "@/types/play";
import { resolveCharacterName } from "@/lib/project/projectUtils";

interface Props {
  play: Play;
  /** Scene ID → characters who speak there with no stage time */
  missingEntrances: Map<string, Set<string>>;
  characterAliases?: Record<string, string>;
}

/** Which characters speak in which scene without an entrance, and what to do about it. */
export default function MissingEntrances({ play, missingEntrances, characterAliases }: Props) {
  return (
    <div className="mt-2 space-y-2 text-xs text-amber-700 dark:text-amber-300">
      <p>
        These characters speak in a scene that has no entrance for them, often because they stayed on from the scene
        before. Time on stage runs from an entrance to an exit, so none of theirs is counted there.
      </p>
      <ul className="space-y-0.5">
        {play.acts.flatMap((act) => act.scenes.filter((scene) => missingEntrances.has(scene.id)).map((scene) => (
          <li key={scene.id}>
            <span className="font-medium">{act.title} › {scene.title}:</span>{" "}
            {[...missingEntrances.get(scene.id)!].map((id) => resolveCharacterName(id, characterAliases, play.castList)).join(", ")}
          </li>
        )))}
      </ul>
      <p>
        To count their time, open the script and choose <strong>Edit</strong>, then <strong>Edit SDs</strong>. Add them to
        an entrance near the start of the scene or, if there is none, hover below its first speech and insert one. Leave
        out anyone who is only heard from off stage.
      </p>
    </div>
  );
}
