import { LRUCache } from "lru-cache";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_ADDRESS = 10;
// A caller can invent its address, so everyone together has a limit too.
const MAX_OVERALL = 100;
const OVERALL = "overall";

const attempts = new LRUCache<string, number>({ max: 1000, ttl: WINDOW_MS, noUpdateTTL: true });

/** Counts one login attempt. False when there were too many in the last 15 minutes. */
export function allowLoginAttempt(address: string): boolean {
  const mine = attempts.get(address) ?? 0;
  const overall = attempts.get(OVERALL) ?? 0;
  if (mine >= MAX_PER_ADDRESS || overall >= MAX_OVERALL) return false;
  attempts.set(address, mine + 1);
  attempts.set(OVERALL, overall + 1);
  return true;
}

/** Forget an address's attempts once it has logged in. */
export function clearLoginAttempts(address: string): void {
  attempts.delete(address);
}
