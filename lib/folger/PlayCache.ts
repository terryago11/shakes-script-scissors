import { LRUCache } from "lru-cache";
import type { Play } from "@/types/play";
import { fetchPlayXml } from "./FolgerClient";
import { parseTei } from "./TeiParser";

/** Server-side in-memory cache of parsed plays. All 38 of them take about 50 MB. */
const cache = new LRUCache<string, Play>({
  max: 50,
  ttl: 24 * 60 * 60 * 1000, // 24 hours
});

/** Fetch and parse a play, or take it from the cache. Throws when the id is unknown or the text cannot be read. */
export async function loadPlay(playId: string): Promise<Play> {
  const cached = cache.get(playId);
  if (cached) return cached;
  const play = parseTei(await fetchPlayXml(playId), playId);
  cache.set(playId, play);
  return play;
}
