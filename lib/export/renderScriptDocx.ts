/**
 * Server-only: renders a full play script (one cut) to a DOCX Buffer using the docx package.
 * Supports "clean" mode (cut units hidden) and "standard" mode (cut units shown with strikethrough).
 * Do NOT import this from client components.
 */
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  BorderStyle,
  Header,
  Footer,
  PageNumber,
} from "docx";
import type { IRunOptions } from "docx";
import type { Play } from "@/types/play";
import type { Cut } from "@/types/project";
import { FOLLOWS, type Segment } from "@/lib/cuts/applyEdits";
import { fullyCutCharacters } from "@/lib/cuts/CastingUtils";
import { buildSceneView, type ScriptDirection, type ScriptItem, type ScriptLine, type ScriptSpeech } from "@/lib/cuts/scriptView";
import { getEffectiveSceneOrder, exportDateSuffix, resolveCharacterName } from "@/lib/project/projectUtils";

export type ScriptDocxViewMode = "clean" | "standard";

const CUT = { strike: true, color: "b91c1c" };
const ADDED = { color: "1d6b38" };
const SONG = { italics: true, color: "7c3aed" };
const MUTED = "6b6560";
/** Width of one character of verse indent, in twentieths of a point */
const INDENT_TWIPS_PER_CHAR = 100;

/** A run of text. Word cannot open a file holding control characters, which pasted text can contain. */
function run(text: string, style: Omit<IRunOptions, "text" | "children"> = {}): TextRun {
  return new TextRun({ ...style, text: text.replace(/[\u0000-\u0008\u000B-\u001F\uFFFE\uFFFF]/g, " ") });
}

function speakerParagraph(speech: ScriptSpeech, viewMode: ScriptDocxViewMode): Paragraph | null {
  const spacing = { before: 160, after: 0 };
  const isClean = viewMode === "clean";
  if (isClean && speech.isContinuation) return null;
  const names: ScriptSpeech["marked"] = isClean ? [{ type: "kept", text: speech.speaker }] : speech.marked;
  if (names.length === 0) {
    return new Paragraph({ children: [run("(cont.)", { italics: true, size: 18, color: MUTED })], spacing });
  }

  const styleOf = { kept: {}, cut: CUT, insert: ADDED };
  const children = names.flatMap(({ type, text }, i) => [
    ...(i > 0 ? [run(" ", { size: 18 })] : []),
    run(text.toUpperCase(), { bold: true, size: 18, ...styleOf[type] }),
  ]);
  const isCut = speech.resolved.status === "cut";
  if (speech.hasSong && !isCut) children.unshift(run("♪ ", { color: SONG.color, size: 18 }));
  const noteStyle = isCut ? CUT : !isClean && speech.resolved.isInsertion ? ADDED : {};
  if (speech.deliveryNote) children.push(run(` ${speech.deliveryNote}`, { italics: true, size: 18, ...noteStyle }));
  return new Paragraph({ children, spacing });
}

type Piece = Pick<Segment, "type" | "text">;
const WORD_START = /^[’']?[\p{L}\p{N}]/u, WORD_END = /[\p{L}\p{N}][’']?$/u;

/**
 * Whether the piece needs a space before it to be read: a cut word and the one in its place have none between them.
 * A comma needs none, nor does a change inside a word.
 */
function needsSpace(pieces: Piece[], i: number): boolean {
  const left = pieces[i - 1], right = pieces[i];
  if (!left || left.type === right.type || left.type === "kept" || right.type === "kept") return false;
  if (/\s$/.test(left.text) || /^\s/.test(right.text) || FOLLOWS.test(right.text)) return false;
  const start = pieces.findLastIndex((piece, j) => j < i && piece.type === "kept") + 1;
  const next = pieces.findIndex((piece, j) => j > i && piece.type === "kept"), end = next < 0 ? pieces.length : next;
  const changed = pieces.slice(start, end).map((piece) => piece.text).join("");
  const isInWord = (before: Piece | undefined, after: Piece | undefined) =>
    (before && WORD_END.test(before.text) && WORD_START.test(changed)) || (after && WORD_END.test(changed) && WORD_START.test(after.text));
  return !isInWord(pieces[start - 1], pieces[end]);
}

function lineParagraph(line: ScriptLine, speech: ScriptSpeech, viewMode: ScriptDocxViewMode, showLineNumbers: boolean): Paragraph | null {
  const isClean = viewMode === "clean";
  if (isClean ? !line.text : line.segments.every((s) => !s.text.trim())) return null;

  const styleOf = (type: Segment["type"]) => {
    if (type === "cut") return CUT;
    if (type === "insert" && !isClean) return { ...ADDED, underline: {} };
    if (speech.resolved.isInsertion && !isClean) return ADDED;
    return line.isSong ? SONG : {};
  };
  const pieces: Piece[] = isClean ? [{ type: "kept", text: line.text }] : line.segments;
  const number = isClean ? line.keptNumber : line.originalNumber;
  return new Paragraph({
    children: [
      ...(showLineNumbers && number !== null && number % 5 === 0 ? [run(`${number}  `, { color: "6b6560", size: 16 })] : []),
      ...pieces.flatMap(({ type, text }, i) => [
        ...(needsSpace(pieces, i) ? [run(" ", { size: 24 })] : []),
        run(text, { size: 24, ...styleOf(type) }),
      ]),
    ],
    spacing: { before: 0, after: 0 },
    ...(line.indentChars ? { indent: { left: Math.round(line.indentChars * INDENT_TWIPS_PER_CHAR) } } : {}),
  });
}

function directionParagraph(direction: ScriptDirection, viewMode: ScriptDocxViewMode): Paragraph {
  const isChanged = viewMode === "standard" && (direction.resolved.isInsertion || direction.isEdited);
  return new Paragraph({
    children: [
      ...(direction.isSong ? [run("♪ ", { ...SONG, size: 18 })] : []),
      ...(direction.isDance ? [run("⊛ ", { italics: true, color: "0e7490", size: 18 })] : []),
      run(`[${direction.text}]`, {
        italics: true,
        size: 18,
        ...(direction.resolved.status === "cut" ? CUT : isChanged ? ADDED : { color: "666666" }),
      }),
    ],
    alignment: AlignmentType.CENTER,
    spacing: { before: 60, after: 60 },
  });
}

function pauseParagraph(pause: { name: string; minutes: number }): Paragraph {
  const rule = { style: BorderStyle.DASHED, size: 4, color: "CCCCCC", space: 6 };
  return new Paragraph({
    children: [run(`— ${pause.name} (${pause.minutes} min) —`, { italics: true, color: MUTED, size: 22 })],
    alignment: AlignmentType.CENTER,
    spacing: { before: 200, after: 200 },
    border: { top: rule, bottom: rule },
  });
}

function itemParagraphs(item: ScriptItem, viewMode: ScriptDocxViewMode, showLineNumbers: boolean): Array<Paragraph | null> {
  if (item.type === "divider") {
    const pause = item.pause ? pauseParagraph(item.pause) : null;
    if (viewMode === "clean" && !item.followsKept) return [pause];
    return [pause, new Paragraph({
      children: [run(`— Part ${item.label} —`, { bold: true, size: 20 })],
      alignment: AlignmentType.CENTER,
      spacing: { before: 200, after: 200 },
    })];
  }
  if (viewMode === "clean" && item.resolved.status === "cut") return [];
  if (item.type === "stage") return [directionParagraph(item, viewMode)];
  return [speakerParagraph(item, viewMode), ...item.lines.map((l) => lineParagraph(l, item, viewMode, showLineNumbers))];
}

export async function renderScriptDocx(
  play: Play,
  cut: Cut,
  viewMode: ScriptDocxViewMode,
  projectName?: string,
  showLineNumbers = true
): Promise<Buffer> {
  const paragraphs: Paragraph[] = [];
  const sceneById = new Map(play.acts.flatMap((act) =>
    act.scenes.map((scene) => [scene.id, { act, scene, items: buildSceneView(scene, cut, play.castList) }])
  ));

  // ── Title block ─────────────────────────────────────────────────────────────
  paragraphs.push(
    new Paragraph({
      text: play.title,
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.CENTER,
    }),
    new Paragraph({
      children: [run(`Cut: ${cut.name}`, { color: MUTED, size: 20 })],
      alignment: AlignmentType.CENTER,
    }),
    new Paragraph({
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 6, color: "CCCCCC", space: 6 },
      },
      text: "",
      spacing: { after: 160 },
    })
  );

  // ── Character list ───────────────────────────────────────────────────────────
  {
    const fullyCut = fullyCutCharacters(play, cut);

    paragraphs.push(
      new Paragraph({
        children: [new TextRun({ text: "Characters", bold: true, size: 24 })],
        spacing: { before: 200, after: 100 },
      })
    );

    for (const char of play.castList) {
      if (fullyCut.has(char.id) && viewMode === "clean") continue;
      const name = resolveCharacterName(char.id, cut.characterAliases, play.castList);
      const runs = fullyCut.has(char.id)
        ? [run(char.name, { size: 24, color: "6b6560", strike: true })]
        : name !== char.name
        ? [run(name, { size: 24, ...ADDED }), run(` (${char.name})`, { size: 24, color: MUTED })]
        : [run(char.name, { size: 24 })];

      paragraphs.push(
        new Paragraph({ children: runs, spacing: { before: 0, after: 40 } })
      );
    }

    paragraphs.push(
      new Paragraph({
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "CCCCCC", space: 6 } },
        text: "",
        spacing: { after: 160 },
      })
    );
  }

  // ── Walk scenes in effective order (respects cut.sceneOrder) ───────────────
  let lastActId: string | null = null;
  let isFirstAct = true;

  for (const sceneId of getEffectiveSceneOrder(play, cut)) {
    const info = sceneById.get(sceneId);
    if (!info) continue;
    const { act, scene, items } = info;

    // Act heading — emit when act changes; page break before every act except the first
    if (act.id !== lastActId) {
      paragraphs.push(
        new Paragraph({
          text: act.title,
          heading: HeadingLevel.HEADING_1,
          ...(!isFirstAct ? { pageBreakBefore: true } : {}),
        })
      );
      isFirstAct = false;
      lastActId = act.id;
    }

    {
      // Scene heading
      paragraphs.push(
        new Paragraph({
          text: scene.title,
          heading: HeadingLevel.HEADING_2,
        })
      );

      for (const item of items) {
        paragraphs.push(...itemParagraphs(item, viewMode, showLineNumbers).filter((p) => p !== null));
      }

      const pause = cut.pauses?.[`after:${sceneId}`];
      if (pause) paragraphs.push(pauseParagraph(pause));
    }
  }

  const name = projectName === play.title ? undefined : projectName;
  const headerText = [name, play.title, cut.name, exportDateSuffix()].filter(Boolean).join(" | ");

  const doc = new Document({
    sections: [{
      headers: {
        default: new Header({
          children: [new Paragraph({
            children: [run(headerText, { size: 18, color: MUTED })],
            alignment: AlignmentType.RIGHT,
          })],
        }),
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "6b6560" })],
            alignment: AlignmentType.CENTER,
          })],
        }),
      },
      children: paragraphs,
    }],
    styles: {
      default: {
        document: { run: { font: "Times New Roman", size: 24 } },
      },
    },
  });

  return Packer.toBuffer(doc);
}
