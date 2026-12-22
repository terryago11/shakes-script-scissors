/**
 * Server-only: renders a blank casting sheet to a PDF Buffer using pdfkit.
 * Do NOT import this from client components.
 *
 * The sheet is for writing on, and may be handed out while casting is undecided. It never shows
 * who is cast as whom.
 */
import PDFDocument from "pdfkit";
import type { Character, Play } from "@/types/play";
import type { Actor, Cut } from "@/types/project";
import { fullyCutCharacters } from "@/lib/cuts/CastingUtils";
import { computeCuts } from "@/lib/cuts/CutEngine";
import { computeStageTime } from "@/lib/cuts/StageTimeEngine";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import { pdfToBuffer } from "./cueScriptPdf";
import { PdfText, type TextStyle } from "./pdfText";

const M_TOP = 48;
const M_BOTTOM = 48;
const M_LEFT = 36;
const M_RIGHT = 36;
const PDF_MARGIN = 16;

const COLS = 3;
const GAP = 8;
const PADDING = 8;
const DOT_RADIUS = 4;
const STAT_LABEL_W = 60;
const STAT_ROW_H = 13;
const WRITING_ROW_H = 18;
const BLANK_ROLES = 4;

function fmtMins(m: number): string {
  const seconds = Math.round(m * 60);
  if (seconds <= 0) return "—";
  return [[Math.floor(seconds / 60), "m"], [seconds % 60, "s"]].filter(([n]) => n).map((part) => part.join("")).join(" ");
}

export interface CastingSheetCharacter {
  id: string;
  name: string;
  lines: number;
  words: number;
  minutes: number;
  mustDouble: string[];
}

/** The roles this cut needs an actor for, the same ones as on the Casting page. */
export function castingSheetCharacters(
  play: Play,
  cut: Cut,
  characterLinks: Array<[string, string]>,
  wordsPerMinute?: number
): CastingSheetCharacter[] {
  const { lineCounts } = computeCuts(play, cut, [], []);
  const stageTime = computeStageTime(play, cut, wordsPerMinute ? { wordsPerMinute } : undefined);
  const fullyCut = fullyCutCharacters(play, cut, lineCounts.byCharacter);
  const nameOf = (id: string) => resolveCharacterName(id, cut.characterAliases, play.castList);
  const toCharacter = ({ id }: Character) => ({
    id,
    name: nameOf(id),
    lines: lineCounts.byCharacter[id].afterCut,
    words: lineCounts.words.byCharacter[id].afterCut,
    minutes: stageTime.byCharacter[id]?.minutes ?? 0,
    mustDouble: characterLinks.filter((pair) => pair.includes(id)).map(([a, b]) => nameOf(a === id ? b : a)),
  });
  return play.castList
    .filter(({ id }) => !cut.markedForRemoval?.includes(id) && !fullyCut.has(id))
    .map(toCharacter)
    .filter((c) => c.lines > 0 || lineCounts.byCharacter[c.id].original > 0);
}

/** Letters that no font has are added to `missing`. */
export async function exportCastingGridPdf(params: {
  play: Play;
  cut: Cut;
  actors: Actor[];
  characterLinks: Array<[string, string]>;
  wordsPerMinute?: number;
  projectName?: string;
  optionName?: string;
  missing: Set<string>;
}): Promise<Buffer> {
  const { play, cut, actors, characterLinks, wordsPerMinute, projectName, optionName, missing } = params;
  const title = projectName || play.title;

  const doc = new PDFDocument({
    size: "LETTER",
    margins: { top: PDF_MARGIN, bottom: PDF_MARGIN, left: M_LEFT, right: M_RIGHT },
    info: { Title: `${title} — Casting Sheet`, Author: "Shakespeare Script Scissors" },
  });
  const text = new PdfText(doc, missing);

  const contentW = doc.page.width - M_LEFT - M_RIGHT;
  const cardW = (contentW - GAP * (COLS - 1)) / COLS;
  const innerW = cardW - PADDING * 2;
  const usableBottom = doc.page.height - M_BOTTOM;
  let currentY = M_TOP;

  const print = (s: string, x: number, y: number, style: TextStyle) => text.draw(text.wrap(s, style), x, y, style);
  const writingLine = (x: number, y: number, color: string) =>
    doc.moveTo(x, y).lineTo(x + innerW, y).strokeColor(color).lineWidth(0.5).stroke();

  /** A card knows its height before it is drawn, so that it is never split over two pages. */
  interface Card {
    height: number;
    draw: (x: number, y: number) => void;
  }

  const nameStyle: TextStyle = { font: "Helvetica-Bold", size: 11, color: "#111111", width: innerW };
  const labelStyle: TextStyle = { font: "Helvetica", size: 8, color: "#666666", width: STAT_LABEL_W };
  const valueStyle: TextStyle = { font: "Helvetica", size: 8, color: "#111111", width: innerW - STAT_LABEL_W };

  function characterCard(character: CastingSheetCharacter): Card {
    const name = text.wrap(character.name, nameStyle);
    const rows = [
      ["Lines", String(character.lines)],
      ["Words", String(character.words)],
      ["Stage time", fmtMins(character.minutes)],
      ...(character.mustDouble.length > 0 ? [["Must double", character.mustDouble.join(", ")]] : []),
    ].map(([label, value]) => {
      const lines = text.wrap(value, valueStyle);
      return { label, lines, height: Math.max(STAT_ROW_H, text.height(lines, valueStyle) + 4) };
    });
    return {
      height: text.height(name, nameStyle) + WRITING_ROW_H + 6 + rows.reduce((sum, r) => sum + r.height, 0),
      draw(x, y) {
        y = text.draw(name, x, y, nameStyle) + WRITING_ROW_H;
        writingLine(x, y, "#888888");
        y += 6;
        for (const row of rows) {
          print(row.label, x, y, labelStyle);
          text.draw(row.lines, x + STAT_LABEL_W, y, valueStyle);
          y += row.height;
        }
      },
    };
  }

  function actorCard(actor: Actor): Card {
    const indent = DOT_RADIUS * 2 + 4;
    const style: TextStyle = { ...nameStyle, width: innerW - indent };
    const name = text.wrap(actor.name, style);
    const headerStyle: TextStyle = { font: "Helvetica", size: 7, color: "#888888", width: innerW };
    return {
      height: text.height(name, style) + 12 + BLANK_ROLES * WRITING_ROW_H,
      draw(x, y) {
        doc.circle(x + DOT_RADIUS, y + 6, DOT_RADIUS).fillColor(actor.color).fill();
        y = print("CHARACTERS", x, text.draw(name, x + indent, y, style) + 4, headerStyle);
        for (let i = 1; i <= BLANK_ROLES; i++) writingLine(x, y + i * WRITING_ROW_H, "#cccccc");
      },
    };
  }

  function section(label: string, cards: Card[]) {
    const rows: Card[][] = [];
    for (let i = 0; i < cards.length; i += COLS) rows.push(cards.slice(i, i + COLS));
    const heightOf = (row: Card[]) => Math.max(...row.map((c) => c.height)) + PADDING * 2;

    const headingH = 24;
    if (currentY + headingH + (rows.length > 0 ? heightOf(rows[0]) : 0) > usableBottom) {
      doc.addPage();
      currentY = M_TOP;
    }
    print(`${label} (${cards.length})`.toUpperCase(), M_LEFT, currentY, {
      font: "Helvetica-Bold", size: 10, color: "#555555", width: contentW,
    });
    doc.moveTo(M_LEFT, currentY + 14).lineTo(M_LEFT + contentW, currentY + 14).strokeColor("#cccccc").lineWidth(0.5).stroke();
    currentY += headingH;

    for (const row of rows) {
      const height = heightOf(row);
      if (currentY + height > usableBottom) {
        doc.addPage();
        currentY = M_TOP;
      }
      row.forEach((card, col) => {
        const x = M_LEFT + col * (cardW + GAP);
        doc.rect(x, currentY, cardW, height).dash(3, { space: 3 }).strokeColor("#bbbbbb").lineWidth(0.5).stroke().undash();
        card.draw(x + PADDING, currentY + PADDING);
      });
      currentY += height + GAP;
    }
    currentY += 8;
  }

  const date = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  const subtitle = [play.title, ...(optionName ? [`Cast: ${optionName}`] : [])].join(" · ");
  currentY = print(title, M_LEFT, currentY, { font: "Helvetica-Bold", size: 16, color: "#111111", width: contentW });
  currentY = print(subtitle, M_LEFT, currentY, { font: "Helvetica", size: 10, color: "#555555", width: contentW });
  currentY = print(`Generated ${date}`, M_LEFT, currentY, { font: "Helvetica", size: 9, color: "#999999", width: contentW }) + 12;

  section("Characters", castingSheetCharacters(play, cut, characterLinks, wordsPerMinute).map(characterCard));
  section("Actors", actors.map(actorCard));

  return pdfToBuffer(doc);
}
