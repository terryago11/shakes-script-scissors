import { cloneElement, createElement, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ProjectProvider } from "@/lib/project/ProjectStore";
import { EditModeProvider, type EditTool } from "@/lib/ui/EditModeContext";
import { MetricProvider } from "@/lib/ui/MetricContext";
import { ViewModeProvider } from "@/lib/ui/ViewModeContext";

export type ViewMode = NonNullable<ComponentProps<typeof ViewModeProvider>["forceValue"]>;

export const TOOLS: EditTool[] = ["none", "cut", "insert", "restore", "edit-sds", "reassign", "split", "song-dance"];

/** `EditModeProvider` with this tool active */
function WithTool({ tool, children }: { tool: EditTool; children?: ReactNode }) {
  const provider = EditModeProvider({ children }) as ReactElement<{ value: object }>;
  return cloneElement(provider, { value: { ...provider.props.value, activeTool: tool } });
}

function InView({ view, children }: { view: ViewMode; children?: ReactNode }) {
  return createElement(ViewModeProvider, { forceValue: view } as ComponentProps<typeof ViewModeProvider>, children);
}

/** The HTML of a part of the script page, with this tool and in this view */
export function renderBlock(block: ReactElement, tool: EditTool, view: ViewMode): string {
  const inView = createElement(InView, { view }, block);
  return renderToStaticMarkup(createElement(ProjectProvider, null, createElement(WithTool, { tool }, createElement(MetricProvider, null, inView))));
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#x27;": "'" };

/** Without buttons and tags, but with cut words in [del] and added ones in [ins] */
export const textOf = (html: string) =>
  html.replace(/<button.*?<\/button>/g, "").replace(/<(\/?(?:del|ins))\b[^>]*>/g, "[$1]").replace(/<[^>]*>/g, "").replace(/&[^;]+;/g, (e) => ENTITIES[e] ?? e);

/** The tooltips of the buttons */
export const buttons = (html: string) => [...html.matchAll(/<button.*?<\/button>/g)].map(([b]) => /title="([^"]*)"/.exec(b)?.[1]);
