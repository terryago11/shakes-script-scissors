/**
 * Reads the paragraphs of a .docx file in the browser, with the highlighting of each piece of text.
 *
 * A .docx file is a ZIP archive whose text is in word/document.xml.
 */

import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";

export interface DocxRun {
  text: string;
  isHighlighted: boolean;
}

export type DocxParagraph = DocxRun[];

/** An element as fast-xml-parser gives it with `preserveOrder`: its name maps to its children. */
type XmlNode = Record<string, unknown>;

/** Text that is not on the page: removed by a tracked change, or a second copy of a drawing */
const HIDDEN = new Set(["w:del", "w:moveFrom", "mc:Fallback"]);
const CHARACTERS: Record<string, string> = {
  "w:tab": "\t", "w:br": "\n", "w:cr": "\n", "w:noBreakHyphen": "-",
};

/** All paragraphs that have text, in document order, those in tables included. */
export async function extractParagraphs(file: File): Promise<DocxParagraph[]> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer()).catch(() => null);
  const docEntry = zip?.file("word/document.xml");
  if (!docEntry) throw new Error("This is not a Word .docx file. In Word, use Save As and choose Word Document (.docx).");

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    preserveOrder: true,
    trimValues: false,
    parseTagValue: false,
    parseAttributeValue: false,
  });

  const paragraphs: DocxParagraph[] = [];
  collect(parser.parse(await docEntry.async("string")), [], false, paragraphs);
  return paragraphs;
}

function collect(nodes: XmlNode[], paragraph: DocxParagraph, isHighlighted: boolean, paragraphs: DocxParagraph[]): void {
  for (const node of nodes) {
    const name = tagName(node);
    const children = childrenOf(node);
    if (name === "w:p") {
      const own: DocxParagraph = [];
      collect(children, own, false, paragraphs);
      if (own.some((run) => run.text.trim())) paragraphs.push(own);
    } else if (name === "w:r") {
      collect(children, paragraph, isRunHighlighted(children), paragraphs);
    } else if (name === "w:t" || name in CHARACTERS) {
      const text = CHARACTERS[name] ?? children.map((c) => c["#text"] ?? "").join("");
      if (text) paragraph.push({ text, isHighlighted });
    } else if (!HIDDEN.has(name) && !name.endsWith("Pr")) {
      collect(children, paragraph, isHighlighted, paragraphs);
    }
  }
}

/** Word saves highlighting as a highlight. LibreOffice saves it as shading behind the text. */
function isRunHighlighted(run: XmlNode[]): boolean {
  const properties = run.find((n) => tagName(n) === "w:rPr");
  return childrenOf(properties).some((n) =>
    (tagName(n) === "w:highlight" && isColor(attribute(n, "w:val"))) ||
    (tagName(n) === "w:shd" && isColor(attribute(n, "w:fill")))
  );
}

function isColor(value: string | undefined): boolean {
  return value !== undefined && !/^(none|auto|white|ffffff|)$/i.test(value);
}

function tagName(node: XmlNode): string {
  return Object.keys(node).find((key) => key !== ":@") ?? "";
}

function childrenOf(node: XmlNode | undefined): XmlNode[] {
  const children = node?.[tagName(node)];
  return Array.isArray(children) ? children : [];
}

function attribute(node: XmlNode, name: string): string | undefined {
  return (node[":@"] as Record<string, string> | undefined)?.[`@_${name}`];
}
