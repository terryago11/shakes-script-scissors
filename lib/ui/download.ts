export class LoginExpiredError extends Error {
  constructor() {
    // Not by reloading this page: that would drop a cast on trial in Auditions
    super("Your login has expired. Open this app in another tab and log in there, then try again here.");
  }
}

/** fetch, with an Error whose message can be shown to the user when it does not succeed. */
export async function fetchOrExplain(url: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error("Could not reach the server. Check your connection and try again.");
  }
  if (res.status === 401) throw new LoginExpiredError();
  if (!res.ok) throw new Error("Something went wrong on the server. Try again.");
  return res;
}

export function saveFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 100);
}

/**
 * Ask an /api/export route for a file and save it. Returns a warning for the user when the file
 * lacks some letters, or null. Throws like `fetchOrExplain` when there is no file.
 */
export async function downloadExport(route: string, body: object): Promise<string | null> {
  const res = await fetchOrExplain(`/api/export/${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const encodedName = res.headers.get("Content-Disposition")?.split("UTF-8''")[1];
  saveFile(await res.blob(), encodedName ? decodeURIComponent(encodedName) : "export");
  const missing = res.headers.get("X-Missing-Letters");
  return missing && `Some letters cannot be printed and appear as □ in the PDF: ${decodeURIComponent(missing)}`;
}
