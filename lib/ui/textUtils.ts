/** A number with what it counts: "1 line", "1,234 lines". */
export const countOf = (count: number, one: string) => `${count.toLocaleString()} ${one}${count === 1 ? "" : "s"}`;
