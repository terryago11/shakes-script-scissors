import type { EditOp } from "@/types/edit";
import type { Cut, Project } from "@/types/project";
import { moveFollowers, patch } from "@/lib/cuts/editCut";
import { savedStatus } from "@/lib/cuts/sceneUnits";

/** Stored with each project, so that `upgradeProject` knows what it was saved against */
export const PROJECT_VERSION = 2;

/** A part of a speech and its first and last line */
type Part = [unitId: string, first: number, last: number];

interface Redivision {
  before: Part[];
  after: Part[];
  /** The character at which the line shared by the two parts is divided */
  dividedAt?: number;
  /** The character of the first line that got a space before it: two words had been run together */
  spaceAt?: number;
}

/**
 * Version 1 printed some directions before the words they follow, or not at all. Now that they are
 * in their place, these speeches (by play id) have other parts than saved projects expect.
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
      dividedAt: 18,
    },
    {
      before: [["sp-2396", 2396, 2397], ["sp-2396:sn2", 2398, 2398]],
      after: [["sp-2396", 2396, 2396], ["sp-2396:sn0", 2397, 2397], ["sp-2396:sn0:sn2", 2398, 2398]],
    },
    {
      before: [["sp-2400", 2400, 2414], ["sp-2400:sn13", 2415, 2424]],
      after: [["sp-2400", 2400, 2415], ["sp-2400:sn13", 2415, 2424]],
      dividedAt: 21,
    },
  ],
  AYL: [{ before: [["sp-1160:sn8", 1168, 1170]], after: [["sp-1160:sn8", 1168, 1170]], spaceAt: 23 }],
  Shr: [{ before: [["sp-0952-p0:sn2", 954, 957]], after: [["sp-0952-p0:sn2", 954, 957]], spaceAt: 17 }],
  Tmp: [{ before: [["sp-0626:sn1", 627, 632]], after: [["sp-0626:sn1", 627, 632]], spaceAt: 37 }],
};

/** Bring a project saved by an older version up to date with how the plays are read now. */
export function upgradeProject(project: Project): Project {
  if (project.version >= PROJECT_VERSION) return project;
  const redivided = REDIVIDED[project.playId] ?? [];
  return {
    ...project,
    version: PROJECT_VERSION,
    cuts: project.cuts.map((cut) => redivided.reduce(redivide, cut)),
  };
}

function redivide(cut: Cut, { before, after, dividedAt, spaceAt }: Redivision): Cut {
  // A speech the director also split by hand has other parts than these. Its cuts still apply.
  if (Object.keys(cut.speechSplits ?? {}).some((id) => id.split(":")[0] === before[0][0])) return cut;

  const gone = Object.fromEntries(before.map(([id]) => [id, undefined]));
  const oldPart = (line: number) => before.find(([, first, last]) => first <= line && line <= last)![0];
  const oldOps = before.flatMap(([id]) => cut.speechEdits?.[id]?.ops ?? []);

  const cutMap = patch(cut.cutMap, gone) ?? {};
  const cutLines: Record<string, "cut"> = {};
  const edits: Record<string, { unitId: string; ops: EditOp[] }> = {};
  after.forEach(([unitId, first, last], i) => {
    const lines = Array.from({ length: last - first + 1 }, (_, n) => first + n);
    const wereCut = lines.filter((line) => savedStatus(cut, oldPart(line)) === "cut");
    const status = wereCut.length === lines.length ? "cut" : "kept";
    if (savedStatus({ ...cut, cutMap }, unitId) !== status) cutMap[unitId] = status;
    if (status === "kept") wereCut.forEach((line) => (cutLines[`ftln-${line}`] = "cut"));

    const ops = oldOps.flatMap((op): EditOp[] => {
      const line = Number(op.lineId.replace("ftln-", ""));
      if (!lines.includes(line)) return [];
      const from = dividedAt && i > 0 && line === first ? dividedAt : 0;
      const to = dividedAt && i === 0 && line === last ? dividedAt : Infinity;
      const moved = (at: number) => (spaceAt && line === first && at >= spaceAt ? at + 1 : at) - from;
      if (op.type === "insert") return from <= op.offset && op.offset < to ? [{ ...op, offset: moved(op.offset) }] : [];
      const [start, end] = [moved(Math.max(op.start, from)), moved(Math.min(op.end, to))];
      return start < end ? [{ ...op, start, end }] : [];
    });
    if (ops.length > 0) edits[unitId] = { unitId, ops };
  });

  const speakers = after.map(([unitId, first]) => [unitId, cut.speechReassignments?.[oldPart(first)]]);
  return moveFollowers({
    ...cut,
    cutMap,
    lineCutMap: patch(cut.lineCutMap, cutLines),
    speechEdits: patch(cut.speechEdits, { ...gone, ...edits }),
    speechReassignments: patch(cut.speechReassignments, { ...gone, ...Object.fromEntries(speakers) }),
  }, (anchor) => {
    const old = before.find(([id]) => id === anchor);
    return old ? after.findLast(([, first]) => first <= old[2])![0] : anchor;
  });
}
