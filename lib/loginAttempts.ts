import { LRUCache } from "lru-cache";

const MAX_WRONG = 10;
const WINDOW_MS = 15 * 60 * 1000;
const PAUSE_MS = 1000;
const MAX_WAITING = 20;

/** Wrong passwords in the last 15 minutes, by caller */
const wrong = new LRUCache<string, number>({ max: 1000, ttl: WINDOW_MS, noUpdateTTL: true });

let waiting = 0;
let turn: Promise<unknown> = Promise.resolve();

/** Checks one password at a time, with a pause after each wrong one. */
function checkInTurn(check: () => Promise<boolean>): Promise<boolean> {
  waiting++;
  const result = turn.then(check);
  turn = result
    .then((right) => right || new Promise((done) => setTimeout(done, PAUSE_MS)))
    .catch(() => {})
    .finally(() => waiting--);
  return result;
}

/**
 * Checks a password, unless this caller had ten wrong ones ("stopped") or too many callers are waiting ("busy").
 *
 * Someone who guesses can invent an address for every request. So all strangers together get one check a second,
 * and a browser that has logged in before (`knownBrowser`) does not wait for them: only its own mistakes count.
 */
export async function tryPassword(
  knownBrowser: string | undefined,
  address: string,
  check: () => Promise<boolean>
): Promise<"right" | "wrong" | "stopped" | "busy"> {
  const caller = knownBrowser ?? address;
  const before = wrong.get(caller) ?? 0;
  if (before >= MAX_WRONG) return "stopped";
  if (!knownBrowser && waiting >= MAX_WAITING) return "busy";

  wrong.set(caller, before + 1); // before the check, or many requests at once would all pass
  if (!(await (knownBrowser ? check() : checkInTurn(check)))) return "wrong";
  wrong.delete(caller);
  return "right";
}
