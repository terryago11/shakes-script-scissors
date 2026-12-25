import type { Play, Speech } from "@/types/play";
import { expandScene } from "@/lib/cuts/expandUtils";
import { nameReferences, type DirectionPlace } from "@/lib/cuts/nameReferences";
import { ORIGINAL_TEXT } from "@/lib/cuts/scriptView";
import { LineCounter } from "@/lib/cuts/sceneUnits";
import { characterIdToName } from "@/lib/folger/TeiParser";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import { countOf } from "@/lib/ui/textUtils";
import Fold from "./Fold";

/** What each character is called in the text, in the directions and in this draft */
export default function NameDiagnostics({
  play,
  characterAliases,
}: {
  play: Play;
  characterAliases?: Record<string, string>;
}) {
  // The headings above each character's speeches. One over several people names them all, so it says nothing about
  // the name of one of them.
  const speakerTagsMap = new Map<string, Set<string>>();
  const ownTagsMap = new Map<string, Set<string>>();
  const sdEntriesMap = new Map<string, DirectionPlace[]>();
  const addTag = (tags: Map<string, Set<string>>, { characterId, speakerTag }: Speech) => {
    if (speakerTag) tags.set(characterId, (tags.get(characterId) ?? new Set()).add(speakerTag));
  };
  for (const act of play.acts) {
    for (const scene of act.scenes) {
      const lines = new LineCounter();
      for (const unit of expandScene(scene.units, ORIGINAL_TEXT, play.castList)) {
        if (unit.type === "speech") {
          addTag(speakerTagsMap, unit);
          if (!unit.characterIds) addTag(ownTagsMap, unit);
          unit.lines.forEach((line) => lines.count(line));
        } else {
          const entry: DirectionPlace = {
            text: unit.text.trim(),
            named: unit.characters.length,
            actTitle: act.title,
            sceneTitle: scene.title,
            approxLine: lines.number,
          };
          for (const cid of unit.characters) {
            if (!sdEntriesMap.has(cid)) sdEntriesMap.set(cid, []);
            sdEntriesMap.get(cid)!.push(entry);
          }
        }
      }
    }
  }

  // Cast list order first, then any SD-only characters alphabetically
  const castIds = play.castList.map((c) => c.id);
  const sdOnly = [...sdEntriesMap.keys()].filter((id) => !castIds.includes(id)).sort();
  const allIds = [...castIds, ...sdOnly];

  const rows = allIds.map((id) => {
    const castName = play.castList.find((c) => c.id === id)?.name ?? null;
    const idNorm = characterIdToName(id, play.castList);
    const name = castName ?? idNorm;
    const resolved = resolveCharacterName(id, characterAliases, play.castList);
    return {
      id,
      castName,
      idNorm,
      resolved,
      speakerTags: speakerTagsMap.has(id) ? [...speakerTagsMap.get(id)!].join(", ") : null,
      sdRefs: nameReferences(id, name, ownTagsMap.get(id), sdEntriesMap.get(id) ?? []),
      hasAlias: resolved !== name,
    };
  });

  return (
    <Fold title="Name Diagnostics" note={<span className="font-normal text-muted">({countOf(rows.length, "character")})</span>}>
      <div className="overflow-x-auto">
        <p className="mb-2 text-xs text-muted">
          Rows highlighted <span className="bg-sky-100 dark:bg-sky-950/50 px-1 rounded text-sky-700 dark:text-sky-300">blue</span> have another name in this draft.
        </p>
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="text-left text-muted border-b border-stone-200 dark:border-stone-700">
              <th className="pb-1 pr-4 font-medium">Character ID</th>
              <th className="pb-1 pr-4 font-medium">Folger Cast List</th>
              <th className="pb-1 pr-4 font-medium">Folger Speaker Name</th>
              <th className="pb-1 pr-4 font-medium">ID-Normalized</th>
              <th className="pb-1 pr-4 font-medium">SD References</th>
              <th className="pb-1 font-medium">Resolved</th>
            </tr>
          </thead>
          <tbody className="align-top">
            {rows.map((r, i) => (
              <tr
                key={r.id}
                className={r.hasAlias ? "bg-sky-50 dark:bg-sky-950/30" : i % 2 === 1 ? "bg-stone-50 dark:bg-stone-900/50" : ""}
              >
                <td className="py-0.5 pr-4 font-mono text-muted">{r.id}</td>
                <td className="py-0.5 pr-4">{r.castName ?? <span className="text-stone-300 dark:text-stone-600">—</span>}</td>
                <td className="py-0.5 pr-4 text-muted">
                  {r.speakerTags ?? <span className="text-stone-300">—</span>}
                </td>
                <td className="py-0.5 pr-4 text-muted">
                  {r.castName ? <span className="text-stone-300 dark:text-stone-600">—</span> : r.idNorm}
                </td>
                <td className="py-0.5 pr-4 text-muted">
                  {r.sdRefs.length > 0 ? (
                    <details>
                      <summary className="cursor-pointer">{r.sdRefs.map((ref) => ref.token).join(", ")}</summary>
                      {r.sdRefs.map(({ token, locations }) => (
                        <p key={token} className="my-1 min-w-60">
                          <span className="font-medium">{token}:</span>{" "}
                          {locations.map((l) => `${l.actTitle}, ${l.sceneTitle}${l.approxLine > 0 ? ` ~l.${l.approxLine}` : ""}`).join(" · ")}
                        </p>
                      ))}
                    </details>
                  ) : (
                    <span className="text-stone-300 dark:text-stone-600">—</span>
                  )}
                </td>
                <td className="py-0.5 font-medium dark:text-stone-200">{r.resolved}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Fold>
  );
}
