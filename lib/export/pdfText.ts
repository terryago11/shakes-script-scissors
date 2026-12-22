/**
 * Server-only: text for the PDF exports.
 *
 * The fonts built into PDF only have Western European letters and print nonsense for any other.
 * Text that needs more is set in DejaVu Sans, right-to-left where the script asks for it.
 * A letter which that font lacks too is printed as an empty box and added to `missing`, so that
 * the export can say so.
 */
import path from "path";
import bidiFactory from "bidi-js";

const bidi = bidiFactory();

const FONT_DIR = path.join(process.cwd(), "node_modules/dejavu-fonts-ttf/ttf");
/** For each built-in font, what to use instead. The slanted fonts have no Arabic, the upright one does. */
const WIDER_FONTS = {
  "Helvetica": ["DejaVuSans"],
  "Helvetica-Bold": ["DejaVuSans-Bold"],
  "Helvetica-Oblique": ["DejaVuSans-Oblique", "DejaVuSans"],
  "Times-Roman": ["DejaVuSans"],
  "Times-Italic": ["DejaVuSans-Oblique", "DejaVuSans"],
};

/** The characters of the Windows-1252 encoding, which is what the built-in fonts can print */
const BUILT_IN = /^[\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/;

export interface TextStyle {
  font: keyof typeof WIDER_FONTS;
  size: number;
  color: string;
  width: number;
  align?: "left" | "center" | "right";
}

/** One printed line. It remembers what was decided for the whole paragraph. */
export interface TextLine {
  text: string;
  font: string;
  direction: "ltr" | "rtl";
}

export class PdfText {
  constructor(private doc: PDFKit.PDFDocument, private missing: Set<string>) {}

  /** Break a paragraph into lines that fit the width. */
  wrap(paragraph: string, style: TextStyle): TextLine[] {
    // Control characters have no shape. Those that join letters or set the reading direction are kept.
    const printable = paragraph.normalize("NFC").replace(/\s/g, " ").replace(/(?![\u200c-\u200f])[\p{Cc}\p{Cf}\p{Cs}]/gu, "");
    const { font, text } = this.chooseFont(printable, style);
    const direction = bidi.getEmbeddingLevels(text).paragraphs[0]?.level === 1 ? "rtl" : "ltr";
    const fits = (s: string) => this.doc.widthOfString(s.trimEnd(), { features: [] }) <= style.width;

    const lines: string[] = [];
    let line = "";
    // A line may end after a space or a dash
    for (const word of fits(text) ? [text] : text.split(/(?<=[\s—-])/)) {
      if (fits(line + word)) {
        line += word;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      // A word longer than a whole line is broken where the line ends
      for (const letter of word) {
        if (line && !fits(line + letter)) {
          lines.push(line);
          line = "";
        }
        line += letter;
      }
    }
    lines.push(line);
    return lines.map((l) => ({ text: l.trimEnd(), font, direction }));
  }

  lineHeight(line: TextLine, style: TextStyle): number {
    return this.doc.font(line.font).fontSize(style.size).currentLineHeight(true);
  }

  height(lines: TextLine[], style: TextStyle): number {
    return lines.reduce((sum, line) => sum + this.lineHeight(line, style), 0);
  }

  drawLine(line: TextLine, x: number, y: number, style: TextStyle): void {
    this.doc.font(line.font).fontSize(style.size).fillColor(style.color);
    const pieces = BUILT_IN.test(line.text) && line.direction === "ltr" ? [line.text] : visualOrder(line);
    const widths = pieces.map((piece) => this.doc.widthOfString(piece, { features: [] }));
    const spare = style.width - widths.reduce((a, b) => a + b, 0);
    let at = x + (style.align === "right" ? spare : style.align === "center" ? spare / 2 : 0);
    pieces.forEach((piece, i) => {
      // Given a width, pdfkit would wrap the text again. Without `features` it lays out each word
      // by itself, which puts the words of a right-to-left sentence in the wrong order.
      this.doc.text(piece, at, y, { lineBreak: false, features: [] });
      at += widths[i];
    });
  }

  /** Print lines below each other and return the y under the last. */
  draw(lines: TextLine[], x: number, y: number, style: TextStyle): number {
    for (const line of lines) {
      this.drawLine(line, x, y, style);
      y += this.lineHeight(line, style);
    }
    return y;
  }

  /**
   * Make the first font that has every letter the current one. If none has, the text comes back
   * with a box for each letter that is missing.
   */
  private chooseFont(text: string, style: TextStyle): { font: string; text: string } {
    this.doc.fontSize(style.size);
    if (BUILT_IN.test(text)) {
      this.doc.font(style.font);
      return { font: style.font, text };
    }
    let file = "";
    let lacking = new Set<string>();
    for (const name of WIDER_FONTS[style.font]) {
      file = path.join(FONT_DIR, `${name}.ttf`);
      this.doc.font(file);
      // pdfkit does not expose the font file it has open
      const { font } = (this.doc as unknown as { _font: { font: { hasGlyphForCodePoint(c: number): boolean } } })._font;
      lacking = new Set([...text].filter((c) => !font.hasGlyphForCodePoint(c.codePointAt(0)!)));
      if (lacking.size === 0) break;
    }
    lacking.forEach((c) => this.missing.add(c));
    return { font: file, text: [...text].map((c) => (lacking.has(c) ? "□" : c)).join("") };
  }
}

/** Cut a line into pieces that each read one way, in the order they appear from left to right. */
function visualOrder({ text, direction }: TextLine): string[] {
  const embedding = bidi.getEmbeddingLevels(text, direction);
  const runs: { level: number; at: number[] }[] = [];
  for (const i of bidi.getReorderedIndices(text, embedding)) {
    const level = embedding.levels[i];
    const run = runs.at(-1);
    if (run?.level === level) run.at.push(i);
    else runs.push({ level, at: [i] });
  }
  return runs.map(({ level, at }) => {
    const start = Math.min(...at);
    const piece = text.slice(start, start + at.length);
    if (level % 2 === 0) return piece;
    // Brackets face the other way. The font code reverses the run itself if it has letters in it.
    const mirrored = [...piece].map((c) => bidi.getMirroredCharacter(c) ?? c);
    return (/\p{L}/u.test(piece) ? mirrored : mirrored.reverse()).join("");
  });
}
