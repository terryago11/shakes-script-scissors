/** A name as part of a file name. Letters of every alphabet are kept. */
export function sanitizeName(s: string): string {
  return s.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}-]+/gu, "_").replace(/^_|_$/g, "") || "untitled";
}

/**
 * One file name per actor. Actors who share a name get a number: "Sam_Lee", "Sam_Lee_2".
 * Letter case does not count, because on Windows and macOS such files replace each other.
 */
export function actorFileNames(actors: { name: string }[], suffix: string): string[] {
  const taken = new Set<string>();
  return actors.map(({ name }) => {
    const base = sanitizeName(name);
    let unique = base;
    for (let n = 2; taken.has(unique.toLowerCase()); n++) unique = `${base}_${n}`;
    taken.add(unique.toLowerCase());
    return `${unique}${suffix}`;
  });
}
