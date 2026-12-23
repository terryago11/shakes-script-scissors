import { characterIdToName } from "@/lib/folger/TeiParser";
import type { Play } from "@/types/play";
import type { Cut, Project, ProjectSettings } from "@/types/project";

export function exportDateSuffix(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const min = String(now.getMinutes()).padStart(2, "0");
  return `${dd}-${mm}-${now.getFullYear()}--${hh}-${min}`;
}

/** Generate a short random ID */
export function generateId(): string {
  return Math.random().toString(36).slice(2, 10) +
    Math.random().toString(36).slice(2, 10);
}

/** An empty name removes it, so that the play's title shows instead. */
export function withSettings(project: Project, name: string, settings: ProjectSettings): Project {
  return { ...project, name: name || undefined, settings: { ...project.settings, ...settings } };
}

/**
 * Resolve a character's display name for the given cut.
 * Priority: characterAliases (cut-level) → castList canonical name → TEI ID normalization.
 */
export function resolveCharacterName(
  charId: string,
  aliases: Record<string, string> | undefined,
  castList: { id: string; name: string }[]
): string {
  if (aliases?.[charId]) return aliases[charId];
  return castList.find((c) => c.id === charId)?.name ?? characterIdToName(charId, castList);
}

/**
 * Every scene of the play, in the order of this cut. A scene that the saved order does not have
 * (version 1 left out 4.4 of King Lear) comes right after the scene before it in the play.
 */
export function getEffectiveSceneOrder(play: Play, cut: Cut): string[] {
  const playOrder = play.acts.flatMap((a) => a.scenes.map((s) => s.id));
  if (!cut.sceneOrder) return playOrder;
  const order = [...cut.sceneOrder];
  playOrder.forEach((id, i) => {
    if (!order.includes(id)) order.splice(order.indexOf(playOrder[i - 1]) + 1, 0, id);
  });
  return order;
}

/** Default actor colors — cycles when more than this many actors.
 *  Reds/corals excluded: the UI uses red for cut text.
 *  Greens excluded: the UI uses green for SD additions (cut time > original). */
export const defaultColors = [
  "#3b82f6", // blue
  "#f59e0b", // amber
  "#8b5cf6", // violet
  "#0d9488", // teal
  "#db2777", // fuchsia-pink (distinct from cut-red)
  "#64748b", // slate
  "#ea580c", // orange
  "#06b6d4", // cyan
];
