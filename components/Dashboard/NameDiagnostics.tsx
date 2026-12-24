import type { Play } from "@/types/play";
import { nameReferences, type DirectionPlace } from "@/lib/cuts/nameReferences";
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
  // Single walk: collect speaker tags and per-SD entries (with location) per character
  const speakerTagsMap = new Map<string, Set<string>>();
  const sdEntriesMap = new Map<string, DirectionPlace[]>();
  for (const act of play.acts) {
    for (const scene of act.scenes) {
      let approxLine = 0;
      for (const unit of scene.units) {
        if (unit.type === "speech") {
          if (!speakerTagsMap.has(unit.characterId)) speakerTagsMap.set(unit.characterId, new Set());
          if (unit.speakerTag) speakerTagsMap.get(unit.characterId)!.add(unit.speakerTag);
          approxLine += unit.lineCount;
        } else {
          const entry: DirectionPlace = {
            text: unit.text.trim(),
            named: unit.characters.length,
            actTitle: act.title,
            sceneTitle: scene.title,
            approxLine,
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
    const resolved = resolveCharacterName(id, characterAliases, play.castList);
    const sdEntries = sdEntriesMap.get(id);
    return {
      id,
      castName,
      idNorm,
      resolved,
      speakerTags: speakerTagsMap.has(id) ? [...speakerTagsMap.get(id)!].join(", ") : null,
      sdRefs: sdEntries && sdEntries.length > 0
        ? nameReferences(id, castName, idNorm, speakerTagsMap.get(id), sdEntries)
        : null,
      hasAlias: resolved !== (castName ?? idNorm),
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
          <tbody>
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
                  {r.sdRefs && r.sdRefs.length > 0 ? (
                    <span>
                      {r.sdRefs.map(({ token, locations }, idx) => (
                        <span key={token} className="relative group/tok inline-block">
                          {idx > 0 && <span className="mr-0.5">, </span>}
                          <span className="underline decoration-dotted cursor-help">{token}</span>
                          <span className="absolute bottom-full left-0 mb-1 hidden group-hover/tok:flex flex-col bg-stone-800 text-white text-[10px] leading-snug rounded px-2 py-1.5 whitespace-nowrap z-50 shadow-lg pointer-events-none min-w-max">
                            {locations.map((l, i) => (
                              <span key={i}>
                                {l.actTitle}, {l.sceneTitle}{l.approxLine > 0 ? ` ~l.${l.approxLine}` : ""}
                              </span>
                            ))}
                          </span>
                        </span>
                      ))}
                    </span>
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
