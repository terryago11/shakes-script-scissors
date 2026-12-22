import type { EditOp, SpeechEdit } from "@/types/edit";
import type { Cut, Project } from "@/types/project";
import { moveFollowers, patch } from "@/lib/cuts/editCut";
import { savedStatus } from "@/lib/cuts/sceneUnits";
import { MOVED_WORDS, type MovedWords } from "./movedWords";

/** Stored with each project, so that `upgradeProject` knows what it was saved against */
export const PROJECT_VERSION = 2;

/** A part of a speech and its first and last line */
type Part = [unitId: string, first: number, last: number];

interface Redivision {
  before: Part[];
  after: Part[];
}

/**
 * Speeches (by play id) that have other parts than projects saved by version 1 expect. It printed
 * some directions before the words they follow, and left out letters, which are counted in the ids.
 */
export const REDIVIDED: Record<string, Redivision[]> = {
  MND: [
    {
      before: [["sp-1488", 1488, 1503]],
      after: [["sp-1488", 1488, 1492], ["sp-1488:sn4", 1493, 1503]],
    },
    {
      before: [["sp-2084-p0", 2084, 2092], ["sp-2084-p0:sn8", 2093, 2098], ["sp-2084-p0:sn8:sn6", 2099, 2100]],
      after: [["sp-2084-p0", 2084, 2093], ["sp-2084-p0:sn8", 2094, 2099], ["sp-2084-p0:sn8:sn6", 2100, 2100]],
    },
    {
      before: [["sp-2119", 2119, 2138], ["sp-2119:sn20", 2139, 2141], ["sp-2119:sn20:sn3", 2142, 2142]],
      after: [["sp-2119", 2119, 2139], ["sp-2119:sn20", 2140, 2142]],
    },
  ],
  LLL: [
    {
      before: [["sp-2391", 2391, 2391], ["sp-2391:sn1", 2392, 2392]],
      after: [["sp-2391", 2391, 2392], ["sp-2391:sn1", 2392, 2392]],
    },
    {
      before: [["sp-2396", 2396, 2397], ["sp-2396:sn2", 2398, 2398]],
      after: [["sp-2396", 2396, 2396], ["sp-2396:sn0", 2397, 2397], ["sp-2396:sn0:sn2", 2398, 2398]],
    },
    {
      before: [["sp-2400", 2400, 2414], ["sp-2400:sn13", 2415, 2424]],
      after: [["sp-2400", 2400, 2415], ["sp-2400:sn13", 2415, 2424]],
    },
  ],
  Cym: [
    {
      before: [["sp-3736", 3736, 3746], ["sp-3736:sn3", 3747, 3752], ["sp-3736:sn3:sn5", 3753, 3755]],
      after: [["sp-3736", 3736, 3746], ["sp-3736:sn11", 3747, 3752], ["sp-3736:sn11:sn5", 3753, 3755]],
    },
  ],
  TN: [
    {
      before: [["sp-1170", 1170, 1173], ["sp-1170:sn4", 1174, 1204], ["sp-1170:sn4:sn15", 1205, 1210]],
      after: [["sp-1170", 1170, 1173], ["sp-1170:sn4", 1174, 1204], ["sp-1170:sn4:sn31", 1205, 1210]],
    },
  ],
};

const lineId = (line: number) => `ftln-${String(line).padStart(4, "0")}`;

/** Bring a project saved by an older version up to date with how the plays are read now. */
export function upgradeProject(project: Project): Project {
  if (project.version >= PROJECT_VERSION) return project;
  const movedWords = MOVED_WORDS[project.playId] ?? {};
  const redivided = REDIVIDED[project.playId] ?? [];
  return {
    ...project,
    version: PROJECT_VERSION,
    cuts: project.cuts.map((cut) => {
      // A speech the director also split by hand has parts of its own. They keep their ids.
      const splitByHand = Object.keys(cut.speechSplits ?? {}).map((id) => id.split(":")[0]);
      const speeches = redivided.filter(({ before }) => !splitByHand.includes(before[0][0].split(":")[0]));
      return speeches.reduce(redivide, moveEdits(cut, movedWords, speeches));
    }),
  };
}

/** Move what was saved for lines and words to where these are now. */
function moveEdits(cut: Cut, movedWords: Record<string, MovedWords[]>, speeches: Redivision[]): Cut {
  const speechEdits: Record<string, SpeechEdit> = {};
  for (const [oldUnitId, edit] of Object.entries(cut.speechEdits ?? {})) {
    const parts = speeches.find(({ before }) => before.some(([id]) => id === oldUnitId))?.after;
    for (const op of edit.ops) {
      for (const moved of moveOp(op, movedWords[`${oldUnitId} ${op.lineId}`])) {
        const line = Number(moved.op.lineId.replace("ftln-", ""));
        const part = parts?.find(([id, first, last]) => first <= line && line <= last && (moved.unitId ?? id) === id);
        const unitId = part?.[0] ?? oldUnitId;
        (speechEdits[unitId] ??= { unitId, ops: [] }).ops.push(moved.op);
      }
    }
  }

  const moveLines = <T>(saved: Record<string, T>): Record<string, T> => Object.fromEntries(
    Object.entries(saved).flatMap(([id, value]) => (
      Object.entries(movedWords).find(([key]) => key.endsWith(` ${id}`))?.[1]
        .map(([, line]) => [lineId(line), value]) ?? [[id, value]]
    ))
  );
  return {
    ...cut,
    ...(cut.speechEdits && { speechEdits }),
    ...(cut.lineCutMap && { lineCutMap: moveLines(cut.lineCutMap) }),
    ...(cut.lineSongOverrides && { lineSongOverrides: moveLines(cut.lineSongOverrides) }),
  };
}

function moveOp(op: EditOp, pieces: MovedWords[] | undefined): Array<{ op: EditOp; unitId?: string }> {
  if (!pieces) return [{ op }];
  if (op.type === "insert") {
    const [from, line, at, unitId] = pieces.findLast(([start]) => start <= op.offset) ?? pieces[0];
    return [{ op: { ...op, lineId: lineId(line), offset: op.offset - from + at }, unitId }];
  }
  const result: Array<{ op: EditOp & { type: "cut" }; unitId?: string }> = [];
  pieces.forEach(([from, line, at, unitId], i) => {
    const start = Math.max(op.start, from) - from + at;
    const end = Math.min(op.end, pieces[i + 1]?.[0] ?? Infinity) - from + at;
    if (start >= end) return;
    const last = result.at(-1);
    // Cut the space that is now between two pieces of a line as well
    if (last?.op.lineId === lineId(line) && last.unitId === unitId) last.op.end = end;
    else result.push({ op: { ...op, lineId: lineId(line), start, end }, unitId });
  });
  return result;
}

/** Move what was saved for the parts of a speech to the parts it has now. */
function redivide(cut: Cut, { before, after }: Redivision): Cut {
  const gone = Object.fromEntries(before.map(([id]) => [id, undefined]));
  const oldPart = (line: number) => before.find(([, first, last]) => first <= line && line <= last)![0];

  const cutMap = patch(cut.cutMap, gone) ?? {};
  const cutLines: Record<string, "cut"> = {};
  for (const [unitId, first, last] of after) {
    const lines = Array.from({ length: last - first + 1 }, (_, n) => first + n);
    const wereCut = lines.filter((line) => savedStatus(cut, oldPart(line)) === "cut");
    const status = wereCut.length === lines.length ? "cut" : "kept";
    if (savedStatus({ ...cut, cutMap }, unitId) !== status) cutMap[unitId] = status;
    if (status === "kept") wereCut.forEach((line) => (cutLines[lineId(line)] = "cut"));
  }

  const speakers = after.map(([unitId, first]) => [unitId, cut.speechReassignments?.[oldPart(first)]]);
  return moveFollowers({
    ...cut,
    cutMap,
    lineCutMap: patch(cut.lineCutMap, cutLines),
    speechReassignments: patch(cut.speechReassignments, { ...gone, ...Object.fromEntries(speakers) }),
  }, (anchor) => {
    const old = before.find(([id]) => id === anchor);
    return old ? after.findLast(([, first]) => first <= old[2])![0] : anchor;
  });
}
