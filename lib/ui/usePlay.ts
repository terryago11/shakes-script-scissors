import { useEffect, useState } from "react";
import type { Play } from "@/types/play";
import { fetchOrExplain, LoginExpiredError } from "./download";

/** GET JSON from this app's API. When the login has expired, go to the login page. */
export async function fetchJson<T>(url: string): Promise<T> {
  try {
    return (await fetchOrExplain(url)).json();
  } catch (e) {
    if (!(e instanceof LoginExpiredError)) throw e;
    window.location.assign("/login");
    return new Promise(() => {}); // never settles: this page is going away
  }
}

export function fetchPlay(playId: string): Promise<Play> {
  return fetchJson<Play>(`/api/play/${playId}`);
}

/** The text of a play for a page to show, or the error to show instead. */
export function usePlay(playId: string | undefined): { play: Play | null; error: string | null } {
  const [play, setPlay] = useState<Play | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!playId) return;
    fetchPlay(playId).then(setPlay, (e) => {
      console.error("Failed to load play:", e);
      setError("The play could not be loaded. Check your connection, then reload the page.");
    });
  }, [playId]);

  return { play, error };
}
