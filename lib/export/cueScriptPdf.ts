/**
 * Server-only: renders a CueScript to a PDF Buffer using pdfkit.
 * Do NOT import this from client components.
 */
import PDFDocument from "pdfkit";
import type { CueScript, CueEntry } from "@/types/cut";
import { cueLines, directionMark } from "@/lib/cuts/cueLines";
import { PdfText, type TextStyle } from "./pdfText";

// pdfkit is listed in serverExternalPackages in next.config.ts so its __dirname
// resolves correctly and built-in AFM fonts work.

const M_TOP = 60;
const M_BOTTOM = 60;
const M_LEFT = 72;
const M_RIGHT = 72;
const FOOTER_H = 18;
// pdfkit adds a page by itself when text goes below its own bottom margin. A small one leaves
// room for our header and footer.
const PDF_MARGIN = 16;

export function pdfToBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

/** Letters that no font has are added to `missing`. */
export async function renderCueScriptPdf(
  cueScript: CueScript,
  characterNames: string[],
  missing: Set<string>
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "LETTER",
    margins: { top: PDF_MARGIN, bottom: PDF_MARGIN, left: M_LEFT, right: M_RIGHT },
    info: {
      Title: `${cueScript.playTitle} — ${cueScript.actorName} Cue Script`,
      Author: "Shakespeare Script Scissors",
    },
  });
  const pages = new CueScriptPages(doc, cueScript, missing);
  pages.cover(characterNames);
  for (const entry of cueScript.entries) pages.entry(entry);
  return pdfToBuffer(doc);
}

class CueScriptPages {
  private text: PdfText;
  private pageNum = 1;
  private y = M_TOP + 4;
  private width: number;
  private bottom: number;
  private date = new Date().toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });

  constructor(private doc: PDFKit.PDFDocument, private cueScript: CueScript, missing: Set<string>) {
    this.text = new PdfText(doc, missing);
    this.width = doc.page.width - M_LEFT - M_RIGHT;
    this.bottom = doc.page.height - M_BOTTOM - FOOTER_H - 8;
    this.footer();
  }

  cover(characterNames: string[]) {
    const centred = { width: this.width, align: "center" } as const;
    const { playTitle, actorName, cutName } = this.cueScript;
    this.print(playTitle.toUpperCase(), { ...centred, font: "Helvetica", size: 8, color: "#6b6560" });
    this.y += 4;
    this.print(actorName, { ...centred, font: "Helvetica-Bold", size: 18, color: "#1a1a1a" });
    this.y += 2;
    if (characterNames.length > 0) {
      this.print(characterNames.join(" · "), { ...centred, font: "Helvetica-Oblique", size: 10, color: "#555555" });
      this.y += 2;
    }
    this.print(`Cut: ${cutName}`, { ...centred, font: "Helvetica", size: 8, color: "#6b6560" });
    this.y += 8;
    this.rule(this.y, "#cccccc", 0.5);
    this.y += 14;
  }

  entry(entry: CueEntry) {
    if (entry.type === "cue") this.cue(entry);
    else if (entry.type === "lines") this.lines(entry);
    else {
      this.print(`[${directionMark(entry)}${entry.text}]`, {
        font: "Helvetica-Oblique", size: 9, color: "#666666", width: this.width, align: "center",
      });
    }
    this.y += 6;
  }

  private cue(entry: CueEntry) {
    const width = this.width * 0.6;
    const x = M_LEFT + this.width - width;
    const cueStyle: TextStyle = { font: "Helvetica-Oblique", size: 10, color: "#555555", width, align: "right" };
    const cue = this.text.wrap(entry.text, cueStyle);
    this.keepTogether(20 + this.text.height(cue, cueStyle));
    if (entry.cueSpeakerName) {
      this.print(entry.cueSpeakerName.toUpperCase(), { font: "Helvetica", size: 7, color: "#6b6560", width, align: "right" }, x);
      this.y += 2;
    }
    const top = this.y;
    this.y = this.text.draw(cue, x, top, cueStyle);
    const border = M_LEFT + this.width + 4;
    this.doc.moveTo(border, top).lineTo(border, this.y).strokeColor("#bbbbbb").lineWidth(1.5).stroke();
  }

  private lines(entry: CueEntry) {
    // A heading is not left alone at the foot of a page
    this.keepTogether(35);
    if (entry.characterName) {
      this.print(entry.characterName.toUpperCase(), { font: "Helvetica-Bold", size: 8, color: "#333333", width: this.width });
      this.y += 2;
    }
    for (const { text, isSong } of cueLines(entry)) {
      this.print(text, {
        font: isSong ? "Times-Italic" : "Times-Roman", size: 11, color: isSong ? "#6d28d9" : "#1a1a1a", width: this.width,
      });
    }
  }

  /** Print a paragraph at the current position, going on to a new page where it has to. */
  private print(paragraph: string, style: TextStyle, x = M_LEFT) {
    for (const line of this.text.wrap(paragraph, style)) {
      const height = this.text.lineHeight(line, style);
      this.keepTogether(height);
      this.text.drawLine(line, x, this.y, style);
      this.y += height;
    }
  }

  private keepTogether(height: number) {
    if (this.y + height > this.bottom) this.newPage();
  }

  private newPage() {
    this.doc.addPage();
    this.pageNum++;
    const half: TextStyle = { font: "Helvetica", size: 7, color: "#6b6560", width: this.width / 2 };
    this.firstLine(this.cueScript.playTitle, M_LEFT, half);
    this.firstLine(this.cueScript.actorName, M_LEFT + this.width / 2, { ...half, align: "right" });
    this.rule(32, "#e0e0e0", 0.3);
    this.footer();
    this.y = M_TOP + 10;
  }

  private firstLine(text: string, x: number, style: TextStyle) {
    this.text.drawLine(this.text.wrap(text, style)[0], x, 20, style);
  }

  private footer() {
    const style: TextStyle = { font: "Helvetica", size: 7, color: "#6b6560", width: this.width, align: "center" };
    const text = `Page ${this.pageNum}  ·  ${this.date}  ·  Shakespeare Script Scissors`;
    this.text.draw(this.text.wrap(text, style), M_LEFT, this.doc.page.height - M_BOTTOM + 10, style);
  }

  private rule(y: number, color: string, lineWidth: number) {
    this.doc.moveTo(M_LEFT, y).lineTo(M_LEFT + this.width, y).strokeColor(color).lineWidth(lineWidth).stroke();
  }
}
